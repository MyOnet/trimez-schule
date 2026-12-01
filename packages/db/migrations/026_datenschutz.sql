-- Datenschutz (revDSG): Löschfristen pro Schule, Austrittsdatum, Aufräumen nach Frist.
-- Fristen in Monaten, 0 = nie automatisch löschen.
ALTER TABLE schule ADD COLUMN datenschutz jsonb NOT NULL DEFAULT
  '{"ausgetretene_monate": 12, "pruefungsprotokoll_monate": 24, "protokoll_monate": 24, "nachrichten_monate": 0, "mitteilungen_monate": 6}';
ALTER TABLE schule ADD COLUMN datenschutz_zuletzt timestamptz;
ALTER TABLE schule ADD COLUMN datenschutz_ergebnis jsonb;

ALTER TABLE person ADD COLUMN ausgetreten_am timestamptz;
UPDATE person SET ausgetreten_am = geaendert_am WHERE status = 'ausgetreten';
CREATE FUNCTION person_austritt() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'ausgetreten' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'ausgetreten') THEN NEW.ausgetreten_am := coalesce(NEW.ausgetreten_am, now()); END IF;
  IF NEW.status = 'aktiv' THEN NEW.ausgetreten_am := NULL; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER person_austritt BEFORE INSERT OR UPDATE OF status ON person FOR EACH ROW EXECUTE FUNCTION person_austritt();

-- Aufräumen für eine Schule. Läuft mit den Rechten der Eigentümerin, weil Protokolle für die App nur anhängbar sind.
-- trocken = true: nur zählen. Personen werden gelöscht; geht das wegen verknüpfter Daten nicht (z. B. eigenes Material
-- einer Lehrperson), werden Name, E-Mail und Konten entfernt («anonymisiert»).
CREATE FUNCTION datenschutz_aufraeumen(p_schule uuid, p_trocken boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  f jsonb; m int; r record; n_geloescht int := 0; n_anonym int := 0; n int; aus jsonb := '{}';
BEGIN
  SELECT datenschutz INTO f FROM schule WHERE id = p_schule;
  IF f IS NULL THEN RETURN NULL; END IF;

  m := coalesce((f->>'ausgetretene_monate')::int, 0);
  IF m > 0 THEN
    FOR r IN SELECT id FROM person WHERE schule_id = p_schule AND status = 'ausgetreten' AND ausgetreten_am < now() - make_interval(months => m)
      AND vorname <> 'Gelöschte' LOOP
      IF p_trocken THEN n_geloescht := n_geloescht + 1; CONTINUE; END IF;
      BEGIN
        DELETE FROM person WHERE id = r.id;
        n_geloescht := n_geloescht + 1;
      EXCEPTION WHEN foreign_key_violation OR restrict_violation THEN
        DELETE FROM sitzung WHERE person_id = r.id;
        DELETE FROM konto WHERE person_id = r.id;
        UPDATE person SET vorname = 'Gelöschte', nachname = 'Person', kuerzel = NULL, email = NULL, extern_id = NULL WHERE id = r.id;
        n_anonym := n_anonym + 1;
      END;
    END LOOP;
  END IF;
  aus := aus || jsonb_build_object('personen_geloescht', n_geloescht, 'personen_anonymisiert', n_anonym);

  m := coalesce((f->>'pruefungsprotokoll_monate')::int, 0);
  n := 0;
  IF m > 0 THEN
    IF p_trocken THEN
      SELECT count(*) INTO n FROM versuch_ereignis e WHERE e.schule_id = p_schule AND e.zeit_server < now() - make_interval(months => m);
    ELSE
      DELETE FROM versuch_ereignis WHERE schule_id = p_schule AND zeit_server < now() - make_interval(months => m);
      GET DIAGNOSTICS n = ROW_COUNT;
      DELETE FROM versuch_warnung WHERE schule_id = p_schule AND zeit < now() - make_interval(months => m);
    END IF;
  END IF;
  aus := aus || jsonb_build_object('pruefungsprotokoll', n);

  m := coalesce((f->>'protokoll_monate')::int, 0);
  n := 0;
  IF m > 0 THEN
    IF p_trocken THEN SELECT count(*) INTO n FROM protokoll WHERE schule_id = p_schule AND zeit < now() - make_interval(months => m);
    ELSE DELETE FROM protokoll WHERE schule_id = p_schule AND zeit < now() - make_interval(months => m); GET DIAGNOSTICS n = ROW_COUNT; END IF;
  END IF;
  aus := aus || jsonb_build_object('protokoll', n);

  m := coalesce((f->>'nachrichten_monate')::int, 0);
  n := 0;
  IF m > 0 THEN
    IF p_trocken THEN SELECT count(*) INTO n FROM nachricht WHERE schule_id = p_schule AND erstellt_am < now() - make_interval(months => m);
    ELSE DELETE FROM nachricht WHERE schule_id = p_schule AND erstellt_am < now() - make_interval(months => m); GET DIAGNOSTICS n = ROW_COUNT; END IF;
  END IF;
  aus := aus || jsonb_build_object('nachrichten', n);

  m := coalesce((f->>'mitteilungen_monate')::int, 0);
  n := 0;
  IF m > 0 THEN
    IF p_trocken THEN SELECT count(*) INTO n FROM mitteilung WHERE schule_id = p_schule AND erstellt_am < now() - make_interval(months => m);
    ELSE DELETE FROM mitteilung WHERE schule_id = p_schule AND erstellt_am < now() - make_interval(months => m); GET DIAGNOSTICS n = ROW_COUNT; END IF;
  END IF;
  aus := aus || jsonb_build_object('mitteilungen', n);

  -- abgelaufene Sitzungen braucht niemand mehr
  IF NOT p_trocken THEN
    DELETE FROM sitzung WHERE schule_id = p_schule AND laeuft_ab < now() - interval '1 day';
    UPDATE schule SET datenschutz_zuletzt = now(), datenschutz_ergebnis = aus WHERE id = p_schule;
    INSERT INTO protokoll (schule_id, aktion, objekt_typ, nachher) VALUES (p_schule, 'datenschutz.aufgeraeumt', 'schule', aus);
  END IF;
  RETURN aus;
END $$;
REVOKE ALL ON FUNCTION datenschutz_aufraeumen(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION datenschutz_aufraeumen(uuid, boolean) TO schule_app;

-- Für den täglichen Lauf: alle Schulen, deren letzter Lauf mehr als 20 Stunden zurückliegt
CREATE FUNCTION datenschutz_faellig() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT id FROM schule WHERE datenschutz_zuletzt IS NULL OR datenschutz_zuletzt < now() - interval '20 hours' $$;
REVOKE ALL ON FUNCTION datenschutz_faellig() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION datenschutz_faellig() TO schule_app;

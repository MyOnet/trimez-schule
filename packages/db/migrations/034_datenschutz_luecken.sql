-- Datenschutz: Lücken aus der Prüfung vom Dezember 2026
--   1. Notfallkontakte und Hinweise (z. B. Allergien) zu Lagern nur kurz nach dem Anlass behalten
--   2. Nachteilsausgleich nach Ablauf der Gültigkeit löschen
--   3. Beobachtungen (mündliche Note) nach Frist löschen
--   4. Unterrichtsfeedback: Teilnahme nach Schluss der Umfrage löschen, damit sich Antworten auch technisch
--      nicht mehr einer Person zuordnen lassen
--   5. Push: Inhalt auf dem Sperrbildschirm nur, wenn die Person es einschaltet (datenschutzfreundliche Voreinstellung)

UPDATE schule SET datenschutz = '{"anlass_notfall_monate": 1, "ausgleich_monate": 6, "beobachtungen_monate": 12}'::jsonb || datenschutz;
ALTER TABLE schule ALTER COLUMN datenschutz SET DEFAULT
  '{"ausgetretene_monate": 12, "pruefungsprotokoll_monate": 24, "protokoll_monate": 24, "nachrichten_monate": 0, "mitteilungen_monate": 6,
    "anlass_notfall_monate": 1, "ausgleich_monate": 6, "beobachtungen_monate": 12}';

ALTER TABLE push_wahl ALTER COLUMN vorschau SET DEFAULT false;

CREATE OR REPLACE FUNCTION datenschutz_aufraeumen(p_schule uuid, p_trocken boolean)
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

  -- Notfallkontakte und Hinweise zu Lagern: nach dem Ende des Anlasses nicht mehr nötig
  m := coalesce((f->>'anlass_notfall_monate')::int, 0);
  n := 0;
  IF m > 0 THEN
    IF p_trocken THEN
      SELECT count(*) INTO n FROM anlass_teilnahme t JOIN anlass a ON a.id = t.anlass_id
        WHERE t.schule_id = p_schule AND a.bis < current_date - make_interval(months => m) AND (t.notfallkontakt <> '' OR t.hinweis <> '');
    ELSE
      UPDATE anlass_teilnahme t SET notfallkontakt = '', hinweis = '' FROM anlass a
        WHERE a.id = t.anlass_id AND t.schule_id = p_schule AND a.bis < current_date - make_interval(months => m)
          AND (t.notfallkontakt <> '' OR t.hinweis <> '');
      GET DIAGNOSTICS n = ROW_COUNT;
    END IF;
  END IF;
  aus := aus || jsonb_build_object('notfalldaten', n);

  -- Nachteilsausgleich: abgelaufene Einträge
  m := coalesce((f->>'ausgleich_monate')::int, 0);
  n := 0;
  IF m > 0 THEN
    IF p_trocken THEN SELECT count(*) INTO n FROM nachteilsausgleich WHERE schule_id = p_schule AND gueltig_bis < current_date - make_interval(months => m);
    ELSE DELETE FROM nachteilsausgleich WHERE schule_id = p_schule AND gueltig_bis < current_date - make_interval(months => m); GET DIAGNOSTICS n = ROW_COUNT; END IF;
  END IF;
  aus := aus || jsonb_build_object('nachteilsausgleich', n);

  -- Beobachtungen für die mündliche Note
  m := coalesce((f->>'beobachtungen_monate')::int, 0);
  n := 0;
  IF m > 0 THEN
    IF p_trocken THEN SELECT count(*) INTO n FROM beobachtung WHERE schule_id = p_schule AND datum < current_date - make_interval(months => m);
    ELSE DELETE FROM beobachtung WHERE schule_id = p_schule AND datum < current_date - make_interval(months => m); GET DIAGNOSTICS n = ROW_COUNT; END IF;
  END IF;
  aus := aus || jsonb_build_object('beobachtungen', n);

  -- Unterrichtsfeedback: wer teilgenommen hat, braucht es nur, solange die Umfrage offen ist (doppelt antworten verhindern).
  -- Danach weg, ohne Frist: so lässt sich keine Antwort mehr einer Person zuordnen, auch nicht über die Datenbank.
  IF NOT p_trocken THEN
    DELETE FROM umfrage_teilnahme t USING umfrage u
      WHERE u.id = t.umfrage_id AND t.schule_id = p_schule AND u.offen_bis IS NOT NULL AND u.offen_bis < current_date;
  END IF;

  IF NOT p_trocken THEN
    DELETE FROM sitzung WHERE schule_id = p_schule AND laeuft_ab < now() - interval '1 day';
    UPDATE schule SET datenschutz_zuletzt = now(), datenschutz_ergebnis = aus WHERE id = p_schule;
    INSERT INTO protokoll (schule_id, aktion, objekt_typ, nachher) VALUES (p_schule, 'datenschutz.aufgeraeumt', 'schule', aus);
  END IF;
  RETURN aus;
END $$;
REVOKE ALL ON FUNCTION datenschutz_aufraeumen(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION datenschutz_aufraeumen(uuid, boolean) TO schule_app;

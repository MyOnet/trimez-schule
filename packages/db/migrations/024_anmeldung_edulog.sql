-- Anmeldung: Edulog (Föderation der Schweizer Bildung, go.edulog.ch) als dritter Weg neben Microsoft 365 und edu-ID.
-- Microsoft: zusätzlich die Domäne merken, über die der Mandant gefunden wurde (nur zur Anzeige).
ALTER TABLE schule ADD COLUMN edulog_an boolean NOT NULL DEFAULT false;
ALTER TABLE schule ADD COLUMN ms_domain text;
ALTER TABLE konto DROP CONSTRAINT konto_art_check;
ALTER TABLE konto ADD CONSTRAINT konto_art_check CHECK (art IN ('ms','eduid','edulog','lokal'));
ALTER TABLE sitzung DROP CONSTRAINT sitzung_via_check;
ALTER TABLE sitzung ADD CONSTRAINT sitzung_via_check CHECK (via IN ('ms','eduid','edulog','lokal'));

DROP FUNCTION schule_oeffentlich(text);
CREATE FUNCTION schule_oeffentlich(p_kurzname text)
RETURNS TABLE (id uuid, kurzname text, name text, ms boolean, eduid boolean, lokal boolean, edulog boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS
$$ SELECT id, kurzname, name, ms_tenant IS NOT NULL, eduid_an, lokale_konten_an, edulog_an FROM schule WHERE kurzname = p_kurzname $$;
REVOKE ALL ON FUNCTION schule_oeffentlich(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION schule_oeffentlich(text) TO schule_app;

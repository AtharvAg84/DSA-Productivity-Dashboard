-- Preserve all data while limiting the public site to its actual database needs.
-- This does not alter public.dsa_records or delete any records.

BEGIN;

DROP POLICY IF EXISTS dsa_app_records_anon_all
  ON public.dsa_app_records;
DROP POLICY IF EXISTS dsa_app_records_site_read
  ON public.dsa_app_records;
DROP POLICY IF EXISTS dsa_app_records_new_log_insert
  ON public.dsa_app_records;
CREATE POLICY dsa_app_records_site_read
  ON public.dsa_app_records
  FOR SELECT TO anon
  USING (
    (record_type = 'historical_entry'
      AND payload ->> 'importSource' = 'workbook-2026-12-31')
    OR
    (record_type = 'daily_entry'
      AND payload ->> 'cloudSource' = 'daily-log-new-v1')
  );
CREATE POLICY dsa_app_records_new_log_insert
  ON public.dsa_app_records
  FOR INSERT TO anon
  WITH CHECK (
    record_type = 'daily_entry'
    AND payload ->> 'cloudSource' = 'daily-log-new-v1'
    AND payload ->> 'id' = record_id
  );

REVOKE ALL ON TABLE public.dsa_app_records FROM PUBLIC, anon;
GRANT SELECT, INSERT ON TABLE public.dsa_app_records TO anon;

DROP POLICY IF EXISTS dsa_legacy_records_anon_read
  ON public.dsa_legacy_records;
DROP POLICY IF EXISTS dsa_app_relations_anon_all
  ON public.dsa_app_relations;
DROP POLICY IF EXISTS dsa_sync_conflicts_anon_all
  ON public.dsa_sync_conflicts;
REVOKE ALL ON TABLE
  public.dsa_legacy_records,
  public.dsa_app_relations,
  public.dsa_sync_conflicts
  FROM PUBLIC, anon;

REVOKE ALL ON FUNCTION public.dsa_write_app_record(
  text, text, jsonb, bigint, boolean, text
) FROM PUBLIC, anon, authenticated;

COMMIT;

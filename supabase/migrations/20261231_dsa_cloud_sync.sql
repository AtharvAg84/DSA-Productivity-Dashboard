-- Additive DSA Journey cloud storage.
-- public.dsa_records is intentionally not altered, renamed, or deleted.
-- The new anon policies below expose the shared app data to every visitor:
-- anyone with the public site URL and anon key can read/write/delete sync data.

CREATE TABLE IF NOT EXISTS public.dsa_legacy_records (
  id text PRIMARY KEY,
  source_table text NOT NULL,
  source_hash text NOT NULL,
  duplicate_ordinal bigint NOT NULL,
  payload jsonb NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_table, source_hash, duplicate_ordinal)
);

CREATE INDEX IF NOT EXISTS dsa_legacy_records_source_idx
  ON public.dsa_legacy_records (source_table);

CREATE TABLE IF NOT EXISTS public.dsa_app_records (
  record_type text NOT NULL
    CHECK (record_type IN ('historical_entry', 'daily_entry', 'target', 'problem', 'video', 'settings')),
  record_id text NOT NULL,
  payload jsonb NOT NULL,
  revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by_client text,
  deleted_at timestamptz,
  PRIMARY KEY (record_type, record_id)
);

CREATE INDEX IF NOT EXISTS dsa_app_records_type_updated_idx
  ON public.dsa_app_records (record_type, updated_at DESC);
CREATE INDEX IF NOT EXISTS dsa_app_records_entry_date_idx
  ON public.dsa_app_records ((payload ->> 'd'))
  WHERE record_type IN ('historical_entry', 'daily_entry') AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS dsa_app_records_target_link_idx
  ON public.dsa_app_records ((payload ->> 'logEntryId'))
  WHERE record_type = 'target' AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.dsa_app_relations (
  source_type text NOT NULL,
  source_id text NOT NULL,
  relation_type text NOT NULL
    CHECK (relation_type IN ('contains_problem', 'contains_video', 'completes', 'problem_for_target')),
  target_type text NOT NULL,
  target_id text NOT NULL,
  PRIMARY KEY (source_type, source_id, relation_type, target_type, target_id),
  FOREIGN KEY (source_type, source_id)
    REFERENCES public.dsa_app_records (record_type, record_id) ON DELETE CASCADE,
  FOREIGN KEY (target_type, target_id)
    REFERENCES public.dsa_app_records (record_type, record_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS dsa_app_relations_target_idx
  ON public.dsa_app_relations (target_type, target_id);

CREATE TABLE IF NOT EXISTS public.dsa_sync_conflicts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  record_type text NOT NULL,
  record_id text NOT NULL,
  local_payload jsonb NOT NULL,
  cloud_payload jsonb NOT NULL,
  local_updated_at timestamptz,
  cloud_revision bigint,
  detected_at timestamptz NOT NULL DEFAULT now(),
  resolution text CHECK (resolution IN ('local', 'cloud')),
  resolved_at timestamptz
);

CREATE INDEX IF NOT EXISTS dsa_sync_conflicts_open_idx
  ON public.dsa_sync_conflicts (detected_at DESC)
  WHERE resolved_at IS NULL;

-- A deterministic content hash plus an occurrence number preserves duplicate
-- legacy rows without relying on ctid or inventing a primary key on dsa_records.
-- Re-running this import with unchanged source rows inserts nothing twice.
WITH source_rows AS (
  SELECT to_jsonb(source_row) AS payload
  FROM public.dsa_records AS source_row
),
ranked_rows AS (
  SELECT
    payload,
    md5(payload::text) AS source_hash,
    row_number() OVER (
      PARTITION BY payload::text
      ORDER BY payload::text
    ) AS duplicate_ordinal
  FROM source_rows
)
INSERT INTO public.dsa_legacy_records (
  id, source_table, source_hash, duplicate_ordinal, payload
)
SELECT
  'dsa_records:' || source_hash || ':' || duplicate_ordinal::text,
  'public.dsa_records',
  source_hash,
  duplicate_ordinal,
  payload
FROM ranked_rows
ON CONFLICT (source_table, source_hash, duplicate_ordinal) DO NOTHING;

CREATE OR REPLACE FUNCTION public.dsa_write_app_record(
  p_record_type text,
  p_record_id text,
  p_payload jsonb,
  p_expected_revision bigint,
  p_deleted boolean DEFAULT false,
  p_client_id text DEFAULT NULL
)
RETURNS TABLE (
  outcome text,
  current_revision bigint,
  current_payload jsonb,
  current_deleted_at timestamptz,
  current_updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $function$
DECLARE
  saved public.dsa_app_records%ROWTYPE;
BEGIN
  IF p_record_type NOT IN ('historical_entry', 'daily_entry', 'target', 'problem', 'video', 'settings')
     OR p_record_id IS NULL OR length(p_record_id) = 0
     OR p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    RAISE EXCEPTION 'Invalid DSA record type, ID, or JSON payload';
  END IF;

  IF p_expected_revision IS NULL THEN
    INSERT INTO public.dsa_app_records (
      record_type, record_id, payload, revision, updated_by_client, deleted_at
    )
    VALUES (
      p_record_type, p_record_id, p_payload, 1, p_client_id,
      CASE WHEN p_deleted THEN now() ELSE NULL END
    )
    ON CONFLICT (record_type, record_id) DO NOTHING
    RETURNING * INTO saved;

    IF FOUND THEN
      RETURN QUERY SELECT
        'saved', saved.revision, saved.payload, saved.deleted_at, saved.updated_at;
      RETURN;
    END IF;
  ELSE
    UPDATE public.dsa_app_records AS current
    SET payload = p_payload,
        revision = current.revision + 1,
        updated_at = now(),
        updated_by_client = p_client_id,
        deleted_at = CASE WHEN p_deleted THEN now() ELSE NULL END
    WHERE current.record_type = p_record_type
      AND current.record_id = p_record_id
      AND current.revision = p_expected_revision
    RETURNING * INTO saved;

    IF FOUND THEN
      RETURN QUERY SELECT
        'saved', saved.revision, saved.payload, saved.deleted_at, saved.updated_at;
      RETURN;
    END IF;
  END IF;

  SELECT * INTO saved
  FROM public.dsa_app_records AS current
  WHERE current.record_type = p_record_type
    AND current.record_id = p_record_id;

  IF NOT FOUND THEN
    RETURN QUERY SELECT
      'conflict', NULL::bigint, NULL::jsonb, NULL::timestamptz, NULL::timestamptz;
  ELSE
    RETURN QUERY SELECT
      'conflict', saved.revision, saved.payload, saved.deleted_at, saved.updated_at;
  END IF;
END;
$function$;

ALTER TABLE public.dsa_legacy_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dsa_app_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dsa_app_relations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dsa_sync_conflicts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS dsa_legacy_records_anon_read ON public.dsa_legacy_records;
CREATE POLICY dsa_legacy_records_anon_read
  ON public.dsa_legacy_records FOR SELECT TO anon USING (true);

DROP POLICY IF EXISTS dsa_app_records_anon_all ON public.dsa_app_records;
CREATE POLICY dsa_app_records_anon_all
  ON public.dsa_app_records FOR ALL TO anon
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS dsa_app_relations_anon_all ON public.dsa_app_relations;
CREATE POLICY dsa_app_relations_anon_all
  ON public.dsa_app_relations FOR ALL TO anon
  USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS dsa_sync_conflicts_anon_all ON public.dsa_sync_conflicts;
CREATE POLICY dsa_sync_conflicts_anon_all
  ON public.dsa_sync_conflicts FOR ALL TO anon
  USING (true) WITH CHECK (true);

GRANT USAGE ON SCHEMA public TO anon;
GRANT SELECT ON public.dsa_legacy_records TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.dsa_app_records, public.dsa_app_relations, public.dsa_sync_conflicts
  TO anon;
GRANT EXECUTE ON FUNCTION public.dsa_write_app_record(
  text, text, jsonb, bigint, boolean, text
) TO anon;

-- Verification report: source row count and archived count should match.
SELECT
  (SELECT count(*) FROM public.dsa_records) AS source_rows,
  (SELECT count(*) FROM public.dsa_legacy_records
   WHERE source_table = 'public.dsa_records') AS archived_rows,
  (SELECT count(*) FROM public.dsa_legacy_records
   WHERE source_table = 'public.dsa_records') =
  (SELECT count(*) FROM public.dsa_records) AS archive_count_matches;

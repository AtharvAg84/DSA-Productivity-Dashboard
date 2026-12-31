# Supabase data model

The configured project has the additive schema from [`migrations/20261231_dsa_cloud_sync.sql`](./migrations/20261231_dsa_cloud_sync.sql). That migration does not rename, alter, delete, or change policies on the existing `public.dsa_records` table.

## Tables

| Table | Contents | Relationships / access |
|---|---|---|
| `dsa_legacy_records` | Immutable JSONB snapshots of the original `dsa_records` rows, identified by content hash and duplicate occurrence because the source table has no primary key. | Anonymous `SELECT` only. Existing `dsa_records` remains unchanged; the verified archive count is 373. |
| `dsa_app_records` | JSONB documents keyed by `(record_type, record_id)`, including the uploaded workbook history and older app records. The current workbook rows are marked `importSource = workbook-2026-12-31` and have a stable source-row ID. | The website selects only the 436 tagged workbook rows. Problem and video metadata are preserved inside each entry payload. |
| `dsa_app_relations` | Relations used by the earlier cloud implementation to link entries, problems, videos, and targets. | Composite foreign keys point to `dsa_app_records`. The current page does not write or synchronize these relations. |
| `dsa_sync_conflicts` | Conflict copies retained by the earlier cloud implementation. | The current page does not create or resolve conflicts. |

The workbook upload was append-only. Four hundred workbook occurrences already had matching content in the cloud. The remaining 36 identical repeated occurrences were added with distinct stable IDs. The resulting 436 tagged `historical_entry` records were verified against all 436 workbook rows; existing cloud rows were neither updated nor deleted. A second identical set of 436 tagged `daily_entry` rows is also present and remains untouched. The website filters for `record_type = historical_entry`, so only one copy is displayed.

## Current website behavior

`js/cloud-data.js` reads the tagged 436-row workbook on page load. It does not upload browser changes, write to Supabase, synchronize LocalStorage, or perform conflict handling. New entries and edits continue to use browser LocalStorage. If the cloud request fails or does not return all 436 valid records, the app uses the bundled local history instead.

## RLS and security implications

There is no login or per-user identity. The existing migration grants `anon` **read, insert, update, and delete** on `dsa_app_records`, `dsa_app_relations`, and `dsa_sync_conflicts`, and `SELECT` only on `dsa_legacy_records`. It does not change `dsa_records` permissions.

The current website only reads workbook data, but its public publishable/anon key can still be used by anyone to make direct API writes or deletions allowed by those existing policies. RLS cannot distinguish the owner's visitors without an identity mechanism. Never use a service-role key or database password in browser code. Tighten the policies in Supabase if anonymous modification of the shared tables is not acceptable.

## Deployment

The project URL and public publishable/anon key are configured in `js/supabase-config.js`. Deploy the repository root to GitHub Pages. On a successful read, the header shows **Cloud workbook loaded · 436 rows**. New entries and edits remain local to the browser and are not uploaded.

# Supabase data model

Apply [`migrations/20261231_dsa_cloud_sync.sql`](./migrations/20261231_dsa_cloud_sync.sql) from the Supabase SQL Editor. The migration is additive. It does not rename, alter, delete, or change policies on `public.dsa_records`.

## Tables

| Table | Contents | Relationships / access |
|---|---|---|
| `dsa_legacy_records` | Immutable JSONB snapshots of each existing `dsa_records` row. IDs are `dsa_records:<content-hash>:<duplicate-number>` because the source has no primary key. | Anon `SELECT` only. The source table remains untouched. Re-running the snapshot insert does not add unchanged source rows twice. |
| `dsa_app_records` | One JSONB document per stable app record ID: historical entry, current Daily Log entry, target, problem, video, or shared non-secret settings. `created_at`, `updated_at`, `revision`, and soft-delete metadata support history and optimistic writes. | Composite primary key `(record_type, record_id)`. Daily entries retain nested problem/video metadata; standalone problem/video documents and the relation table make those links queryable. |
| `dsa_app_relations` | Explicit links from Daily Logs to problems/videos, targets to completion entries, and problems to targets. | Both endpoints use composite foreign keys to `dsa_app_records`; deleting a record cascades its relation rows. |
| `dsa_sync_conflicts` | Both local and cloud JSONB versions when a client detects conflicting edits. | Conflicts are kept rather than silently discarded; the browser can export its conflict copies. |

Historical entries (`record_type = 'historical_entry'`) are distinct from current entries (`daily_entry`). The old `dsa_records` table is copied as raw archive data and is not merged into dashboard totals; the same historical data is already bundled with the app and remains locally usable offline. Current application records and target state are separately synchronized.

## RLS and security implications

This implementation intentionally has no login or per-user identity. The SQL grants:

- `anon` **read, insert, update, and delete** on `dsa_app_records`, `dsa_app_relations`, and `dsa_sync_conflicts`, including all users' shared records.
- `anon` **read only** on `dsa_legacy_records`.
- No new grants or policies on the existing `dsa_records` table.

These policies are not private storage. Anyone who can load the public site can use its publishable/anon key to read, modify, or delete the shared app records and conflict copies. RLS cannot distinguish the owner's browsers from other visitors without an identity mechanism. Never use a service-role key, database password, or other privileged credential in browser code. Use a private site and a protected server/auth design instead if this exposure is not acceptable.

`dsa_write_app_record` is a `SECURITY INVOKER` function. It performs a revision-checked write and returns the current revision/payload/timestamp with `conflict` instead of overwriting a row whose revision changed since the caller read it.

## Apply and verify

1. Copy the contents of the SQL migration into Supabase **SQL Editor** and run it.
2. Verify its final report says `archive_count_matches = true`. This confirms every current `dsa_records` row has an immutable archive copy; the script does not assume the count is 373.
3. Configure the public project URL and publishable/anon key in `js/supabase-config.js`.
4. Open **Settings → Supabase cloud sync → Preview migration**. Review counts before selecting **Migrate and enable sync**. Original LocalStorage entries are retained after upload.

The app's first-time migration does not run until the user confirms the preview. It then uploads only records whose stable ID/content differs from the cloud copy. Later edits use the revision-checked RPC and are debounced.

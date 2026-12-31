# Supabase data model

The configured project has the additive schema from [`migrations/20261231_dsa_cloud_sync.sql`](./migrations/20261231_dsa_cloud_sync.sql). That migration does not rename, alter, delete, or change policies on the existing `public.dsa_records` table.

## Tables

| Table | Contents | Relationships / access |
|---|---|---|
| `dsa_legacy_records` | Immutable JSONB snapshots of the original `dsa_records` rows, identified by content hash and duplicate occurrence because the source table has no primary key. | 373-row backup. The original migration grants anon `SELECT`; the follow-up migration revokes app access. |
| `dsa_app_records` | JSONB documents keyed by `(record_type, record_id)`, including workbook history, newly created log entries, and older app records. Workbook rows use `importSource = workbook-2026-12-31`; new app entries use `cloudSource = daily-log-new-v1`. | The website selects the 436 tagged workbook rows and tagged new log entries. Problem and video metadata are preserved inside each entry payload. |
| `dsa_app_relations` | Relations used by the earlier cloud implementation to link entries, problems, videos, and targets. | Composite foreign keys point to `dsa_app_records`. The current page does not use this table; the follow-up migration revokes anon access. |
| `dsa_sync_conflicts` | Conflict copies retained by the earlier cloud implementation. | The current page does not use this table; the follow-up migration revokes anon access. |

The workbook upload was append-only. Four hundred workbook occurrences already had matching content in the cloud. The remaining 36 identical repeated occurrences were added with distinct stable IDs. The resulting 436 tagged `historical_entry` records were verified against all 436 workbook rows; existing cloud rows were neither updated nor deleted. An accidental second set of 436 `daily_entry` rows was verified to have the same IDs and payloads as the canonical workbook set, then removed on 2026-12-31. The 436 canonical `historical_entry` records remain.

The original `public.dsa_records` table is separate and unchanged. It has 373 rows, with the archived snapshot's latest `Date` of 2026-12-27. The December 31 workbook and newly created app log rows live in `dsa_app_records`; they are not copied into `dsa_records`. The public anon role receives HTTP 401 when selecting `dsa_records`, which is why the GitHub Pages app reads `dsa_app_records` instead.

## Current website behavior

`js/cloud-data.js` reads the tagged 436-row workbook and tagged new log entries on page load. It inserts only newly created Daily Log entries using stable entry IDs. Failed inserts stay in a LocalStorage queue and are retried when connectivity returns. An ID collision with different cloud content is reported and never overwritten. Edits and deletions remain local. If the workbook read fails or returns fewer than 436 valid records, the app uses bundled history.

## RLS and security implications

There is no login or per-user identity. The original migration grants `anon` **read, insert, update, and delete** on `dsa_app_records`, `dsa_app_relations`, and `dsa_sync_conflicts`, and `SELECT` on `dsa_legacy_records`. It does not change `dsa_records` permissions. Those broad policies are still active in the live project until the follow-up migration is run. Execute [`migrations/20261231_restrict_anon_access.sql`](./migrations/20261231_restrict_anon_access.sql) in the Supabase SQL Editor to remove unnecessary public permissions while retaining the app's read and new-entry insert behavior. The follow-up SQL preserves all records and does not change `dsa_records`.

The app code inserts only newly created Daily Log rows. Before the follow-up migration is applied, the public anon key can also be used for all operations permitted by the original broad policies. Afterward, the app still allows anonymous inserts matching its new-entry marker; without authentication, a visitor could imitate that marker and add fake log entries. Never use a service-role key or database password in browser code. Preventing anonymous writes entirely requires an authenticated user or a server-side write endpoint.

Live inventory audited on 2026-12-31 after removing the verified duplicate copy: `dsa_app_records` has 1,636 rows, including 436 canonical workbook `historical_entry` rows, 394 untagged older `daily_entry` rows, 373 older `historical_entry` rows, and older target/problem/video/settings records. `dsa_app_relations` has 182 rows after foreign-key cascades from the duplicate removal. `dsa_sync_conflicts` has 102 unresolved conflict records (42 historical-entry, 59 target, and 1 settings). These older rows and conflict records were retained; review them before any additional deletion.

## Deployment

The project URL and public publishable/anon key are configured in `js/supabase-config.js`. Deploy the repository root to GitHub Pages. On a successful read, the header shows **Cloud workbook loaded · 436 rows**. New entries are inserted once and appear in another browser after reload; later edits and deletions are not uploaded.

Run the access-restriction migration in the Supabase SQL Editor before deployment. Then verify that anon can read the tagged 436 workbook rows and insert tagged new Daily Log rows, but cannot update/delete app rows or access the legacy archive, relations, or conflict table.

# Target Planner and December Import Test Report

Test date: 2026-12-28

## Test environment

- Local app: `http://127.0.0.1:8878/#targets`
- Browser storage was confined to this local test origin.
- The browser run used isolated local-origin storage; the import count and saved record details were checked before and after reload.
- No Gemini API key was configured; the existing no-key/manual-review path was tested, not a live Gemini response.
- Browser-loaded application scripts executed during the flow tests, and `git diff --check` passed. A standalone Node.js syntax check could not run because Node.js is not installed in this environment.

## Regression results

| Area | Result | Evidence |
|---|---|---|
| Normal completion and Daily Log integration | Pass (prior regression run) | A target with complete metadata created a Daily Log entry with its title, URL, platform, practice date/type, and target ID. Target completion followed successful log creation. |
| Missing information and Gemini handling | Pass (implementation and fallback) | Target completion reuses the existing Gemini manager when configured. Without a key, uncertain metadata is flagged for review and no unverified topic or difficulty is fabricated. A live Gemini response was not tested. |
| Failed logging and duplicate protection | Pass (prior regression run) | Completion state is saved only after successful entry creation; repeated target actions reuse the target-linked entry. |
| Quick Notes | Pass (prior regression run) | Notes are capped at 150 characters in the UI and storage, show a live character count, persist after reload, update against the stable target ID, and remain independent of log completion. |
| Existing current-month match | Pass (browser regression) | “Contiguous Array” matched the existing LeetCode entry by platform and canonical URL. The dialog showed December 18, 2026 and Revised, with no date or practice-type input. Confirm linked the target to that entry without increasing the 42-entry Daily Log. |
| Existing-match undo and persistence | Pass (browser regression) | Undo returned the target to pending while leaving the existing Daily Log record byte-for-byte unchanged. Linking again and reloading retained the association and kept the log at 42 entries. |
| No matching current-month entry | Pass (browser regression) | “Largest Rectangle in Histogram” showed only the no-match explanation and “Mark target done”; the dialog contained no date, select, or practice-type controls. Confirm marked the target retrospectively complete without creating a Daily Log entry. |
| No-match persistence and undo | Pass (browser regression) | Reload preserved the target-only retrospective completion. Undo returned it to pending; the Daily Log remained at 42 entries throughout. |
| Workbook import contents | Pass (browser regression) | The supplied workbook produced 42 Daily Log rows, containing 58 problem objects and 2 videos. One row retains its supplied retrospective classification. Three problem objects have no URL; those values remain blank rather than being guessed. |
| Workbook metadata and URLs | Pass (browser regression) | All 58 problem objects matched their workbook-imported IDs, titles, platforms, and exact URLs in browser storage; no problem object was missing or altered. |
| Import idempotency | Pass (browser regression) | Reloading reran initialization without changing the 42-row Daily Log count or the existing target-to-entry link. The import merges duplicate rows using normalized record contents and occurrence counts. |
| Overview counts for retrospective records | Pass (prior regression run) | Retrospective problems remain visible in Daily Log history and streak activity but are excluded from problem-solving, platform, topic, and overview problem-count aggregations. Normal problems remain counted. |
| Export classification | Pass (prior regression run) | Export includes retrospective classification, actual practice date, logging timestamp, and target association. |

## Retrospective behavior clarification

“Did Earlier This Month” now uses the existing Daily Log as the source of truth:

- If a matching current-month problem exists, the user confirms linking it. The recorded date and New/Revised classification are displayed; neither is requested again.
- If no match exists, the user can mark the target done only. No date or practice type is requested and no Daily Log entry, streak activity, or graph count is created.
- A normal completion is not overwritten; it must be undone explicitly before an earlier-practice action can be applied.

## Import and privacy notes

- The import uses only the provided workbook data and preserves empty fields rather than synthesizing missing problem information.
- Imported workbook data and browser-created Daily Log entries remain in browser storage. The test browser used the isolated local origin, not the user's production origin.

## Supabase cloud integration status

Test date: 2026-12-31

### Schema information supplied for implementation

- `public.dsa_records` was reported to have 25 nullable export-style columns, no primary key and no table constraints; RLS is enabled and not forced.
- The table was not modified by the code changes. The migration adds an immutable JSONB snapshot table and computes IDs from row content plus duplicate occurrence.
- The repository's `data/data.js` contains 331 bundled rows and `data/december-2026.js` contains 42 import rows. Together they account for 373 bundled/import rows; the SQL migration's final query reports the actual source/archive counts when executed.

### Local browser smoke tests — pass

- Served the app on an isolated local origin. The browser loaded all app scripts without a page error and rendered the dashboard with the expected 331 historical rows, 42 December import rows, 340 targets, and 373 combined log entries.
- Created a Daily Log record through the existing UI, verified its problem/activity and creation/update timestamps in LocalStorage, reloaded and confirmed it remained present, then removed the test-only row. The isolated browser returned to 373 entries.
- Simulated an old LocalStorage profile with 42 December rows bearing per-browser random IDs. Startup normalized them to deterministic content/occurrence IDs without adding rows; the resulting import still contained 42 rows. A linked target entry ID was also remapped in the target state.
- In the earlier isolated smoke test, the unconfigured placeholder key kept the cloud status in LocalStorage fallback mode.
- At the time of this earlier local-only test, Excel library availability was confirmed; no cloud-dependent export test or live database operation was performed.

### Live one-time workbook import — pass

- Read the live Supabase project using the configured public publishable/anon key. `dsa_app_records`, `dsa_app_relations`, and `dsa_legacy_records` were reachable.
- Verified `dsa_legacy_records` still contains 373 snapshots of `public.dsa_records`; the source table was not modified.
- Compared all 436 workbook rows against existing cloud entry contents. Four hundred occurrences were already represented. Appended the 36 missing repeated occurrences using stable source-row IDs and `resolution=ignore-duplicates`; no existing rows were updated or deleted.
- Re-read the tagged import from Supabase. It returned 436 rows, 436 distinct workbook source-row numbers, and zero payload mismatches.
- Final audit found another identical 436-row `daily_entry` copy in the cloud table. It was retained untouched; the app reads only the canonical tagged `historical_entry` copy, so this does not duplicate the displayed workbook.

### Browser display and dashboard totals — pass

- Served the app locally and loaded the tagged workbook through the same Supabase JSONB filter used by the app. The header showed `Cloud workbook loaded · 436 rows`.
- The app exposed exactly 436 Daily Log entries: 573 new problems, 865 revised problems (1,438 total), 147 embedded problem objects, and 4 videos. These values match the workbook's `All Entries` sheet.
- Source labels matched: 331 `Excel import` rows and 105 `Added in app` rows. The app preserves those labels in Excel export.
- Exported workbook verification returned 436 rows, all 25 columns, and the same two source-label counts. During that read/export check, the workbook request path used `GET`.
- Forced a Supabase request failure: the app fell back to the bundled 373 entries. Restoring the network-loaded page returned it to 436 cloud entries.

### Rolling 12-month dashboard charts — pass

- Served the app on 2027-01-01 and verified both Dashboard charts use the trailing window 2026-02-01 through 2027-01-01.
- The Daily Activity heatmap rendered 335 date cells from 2026-02-01 to 2027-01-01 and month labels for all 12 months. It included the current date.
- The Problems per Month chart rendered 12 month groups and matched the cloud-backed entries in the rolling window: 242 new and 759 revised problems.
- The chart totals matched the heatmap total of 1,001 problems. All month bars and labels were generated from the same rolling window.
- No year-selector switching remains on these two charts; they continue to move forward automatically as the calendar date changes.
### New Daily Log entry upload and offline retry — pass

- Created a uniquely identified Daily Log entry through the app UI. The browser queued then inserted it as `record_type=daily_entry` with `cloudSource=daily-log-new-v1`; a direct Supabase read returned the exact matching payload.
- Reloaded the app and verified the entry was fetched from Supabase and appeared in the cloud-backed application data (436 workbook rows plus 1 new log entry).
- Simulated offline mode and created another entry through the UI. It remained locally saved, appeared in `dsa.tracker.cloud-pending-new.v1`, and the status showed one entry queued.
- Restored connectivity. The queue emptied automatically, a Supabase REST read returned the exact record with the expected marker, and the cloud status showed one new log entry.
- Deleted only the two uniquely marked temporary test rows from Supabase and the isolated browser's LocalStorage. A final reload returned to 436 entries, with no pending uploads or test rows.
- This verifies the regular Daily Log creation path and offline retry. Target-completion creation, edit/deletion non-upload behavior, conflict handling, and a separate physical browser were not independently exercised in this test.

### Supabase cleanup audit — pass

- Confirmed `public.dsa_records` still has 373 rows; its archived snapshot ranges from 2025-01-23 through 2026-12-27. The table was not modified and anon `SELECT` is denied.
- Verified the app's 436 canonical workbook rows are in `dsa_app_records`, not `dsa_records`.
- Verified the separate 436-row `daily_entry` workbook copy had the same IDs and payloads as the canonical `historical_entry` rows, then deleted only that exact duplicate set. The app still reloads all 436 canonical rows.
- Post-cleanup counts: 1,636 `dsa_app_records`, 182 `dsa_app_relations`, 102 unresolved `dsa_sync_conflicts`, and 373 `dsa_legacy_records`. The remaining old sync rows and conflicts were not deleted because they may contain distinct data.
- Inspected the one settings record and conflict payloads for Gemini/API-key fields and key-shaped values; none were found.
- Removed the local workbook and transcript files from Git tracking while retaining their local copies; added ignore rules so they are not added again.
- Added a non-destructive follow-up SQL migration to restrict anon permissions. It has not been applied because this workspace has no Supabase SQL/admin execution access.

### Scope and remaining checks

- GitHub Pages deployment has not been run from this workspace; after deployment, verify the header reads `Cloud workbook loaded · 436 rows`.
- The app falls back to bundled history if Supabase is unavailable or the tagged import is incomplete. New Daily Log entries upload when available; edits and deletions remain local.
- Existing RLS policies allow anonymous direct writes to the app tables. The app code is limited to inserting newly created Daily Log entries; this is documented in [`supabase/README.md`](./supabase/README.md).
- Node.js is unavailable in this environment, so `node --check` could not run. The modified scripts executed in the browser validation.

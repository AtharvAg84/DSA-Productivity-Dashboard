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
- Verified the Supabase SDK loaded but the unconfigured placeholder key kept the cloud status in LocalStorage fallback mode.
- Excel library availability was confirmed; no cloud-dependent export test or live database operation was performed.

### Live Supabase tests — not run

This workspace has no configured project URL or publishable/anon key, and the migration could not be run against the project. Consequently, no actual Supabase reads or writes have been verified. The following must be run after applying the SQL migration and configuring `js/supabase-config.js`:

| Required test | Status |
|---|---|
| Verify schema migration, idempotent legacy archive, and exact `dsa_records` count | Not run |
| Preview and first-time LocalStorage migration, including local/cloud overlaps | Not run |
| Daily Log create/edit/delete and nested problem New/Revised metadata | Not run |
| Target completion, custom URL/note edits, and linked-entry relationships | Not run |
| Video add/edit and cross-browser reload | Not run |
| Offline edit, reconnect retry, duplicate prevention, and revision conflict handling | Not run |
| Retrospective original practice date and monthly totals | Not run against cloud |
| Excel export and existing dashboard statistics after cloud hydration | Not run against cloud |

The app's LocalStorage fallback and previous browser regression results above are separate from cloud validation. Do not describe synchronization as working until the listed live operations have been exercised in the configured Supabase project.

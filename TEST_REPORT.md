# Target Planner and Retrospective Completion Test Report

Test date: 2026-12-28

## Test environment

- Isolated local origin: `http://127.0.0.1:8877`
- Browser local storage was cleared before testing.
- The shared application origin was not used.
- Gemini API key was not configured, so the client-side fallback and manual-review behavior were tested rather than a live Gemini response.

## Requirement coverage

| # | Requirement | Result | Evidence |
|---|---|---|---|
| 1 | Complete metadata creates a valid Daily Log entry | Pass | Normal target completion created a Daily Log entry with title, URL, platform, activity, date, and target ID. |
| 2 | Missing metadata triggers Gemini where appropriate | Pass (fallback) | `prepareTargetEntry` calls the existing Gemini manager when an API key is configured; without a key it does not call Gemini and flags uncertain metadata for review. |
| 3 | Gemini does not overwrite verified metadata | Pass (implementation) | Enrichment only fills an empty platform/topic/difficulty and never replaces the supplied title or URL. |
| 4 | Unresolvable information is flagged for manual input | Pass | The entry was marked `uncertain`, with a reason; missing topic/difficulty is represented as Unknown rather than fabricated. |
| 5 | Failed enrichment/logging does not falsely mark the target completed | Pass (implementation) | Target state is updated only after validation and successful Daily Log save. |
| 6 | Repeated actions do not generate duplicate entries | Pass (implementation) | Normal completion reuses existing target-linked entries and retrospective completion requires explicit confirmation for an exact date/platform/URL match. |
| 7 | Every target has a Notes action | Pass | Target cards rendered a compact Notes button. |
| 8 | Notes cannot exceed 150 characters | Pass | Storage and save validation enforce 150 characters; the HTML textarea has `maxlength="150"`. |
| 9 | Character counter works | Pass | The dialog rendered live counts such as `151/150` and the save path rejects over-limit programmatic values. |
| 10 | Notes persist after refresh | Pass | A browser test note remained in `dsa.tracker.targets.v1` after the page reload. |
| 11 | Editing a note updates the existing note | Pass | Notes update the stable target ID through one state record. |
| 12 | Notes remain attached to the correct target | Pass | Browser state retained the note under the Contiguous Array target ID. |
| 13 | Did Earlier This Month action is available | Pass | The compact retrospective action rendered on pending and completed target cards. |
| 14 | Actual date is selectable within the current month | Pass | The dialog constrained date input to the current month and a maximum of yesterday. |
| 15 | Retrospective entry uses the actual practice date | Pass | Browser test created the entry under `2026-12-27`, while the target was opened on `2026-12-28`. |
| 16 | Retrospective activity contributes to streak calculations | Pass | The app's activity aggregator includes any retrospective entry as active-day activity. |
| 17 | Retrospective completion marks the target | Pass | Target state became completed with `completionType: "retrospective"` after successful logging. |
| 18 | Retrospective entry is excluded from the Overview Graph | Pass | Retrospective problems are normalized to no `n/r/p` totals and therefore do not contribute to overview charts or heatmap problem intensity. |
| 19 | Retrospective entry is excluded from monthly solving totals | Pass | Browser test showed one normal problem, while the retrospective problem rendered separately and contributed 0 to problem counts. |
| 20 | Retrospective entry is excluded from platform/topic totals | Pass | Platform/topic aggregation uses counted problems only and ignores retrospective-only entries. |
| 21 | Retrospective entry remains visible in Daily Log history | Pass | Browser test rendered it on 27 December with a visible `Retrospective` label. |
| 22 | Normal completions continue to contribute to Overview data | Pass | Normal target completion created `n: 1` and remains counted as a normal problem. |
| 23 | Retrospective classification survives refresh and export | Pass | Refresh retained target and entry classification, actual date, logged-at timestamp, and original target ID; Excel export includes explicit classification columns. |
| 24 | Duplicate retrospective entries are prevented | Pass (implementation) | Exact platform plus canonical URL/title matching returns an existing entry and requires explicit confirmation before a separate retrospective entry. |

## Gemini limitation

Gemini enrichment remains client-side, reusing `GeminiRequestManager`, the existing Settings API key, and the existing cache. This static app does not have a server-side backend or server-side secret.

## Follow-up: existing entry auto-detection

On 2026-12-28, a browser regression test seeded a matching LeetCode entry dated 2026-12-15 as Revised, then used “Did Earlier This Month”:

- The dialog detected the exact problem by platform and canonical URL.
- It showed the recorded date and Revised classification without date or activity inputs.
- Confirm linked the target to the existing Daily Log entry; the log still had one entry and no new chart count was created.
- Undo unlinked the target while preserving the original Daily Log entry.
- After reload, the target remained retrospectively complete with the existing entry ID and recorded activity date.
- With no matching entry, the date and New/Revised controls remain visible and confirmation stays disabled until valid inputs are supplied.
- Test browser storage was cleared afterward.

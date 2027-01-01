# DSA Life Tracker 🔥

A personal dashboard to track my Data Structures & Algorithms journey, including problem-solving, revision, video learning, daily consistency, and long-term progress.

Built with vanilla JavaScript and designed for GitHub Pages.

## Features

- Dashboard: Total problems, new vs. revised questions, active days, logged hours, and streaks.
- Activity Heatmap: GitHub-style contribution calendar with monthly separation and dynamic years.
- Streak Tracker: Current streak, longest streak, weekly activity, milestones, and celebrations.
- Daily Logger: Record video learning and problem-solving together.
- Target Planner: Browse the dated LeetCode, Codeforces, and CodeChef plans; complete a target as New or Revised to create its Daily Log entry automatically.
- Target synchronization: Target IDs are stored on their generated Daily Log entries. Deleting the linked entry returns the target to pending; an explicit undo removes both together.
- Quick target notes: Each target has a 150-character note saved independently under its stable target ID.
- Earlier-this-month targets: “Did Earlier This Month” links a matching current-month Daily Log problem using its recorded date and practice type. If there is no match, it marks the target done only; it does not ask for a date or practice type and does not create a Daily Log entry.
- December 2026 records from the supplied workbook are merged into browser storage on first load. The import is idempotent and preserves the per-problem metadata and links provided in the workbook without duplicating matching local records.
- YouTube Video Metadata: Paste a YouTube or youtu.be URL to fetch its available title, channel, and thumbnail. The existing Gemini key can suggest a topic from those fields; each video is saved separately.
- Problem Tracking: Add multiple problems to a day; choose New or Revised for each problem using a keyboard-accessible segmented control. New problem entries default to Revised.
- Problem Links: Review identified problem details and safely open saved HTTP(S) links from the daily log.
- Platform Tracking: Organise activity by coding platform.
- Company Preparation: Maintain company-specific preparation tags.
- Daily Log: One compact card per calendar date groups all saved activities; search, filter, sort, edit, and delete individual records while retaining problem counts and completion status.
- Revision Radar: Rebuild topic schedules from saved solved and revised metadata using a controlled, case-insensitive alias taxonomy. The latest valid practice date wins; known aliases and reliable problem patterns map to one canonical DSA category, while ambiguous labels are excluded from priorities and listed for review. Show up to eight unique overdue, due-today, or upcoming topics. Imported completion/test-case outcomes are used only when present; app-created entries without recorded performance receive a consistent 1-day follow-up. Successful revisions advance through 3, 7, 14, 30, then 45-day intervals. Editing or deleting entries recalculates the schedule from saved activity.
- Daily Goals: Set and monitor daily problem-solving targets.
- Excel Export: Download the complete activity dataset as an Excel workbook.
- Rolling Dashboard Charts: Daily Activity and Problems per Month show the trailing 12 calendar months, ending on the current date.
- Cloud Workbook Data: Load the imported 436-row workbook from Supabase. Newly created Daily Log entries upload to Supabase; edits and deletions remain in browser LocalStorage.
- Contextual Time Tracking: Video time appears with video learning, is retained while switching form modes, and is only saved when video learning is selected.

## Streak Rules

1. At least one qualifying activity is required per day.
2. Consecutive active days increase the streak.
3. Missing a day resets the streak.
4. No streak freezes.
5. No streak repairs.
6. No artificial protection mechanisms.

## Tech Stack

- HTML5
- CSS3
- JavaScript (ES6+)
- Responsive custom CSS
- SheetJS
- SVG / Charts
- Browser `localStorage`
- Supabase JavaScript SDK v2 (publishable/anon key; no service-role key)

The site is static HTML, CSS, and JavaScript and needs no build step. It can be deployed from the repository root on GitHub Pages. Asset URLs are relative to the project root.

## Project Structure

```text
dsa-life-tracker/
├── index.html
├── css/
│   ├── styles.css
│   └── targets.css
├── js/
│   ├── app.js
│   ├── targets.js
│   ├── target-storage.js
│   ├── target-daily-log.js
│   ├── supabase-config.js
│   └── cloud-data.js
├── data/
│   ├── data.js
│   ├── december-2026.js
│   └── targets.js
├── supabase/
│   ├── README.md
│   └── migrations/
│       ├── 20261231_dsa_cloud_sync.sql
│       └── 20261231_restrict_anon_access.sql
├── tools/
│   └── build_data.py
├── README.md
├── TEST_REPORT.md
└── .gitignore
```

## Getting Started

### Run Locally

1. Clone the repository:

```bash
git clone https://github.com/YOUR_USERNAME/dsa-life-tracker.git
cd dsa-life-tracker
```

2. Start a local server:

```bash
python -m http.server 8000
```

3. Open:

```text
http://localhost:8000
```

> Note: Python is only used here to start a local server. The website itself does not require Python or a backend.

## GitHub Pages Deployment

1. Push the project to a GitHub repository.
2. Open `Settings` → `Pages`.
3. Select `Deploy from a branch`.
4. Choose the `main` branch.
5. Select the `/` (root) folder.
6. Save.

Your website will be available at:

```text
https://YOUR_USERNAME.github.io/dsa-life-tracker/
```

## Data & Backup

- Historical records are bundled in `data/data.js`.
- The December 2026 workbook records are imported once into browser storage from `data/december-2026.js`; existing identical rows are matched by exported data. Stable content/occurrence IDs keep the same bundled imports consistent across browsers, and legacy target-to-entry links are remapped when older random import IDs are normalized.
- Newly created records are stored in browser `localStorage` and uploaded to Supabase when online. Failed uploads remain in a local pending queue and retry when connectivity returns. Edits and deletions stay in browser `localStorage`.
- The existing `dsa.tracker.entries.v1` and settings keys are retained; bundled records are not rewritten when entries are added or edited.
- Target completion and user-added problem links are stored separately under `dsa.tracker.targets.v1`; repeated imports update the plan without resetting saved progress.
- The supplied `chat.txt` and `chat_with-links.txt` provide 445 question appearances (287 LeetCode, 120 Codeforces, and 38 CodeChef), consolidated into 340 targets by platform and canonical problem URL while retaining their source references. Problem URLs are preserved from the linked transcript. The 80-question comeback progression has no fixed calendar dates, so targets without any dated assignment are available in the Unscheduled view. Individual topic tags and LeetCode difficulty values were not supplied. The earlier 106-question LeetCode sheet is not included; its 101-question carry-forward is present in the dated mixed schedule.
- Excel export includes historical and browser-created records.
- The 436-entry workbook history is loaded from Supabase. Only newly created Daily Log entries are uploaded; they appear in another browser after that browser reloads. Edits and deletions remain local. If Supabase is unavailable, the bundled 373-entry history remains available.
- Export backups regularly to avoid losing locally stored changes.
- The Python utility in `tools/build_data.py` is optional and only required when rebuilding the historical dataset from Excel files.
- YouTube duration and description are not returned by the lightweight metadata service used here, so those fields remain empty unless entered manually. Fetching metadata sends the public video URL to noembed.com; Gemini topic suggestions use the existing key configured in Settings.

## Privacy

This application is entirely client-side. If deployed through a public GitHub Pages repository, bundled historical records and notes are publicly accessible.

Use a private repository if your records should remain private.

### Gemini API key

Configure the Gemini API key from **Settings → Integrations → Gemini**. GitHub Pages does not provide server-side environment variables to browser JavaScript, and GitHub Actions Secrets are not runtime secrets for a deployed static site. The key is stored in this browser's local storage and is visible to anyone able to inspect the browser or its local storage. For a deployed site, restrict the key to the GitHub Pages HTTP referrer and restrict API access to the Gemini API. The key is not included in application entries or Excel exports.

## Supabase workbook data

The source workbook `DSA_Tracker_2026-12-31.xlsx` was imported as 436 rows in `public.dsa_app_records`, tagged with `importSource = workbook-2026-12-31`. Each source row has a stable ID, including repeated rows with identical contents. The one-time import preserved existing cloud rows: 400 workbook occurrences were already represented, and 36 missing repeated occurrences were appended; no existing rows were updated or deleted. An accidental second copy of those 436 rows as `daily_entry` records was verified against IDs and payloads, then removed; the canonical tagged `historical_entry` set remains. The source workbook and transcript files are not needed to run or deploy the site, remain on the local machine, and are excluded from Git.

The configured page reads this workbook on startup and uses it as the historical Daily Log. It inserts only newly created Daily Log records as tagged `daily_entry` rows, using stable entry IDs and a LocalStorage retry queue for offline failures. It does not upload edits or deletions or resolve conflicts. If the cloud request fails or returns an incomplete workbook, the app falls back to bundled history.

The existing schema and archive are already present in the configured Supabase project. The original `public.dsa_records` table was not changed; it still has 373 rows, with the archived snapshot's latest `Date` of 2026-12-27. The 436-row December 31 workbook is in `public.dsa_app_records`, not `public.dsa_records`; the website reads that table. No extra setup or upload is needed for this project. A different Supabase project would also need the tagged workbook records imported; applying the schema migration alone does not copy them. Never use a service-role key or database password in browser code.

The publishable/anon key is public. The original live RLS policies grant anonymous users broad access to app tables until the follow-up access-restriction migration is run. Afterward, the app allows anonymous reads of the published workbook and inserts tagged new log rows; a visitor can still imitate those inserts. See [`supabase/README.md`](./supabase/README.md) for the policy details and SQL setup.

### Data inventory

The app's only LocalStorage keys are:

| Key | Stored data | Cloud behavior |
|---|---|---|
| `dsa.tracker.entries.v1` | Daily Log user rows, historical replacements/deletion markers, nested problems/videos, timestamps, and target links. | LocalStorage fallback; only newly created Daily Log entries are inserted in Supabase. |
| `dsa.tracker.cloud-pending-new.v1` | New entries waiting for an online Supabase insert. | Retried when connectivity returns; cleared only after insert success or matching-row verification. |
| `dsa.tracker.targets.v1` | Version 1 target state by stable target ID: completion, linked Daily Log ID, existing-entry-link flag, custom URL, New/Revised, normal/retrospective type, actual practice date, retrospective timestamp, note, and local update time. | Browser-local only. |
| `dsa.tracker.settings.v1` | Reminder enabled/time, daily goal, and Gemini API key. | Browser-local only. |
| `dsa.tracker.gemini.cache.v1` | Gemini classification and topic cache. | Remains browser-local. |
| `dsa.tracker.lastRemind` | Date the in-page reminder last fired. | Remains browser-local. |

Daily records retain date, phase, new/revised counts, time, video summary, platforms, company preparation, solved/revised topics, difficulty, completion and test-case data, notes, timezone, creation/update timestamps, target links, normal/retrospective completion type, actual practice date, retrospective logging timestamp, and original target ID. Individual problems retain stable ID, target ID, input/title, platform, problem number, URL, primary/secondary topics, difficulty, notes, contest flag, uncertainty/reason, New/Revised activity, and completion type. Videos retain ID, URL, title, channel, duration, thumbnail, description, topic, and manually-entered field metadata.

`data/data.js` contains 331 bundled historical rows and `data/december-2026.js` contains 42 import rows (373 together). `data/targets.js` contains 445 source appearances, consolidated at runtime into 340 stable targets with source references and assignment dates. The existing `dsa_records` table has 25 nullable export-style columns and no primary key or constraints; its RLS is enabled. Its rows are archived with deterministic content/duplicate IDs without modifying the source table. The user-reported count is approximately 373; the SQL migration reports the actual source and archive counts when it runs.

### RLS and anonymous access warning

There is no login or per-user identity. The migration grants `anon` read/insert/update/delete on `dsa_app_records`, `dsa_app_relations`, and `dsa_sync_conflicts`, and read-only access on `dsa_legacy_records`. It does not change `dsa_records` permissions. The app code writes only new Daily Log entries, but **anyone with the public key can use direct API requests for any operations allowed by those policies**. RLS cannot distinguish your browsers from other visitors without an identity mechanism. Full table and policy details are in [`supabase/README.md`](./supabase/README.md).

See [`TEST_REPORT.md`](./TEST_REPORT.md) for the live import and browser verification results.

## Dynamic Timeline

The tracker starts from 2025 and automatically accommodates future calendar years.

There is no predefined end year. The activity calendar and yearly analytics grow as time progresses.

## Purpose

This project is my long-term companion for:

- Building consistency in problem-solving.
- Strengthening DSA concepts through revision.
- Tracking learning and execution.
- Identifying weak or neglected topics.
- Measuring long-term improvement.

One day at a time. One problem at a time. Continuous improvement.

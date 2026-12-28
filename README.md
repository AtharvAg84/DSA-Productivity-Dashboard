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
- Local Persistence: Automatically save new records using browser `localStorage`.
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

The site is static HTML, CSS, and JavaScript. It does not need a build step or a backend and can be deployed from the repository root on GitHub Pages. Asset URLs are relative to the project root.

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
│   └── target-daily-log.js
├── data/
│   ├── data.js
│   ├── december-2026.js
│   └── targets.js
├── tools/
│   └── build_data.py
└── README.md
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
- The December 2026 workbook records are imported once into browser storage from `data/december-2026.js`; existing identical local rows are matched by their exported data to avoid duplicate counts.
- Newly created and modified records, including individual video metadata, are stored in browser `localStorage`.
- The existing `dsa.tracker.entries.v1` and settings keys are retained; bundled records are not rewritten when entries are added or edited.
- Target completion and user-added problem links are stored separately under `dsa.tracker.targets.v1`; repeated imports update the plan without resetting saved progress.
- The supplied `chat.txt` and `chat_with-links.txt` provide 445 question appearances (287 LeetCode, 120 Codeforces, and 38 CodeChef), consolidated into 340 targets by platform and canonical problem URL while retaining their source references. Problem URLs are preserved from the linked transcript. The 80-question comeback progression has no fixed calendar dates, so targets without any dated assignment are available in the Unscheduled view. Individual topic tags and LeetCode difficulty values were not supplied. The earlier 106-question LeetCode sheet is not included; its 101-question carry-forward is present in the dated mixed schedule.
- Excel export includes historical and browser-created records.
- Browser-created data belongs to that browser profile on that device and is not automatically synchronised across devices or browsers. Clearing site data or changing devices can remove access to it.
- Export backups regularly to avoid losing locally stored changes.
- The Python utility in `tools/build_data.py` is optional and only required when rebuilding the historical dataset from Excel files.
- YouTube duration and description are not returned by the lightweight metadata service used here, so those fields remain empty unless entered manually. Fetching metadata sends the public video URL to noembed.com; Gemini topic suggestions use the existing key configured in Settings.

## Privacy

This application is entirely client-side. If deployed through a public GitHub Pages repository, bundled historical records and notes are publicly accessible.

Use a private repository if your records should remain private.

### Gemini API key

Configure the Gemini API key from **Settings → Integrations → Gemini**. GitHub Pages does not provide server-side environment variables to browser JavaScript, and GitHub Actions Secrets are not runtime secrets for a deployed static site. The key is stored in this browser's local storage and is visible to anyone able to inspect the browser or its local storage. For a deployed site, restrict the key to the GitHub Pages HTTP referrer and restrict API access to the Gemini API. The key is not included in application entries or Excel exports.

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

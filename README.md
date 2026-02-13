# reflexify.io

A browser-first reflex testing website.  
Current tools:
- Click Speed (reaction-time tester with live stats, history and charts)
- Pointer Accuracy (aim test with run-based storage and trend stats)
- Tracking Accuracy (moving-target follow test with run-based tracking stats)

## Features
- Precision timing with `performance.now()`.
- Randomized wait phase to prevent anticipation.
- False-start detection (clicking too early).
- Timeout window per round (default `1000 ms`).
- Missed attempts (no click in time) are ignored and **not saved**.
- Run and all-time statistics:
  - Average, median, best, worst, standard deviation
  - Stored attempts, valid attempts, false starts
- Live charts:
  - Reaction timeline
  - Reaction distribution histogram
- Persistent browser storage via localStorage.
- JSON export/import.
- Home page with tool tiles for future modules.
- Pointer Accuracy:
  - Classic and Timed modes
  - Instant-next-target option (no spawn delay)
  - Run-based persistence (summary per run, no per-click storage)
  - Avg-hit timeline and distribution charts
- Tracking Accuracy:
  - Moving target with adjustable size and speed
  - Tracking score sampled over time
  - Run-based summary with timeline and distribution charts

## Run
Open `index.html` in your browser.

For development, you can also use any static file server.

## Structure
- `index.html` - Home/tool hub
- `tools/click-speed/index.html` - Click Speed app page
- `tools/pointer-accuracy/index.html` - Pointer Accuracy app page
- `tools/tracking-accuracy/index.html` - Tracking Accuracy app page
- `js/app.js` - Click Speed app logic
- `js/pointer-app.js` - Pointer Accuracy app logic
- `js/tracking-app.js` - Tracking Accuracy app logic
- `js/storage.js` - localStorage-only data layer
- `js/pointer-storage.js` - pointer run storage layer
- `js/tracking-storage.js` - tracking run storage layer
- `js/stats.js`, `js/charts.js` - stats and chart rendering
- `styles.css` - shared site styles

## Notes
- The app UI is fully in English.
- Space key triggers click input as an accessibility fallback.
- Data is stored in browser localStorage.

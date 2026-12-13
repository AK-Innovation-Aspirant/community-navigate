# Sterling browser audit

The runner independently audits the public GitHub Pages application and a locally served production build. The default matrix is 246 villas × two targets × two browser engines × two selection methods × two page flows, for 3,936 trials.

From the repository root, install the locked dependencies and browsers if needed. Then build and start production preview in one terminal.

```sh
conda activate community-navigate
npm ci
npx playwright install chromium webkit
npm run build
npm run preview -- --host 127.0.0.1 --port 4174 --strictPort
```

In another terminal with the same environment active:

```sh
node tools/browser-audit/run.mjs
```

Linux hosts may need the Playwright browser system dependencies. Use `--workers` to adjust concurrency, `--output` to choose a separate report directory, and `--deployed` or `--local` to override URLs. A short sample is `--villas A1,A2,A3 --modes sequential`. Reproductions can also narrow by `--targets deployed`, `--engines webkit`, or `--methods dropdown`. Use `--resume` with the same options and output directory to continue from the saved checkpoints after an interruption. Set `--modes fresh` to reload the app document before each villa. A fresh application load uses the same browser context within each group, so shared static resources may come from its HTTP cache. The first navigation in each group starts in a new browser context. Sequential trials select the next villa with the previous route still on the map.

The default output under `test-results/exhaustive-browser-audit/` contains a 246-row matrix, a trial-level CSV, raw results with diagnostics, a deployment fingerprint and an HTML report with linked PNG evidence. Open `report.html` locally. For an automation run, check `summary.json` for unexpected results. A completed run writes evidence even when a trial fails.

The phone profiles use Chromium with Pixel 7 viewport and touch settings and WebKit with the iPhone 13 profile. Device pixel ratio is set to 1 for stable framebuffer comparisons. These profiles do not exercise physical phone GPU drivers or native keyboards. Enter is a Playwright key event. The normal touch flow uses Playwright’s touchscreen tap.

The audit selects a real suggestion or presses Enter, checks the exact selected heading and map highlight, reads the displayed distance and unavailable message, and checks the actual rendered blue and orange pixels. The map adapter reads the mounted MapLibre instance through its React ref to locate the frame, camera and layers. It does not alter map data, expose a production API, or generate a route for the application. The distance reference is calculated separately from the fetched bundle. Route visibility uses sampled line coverage and stray-pixel checks, and framing checks route vertices and the selected footprint against the canvas and viewport. The endpoint is checked against the exported approach, which does not certify a physical villa entrance. If React or MapLibre internals change, update the adapter before interpreting a tooling error as a map failure.

Each target records response asset and package hashes. The runner compares the actual document’s entry script against the initial no-cache fingerprint, and records the successful Pages deployment SHA when the public GitHub API provides it. A page that omits a route because its published package lacks the approach is recorded as unavailable only if the UI explains that outcome and the old line and marker are gone.

If a trial was inconclusive, use `--resume --retry-failures` with the original options and output directory. The trial JSON preserves the prior attempt under `priorAttempts` and retry screenshots receive distinct filenames.

For the A1 rapid-selection and delayed-network checks, plus focused probes of B65, B85, B29 and C8, run `node tools/browser-audit/stress.mjs`. The delayed profile delays actual document, script and data requests without substituting responses. Each probe stores its initial and subsequent frames.

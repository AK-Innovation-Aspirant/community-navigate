# Navigation POC

## Run locally

Run these commands from the repository root in a WSL terminal. On a fresh checkout, create the named environment once:

```sh
conda env create --file environment.yml
```

If the environment already exists and needs to be brought up to date, use:

```sh
conda env update --name community-navigate --file environment.yml
```

The environment supplies native Linux Node.js 24 and npm. After creating it, or when the lockfile changes, install the frontend dependencies from the repository root:

```sh
conda activate community-navigate
npm ci --include=dev
```

To launch the app from the repository root:

```sh
conda activate community-navigate
npm run dev
```

If a WSL terminal has not initialized Conda's shell support, first run `source "$(conda info --base)/etc/profile.d/conda.sh"`.

Open [the Sterling community URL](http://localhost:5173/sterling-villa-grande/). The root lists available communities. Search for a villa and press Enter or select a suggestion to see the route and distance from the main gate. Tap Start navigation to share your location and route from your actual position. End navigation returns to the gate preview. The app sends no GPS requests to a mapping provider. Location is used in memory while live navigation is running and cleared when you stop or switch destinations. It is paused while the page is hidden.

To regenerate the geographic package, use the same activated environment:

```sh
python -B tools/prepare_sterling.py /tmp/community-navigate-sterling-full.osm
```

The source extract is documented in [research setup](../research/README.md). The exporter consumes the checked-in [Overture-first results](../research/provider-footprint-comparison/README.md) and [road-constrained estimates](../research/road-constrained-reconstruction/README.md). A current OSM download can differ from the research snapshot. Recheck import assumptions and routes before using a refreshed dataset.

## Architecture and map renderer

React manages search, route preview and live guidance. MapLibre renders the local vectors, collision-aware labels and optional heading view. Its WebGL requirement and download size are higher than Leaflet’s. A north-up-only map could use the simpler Leaflet path. For this POC, optional heading and rendering consistent layers without hosted basemaps justified MapLibre. The map is loaded separately from the planner. Text directions remain available if map initialization fails. [MapLibre GL JS](https://maplibre.org/maplibre-gl-js/docs/), [Leaflet](https://leafletjs.com/reference.html).

The routing engine in `src/routing.ts` uses ngraph directed A* with metric weights, temporary road positions and a zero heuristic. Only allowed and admitted-visitor edges are eligible. The routes assume the visitor has permission to enter. The import excludes unsupported access tags, conditional restrictions and footways from motor routing. It stops if it sees a relevant OSM turn-restriction relation that needs manual treatment. Named instructions are derived from the road crosswalk and heading changes. [ngraph.path](https://github.com/anvaka/ngraph.path).

The positioning module uses foreground [browser watchPosition](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/watchPosition). It checks accuracy, freshness, plausible movement, road proximity and compatible direction. Live guidance starts from the first reliable road match. If nearby roads cannot be distinguished, the app pauses guidance and shows a short status message. Rerouting takes three consecutive consistent off-route observations. Arrival requires two good observations close to the chosen road approach. Simulation feeds the same state machine with deterministic observations. It is available on the Vite development server or by appending `?dev=1` to a community URL.

## Community package

Each version-1 package under `public/communities/<id>/` consists of:

| File | Contents |
| --- | --- |
| `community.json` | Slug, display name, bounds, graph barrier references, access profile, villa register and provenance |
| `map.geojson` | Perimeter, road geometry and classification, road labels, landmarks and entrance/exit barrier markers |
| `network.json` | WGS84 route nodes and directed segment permissions, lengths and names |
| `footprints.geojson`, `plots.geojson` | Separate provisional Overture/OSM footprints and schematic-derived estimated plots |
| `approaches.geojson`, `verified-arrivals.geojson` | Separate candidate and field-verified arrival points with graph edge and fractional position |
| `SOURCES.md` | Data attribution and evidence boundaries |

An optional `signage` array supports a stable ID, coordinates, road or junction reference, displayed destination labels or ranges, direction, photograph reference and verification status. Sterling’s array is empty. No signs were invented. Candidate points were checked against the current geometry for eligible road segment, road side, offset and reachability. Sterling has 246 searchable IDs, 184 provisional footprint associations, 60 plot fallbacks and 232 admitted-visitor approach previews. A19 and C122 remain unplaced. B63/B83 are searchable, but the layout conflict prevents routing. There are zero field-verified villa entrances.

Add a community by writing another version-1 package at `public/communities/<slug>/`. Its manifest ID must equal the directory name. Development URLs use `/<slug>/` and GitHub Pages uses `/community-navigate/<slug>/`. Vite generates a static entry page for each package. The homepage lists the community names found in the package manifests at build time.

## Sterling route eligibility audit

All 232 villas with a published provisional approach produce a route from the main gate using the admitted-visitor road profile. The remaining 14 are searchable and have no published approach.

| Reason | Villas |
| --- | --- |
| No inherited candidate point for the current export | A2, A3, A7, B9, B67, C21, C123, C124, D1 |
| Inherited approach fails the current export checks | A4 |
| Villa position unresolved | A19, C122 |
| Conflicting source labels | B63, B83 |

D1 has a provisional Overture footprint assigned to Lane 18. The original reconstruction placed its candidate chainage at −1.58 m relative to the start of the mapped lane, outside the interval that produces an approach point. The preferred footprint spans the lane start when projected along the road, so it cannot establish a visitor entrance by itself. The admitted, bidirectional Lane 18 edge `759785472:6` already carries routes to A21, A22 and C86. D1 needs confirmation of the roadside approach before it can be routed.

## Validation and deployment

```sh
npm test
npx playwright install chromium webkit
npm run test:mobile
npm run build
npm run preview
```

Unit and integration tests cover dataset integrity, all Sterling route endpoints, admitted access, one-way routing, villa search, simulated arrivals, jumps, ambiguous locations and deviation-triggered reroutes. The browser suite uses two phone-sized Chromium viewports and Playwright WebKit with an iPhone 13 profile and exercises direct URLs, rendering, Enter and touch-based search including focus loss before a tap, gate preview without GPS, denial, poor accuracy, an off-gate start, rerouting, ending navigation and developer simulation. It does not validate handset sensors or physical road conditions.

Production preview uses `http://localhost:4173/community-navigate/`, with community pages at `/community-navigate/<slug>/`. The production preview has SPA fallback disabled to exercise the generated directory index pages. See [the deployment guide](github-pages.md) for publication steps, the data review and the exact QR command.

## Limits

Gate operating roles and every villa arrival need site verification. The POC models one admitted-visitor motor vehicle profile. Access and closure data is static, and turn instructions omit spoken cues, lane guidance and sign references. GPS guidance is foreground only, may pause in ambiguous areas and is not a substitute for posted instructions. Static hosting serves the whole community bundle to anyone with its URL, so confirm publication rights before exposing the site externally.

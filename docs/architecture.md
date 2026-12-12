# Community Navigate architecture

Community Navigate takes a villa ID and returns a route to a point on a mapped road. A villa’s display footprint, its road approach and its physical entrance are separate records. Sterling currently has 246 searchable villas and 232 provisional approaches. Its verified-arrival layer is empty.

## From source data to the browser

```mermaid
flowchart TD
    A[OSM roads, node IDs and access tags] --> D[Offline Python exporter]
    B[Sterling layout, villa IDs and lane assignments] --> C[Research reconstruction and matching]
    E[Overture and OSM building footprints] --> C
    C --> D
    D --> F[Static community JSON and GeoJSON]
    F --> G[React trip planner]
    G --> H[Directed route calculation]
    I[Phone GPS or simulator] --> J[Road matching and navigation state]
    H --> J
    G --> K[MapLibre and written directions]
    J --> K
```

Python runs during data preparation. The deployed app only needs static hosting. The browser downloads the local community files and handles search, route calculation and GPS processing. GPS updates stay in memory. MapLibre draws the layers and responds to taps, zoom, fit and heading controls. The router and positioning code work without MapLibre.

| Component | Responsibility |
| --- | --- |
| [prepare_sterling.py](../tools/prepare_sterling.py) | Converts the OSM extract and research outputs into a usable community package |
| [community.ts](../src/community.ts) | Defines the data types, fetches the package by community slug and searches villa IDs |
| [routing.ts](../src/routing.ts) | Converts coordinates to local metre offsets, builds directed paths and generates written instructions |
| [positioning.ts](../src/positioning.ts) | Checks fixes, matches roads and updates progress, rerouting and arrival |
| [navigation-session.ts](../src/navigation-session.ts) | Acquires the first reliable road match and starts live routing from it |
| [main.tsx](../src/main.tsx) | Connects search, selection, route preview, GPS permissions, simulation and navigation UI |
| [MapView.tsx](../src/MapView.tsx) | Renders local geometry, category colours, labels, route and the raw GPS dot and accuracy circle |

## 1. Build a graph and the approach records

The [Sterling package](../public/communities/sterling-villa-grande/) separates these inputs:

- `community.json` contains the villa directory, road labels, bounds, pilot profile, entrance node and exit node. A villa can be searchable without an approach.
- `network.json` contains nodes keyed by OSM ID and edges built from consecutive points on each source way. Each edge has a length in metres, a road name, permission and separate forward and reverse flags. Two roads connect when they share a graph node.
- `footprints.geojson` contains the displayed provisional building associations. `plots.geojson` contains estimated fallbacks. These control how a villa is drawn.
- `approaches.geojson` contains provisional road points. `verified-arrivals.geojson` is the corresponding field-verified layer. `map.geojson` contains contextual geometry, road labels, facilities and the barrier markers.

The Python exporter checks that a motor road segment stays within the mapped community perimeter, interprets access and one-way tags, and excludes segments with applicable obstacle conflicts. Unknown and denied permissions are ineligible in the runtime. An admitted visitor may use eligible private roads. Both the preview and live routing assume visitor admission. Sterling has one physical entrance represented by two mapped barrier nodes. The inbound node is the preview origin.

An inherited approach is checked against a reachable edge on its mapped road branch. The point must be within 1.5 m of that edge. The displayed villa geometry must lie on the expected side, and its representative point must be within 32 m of the inherited approach. The exporter projects the approach onto the edge and saves the edge ID and its fractional position. These checks establish consistency with the mapped data. The distance to a displayed building is geometric evidence, so the route ends on the road even when the building is offset from it.

For the preceding work on footprint choice and estimated plots, see the [provider comparison](../research/provider-footprint-comparison/README.md) and [road-constrained reconstruction](../research/road-constrained-reconstruction/README.md).

## 2. Primitive flow from villa search to route

1. A QR code or direct URL opens `/sterling-villa-grande/` locally or `/community-navigate/sterling-villa-grande/` on GitHub Pages. The loader uses that slug to select the static package.
2. Search normalizes input such as `villa b-73` to `B73`, then ranks exact matches before prefix matches. Tapping a villa on the map selects the same directory record.
3. The app looks for a matching arrival record. A verified record overrides the corresponding provisional record if present. If a usable approach is unavailable, the UI still shows the villa and its status.
4. The planner supplies the inbound gate node and the destination’s `edge + fraction` to the router. The router inserts the destination as a temporary node on its edge. A GPS reroute also inserts a temporary start node at the matched position.
5. The router connects the resulting subsegments in their allowed directions. It calls ngraph’s directed A* with segment length as the weight and a zero heuristic, which gives Dijkstra-style distance ordering. The result is the shortest available path by mapped distance. It does not model travel time, queues or real-time closures.
6. React sends the path coordinates to MapLibre and renders the route instructions and length. Turning the map changes the view while leaving the route calculation intact.

### The core geometry

Coordinates are stored as `[longitude, latitude]` in degrees. For points A and B a short distance apart, the app estimates local metre offsets using their mean latitude:

```text
east  = (longitude_B - longitude_A) × 111320 × cos(mean_latitude_in_radians)
north = (latitude_B  - latitude_A)  × 110630
distance = sqrt(east² + north²)
bearing  = atan2(east, north) converted to degrees and wrapped to [0, 360)
```

This approximation serves the scale of a single community. In a local metre diagram, project a GPS point P onto segment A–B by taking a dot product:

```text
v = B - A
w = P - A
t = clamp(dot(w, v) / dot(v, v), 0, 1)
projected point = A + t × v
distance to road = distance(P, projected point)
```

For a 40 m eastbound segment from `(0, 0)` to `(40, 0)`, a fix at `(18, 6)` projects to `t = 720 / 1600 = 0.45`. The road position is `(18, 0)`, 6 m from the fix. If the destination is at fraction 0.75 of that edge, the direct permitted subsegment is `40 × (0.75 − 0.45) = 12 m`. With an east-only edge, a route in the reverse direction must use another permitted connection.

### A real route from the current dataset

For **B73**, the approach is on Main drive at fraction **0.3670067** of edge `719349578:5`. The route uses three full segments and part of the fourth:

```text
71.489 + 23.380 + 20.820 + (33.400 × 0.3670067)
= 127.947 m, displayed as 128 m
```

The approach is approximately 22.1 m from the chosen footprint’s representative point in the export check. The route does not add that offset as a connector. It says to follow Main drive and reach the mapped approach.

### How turns become instructions

At each join, calculate the signed shortest rotation from the previous bearing to the next in the range `[-180°, 180°)`. Bearings increase clockwise, so positive means right and negative means left. A change from 90° eastbound to 0° northbound is a −90° left turn.

The instruction builder skips changes below 55° when the road name stays the same. At other joins it uses “continue” for changes below 30°, left or right for ordinary turns, and asks the visitor to check signs before turning around for changes above 150°. Each instruction is stored with its cumulative distance from the start.

## 3. Primitive flow for live GPS

After the visitor starts live navigation, the browser’s `watchPosition` supplies longitude, latitude, timestamp, accuracy and optional heading and speed. The simulator supplies objects of the same shape. The first reliable road match sets the starting point for live routing. The interface shows the location marker and its accuracy ring when a usable position is available. The internal matched road position drives guidance.

| Stage | What the code does |
| --- | --- |
| Freshness | Ignores repeat or older timestamps. A fix more than 12 seconds old or more than 1 second in the future pauses guidance. |
| Jump guard | With two fixes less than 6 seconds apart, pauses if displacement exceeds `18 × elapsedSeconds + previousAccuracy + currentAccuracy` metres. For 1 second and two 4 m accuracy estimates, the threshold is 26 m. |
| Course | Uses reported heading above 1.3 m/s when available. Otherwise estimates it from recent motion if displacement exceeds both 6 m and 70% of the summed accuracy estimates, within 8 seconds. |
| Road candidates | Rejects unusable accuracy or accuracy above 22 m. Projects the fix onto accessible roads within `max(5 m, accuracy)`. When course exists, a permitted direction of travel must be within 63°. |
| Ambiguity | Compares the two strongest signals, distance to the road and separation of the projected points. A competing projection more than 4 m from the best projection blocks the match when its distance is within `max(3 m, 0.65 × accuracy)` of the best. |
| Progress | Finds the corresponding route leg on the matched edge. The projected position must be within 6 m of the route leg and, when known, the course within 80° of its travel direction. The route station is `leg.start + fraction × leg.length`. |
| Off route | After three consecutive off-route matches on the same or connected segments, tries a new route from the matched road position to the same destination. |

For example, two parallel roads 8 m apart and a fix exactly between them give two projections 4 m away from the fix. With reported accuracy of 9 m and no heading to distinguish their direction, the projection points are 8 m apart and the difference between their distances is 0 m. Since `0 < 0.65 × 9 = 5.85 m`, guidance pauses. The app does not pick a lane based on whichever geometry happens to appear first.

For progress, a leg starting 80 m into a route and 40 m long gives a station of `80 + 0.75 × 40 = 110 m` at fraction 0.75. On a 150 m route that leaves 40 m. Progress normally moves forward; an observation more than 15 m behind accepted progress pauses guidance. An uncertain fix resets the consecutive reroute and arrival counters.

### Arrival and simulation

Arrival requires two consecutive qualifying fixes. Each must report accuracy at most 10 m, be within 12 m of the target, and leave at most 8 m of route. The matched road must be the approach edge or meet the target at its mapped junction, with a nearby projection. For example, a fix reporting ±6 m that is 7 m from the target, with 5 m of route remaining on the correct road, counts once. The next qualifying fix marks arrival and ends GPS watching. The interface reports that the visitor is near the destination. Provisional approaches carry a reminder to confirm the villa on arrival.

The standard simulator advances 8 route metres each second. It finds the relevant route leg, interpolates a coordinate on it, and supplies a timestamp, nominal 3 m accuracy and a heading along the leg. The navigation state machine treats those observations like ordinary fixes. Automated tests also inject noise, ambiguous parallel lanes, stale fixes and off-route points.

## 4. Where calibration and extension belong

The numeric rules above are current POC thresholds. Their performance on actual phones and Sterling’s closely spaced lanes still needs field validation. The shortest-path cost is distance; there is no live traffic, closure feed or learned GPS filter. The certainty checks can pause guidance at junctions or under poor reception. See the [field-testing checklist](field-testing.md) for what to measure.

To add another community, supply a new version-1 package and use a new community slug. Prepare graph, permission and approach data for that community. Preserve the same coordinate order, edge IDs and approach-fraction convention. Use the [setup guide](navigation-poc.md) for the file contract and [navigation tests](../tests/navigation.test.ts) for working examples.

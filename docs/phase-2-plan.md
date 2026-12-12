# Phase 2 implementation plan

Build a static React, Vite and TypeScript app backed by versioned community JSON and GeoJSON. The community URL selects a package by slug. A Python exporter under `tools/` consumes the existing Overture-first research exports and OSM snapshot, leaving those inputs untouched. Put generated public data under `public/communities/`, route and positioning logic under `src/`, and automated checks under `tests/`.

Use MapLibre with local vector features, no tiles or remote glyphs, and a north-up default with optional GPS-course orientation. Leaflet would be simpler for a north-up-only view. MapLibre earns the WebGL dependency by supporting heading and collision-aware labels. Keep a text route available if the graphics context fails. Use ngraph's directed A* with metric weights, temporary projected endpoints and a zero heuristic as a shortest-path library rather than introducing a routing server.

1. Export and validate roads, barrier roles, labels, villa imagery-derived geometry and provisional approaches. Exclude destinations with unresolved geometry or access evidence. Keep field-verified points and optional signage separate.
2. Verify road direction, connectivity, permitted access and instruction generation in core tests.
3. Integrate villa search, preview and the map. Then integrate browser location, explicit uncertainty, progress, rerouting and deterministic replay.
4. Exercise the mobile interface and produce setup, static hosting, QR generation and field-validation instructions.

Use a private-site admitted-visitor motor vehicle profile for this pilot. Footway access and unknown permissions are excluded. Gates, road surface and operating restrictions still need site confirmation. Approach points are provisional and require an explicit pilot acknowledgement for live use. No public deployment is part of this phase.

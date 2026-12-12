# Community Navigate technical feasibility

**Sterling Villa Grande, Bengaluru · 11 December 2026 · Architecture proposal for review**

## 1. Executive summary

A browser-based pilot is feasible for a field-verified subset of Sterling. OpenStreetMap (OSM) supplies a strong starting road network and a named residential perimeter. The Sterling image supplies a villa-to-road directory that OSM does not currently provide in the retrieved extract. The most consequential work is verifying the visitor entrance, permitted turns, and which side of which road each villa can be reached from. Location uncertainty near parallel lanes is a separate release risk.

The image index assigns all **246 villas to 17 road labels**. Within the mapped perimeter, OSM contains **31 residential ways, three footways, 202 closed building outlines, two private lift-barrier nodes at **one physical entrance**, and zero explicit house-number or entrance tags** on the counted nodes and ways. The road-constrained follow-up places **241 of 246 villas**, comprising **158 provisional OSM footprint matches** and **83 estimated plot-only placements**. Five identifiers remain spatially unplaced. No villa identity or entrance is field verified. The directed topology trial found a **658.7 m route** from the likely inbound barrier to the probable lane 11 tip. That demonstrates routing on the extract. Visitor access and villa-level arrival still require field evidence.

Start with a static HTTPS site, a versioned local map package, Leaflet, and browser-side routing and positioning. Use an independently controlled graph seeded from OSM. An optional, replaceable basemap can add context. MapLibre becomes preferable if testing shows a need for vector tiles, bearing-aware rotation or more advanced styling. Delivery of a useful first pilot depends more on the quality of the graph and destination entrances than on the renderer.

## 2. Sterling layout

The [original image](../data/sterling.png) is an 806 × 1280 PNG. Its footer says it was drawn from the BDA-approved layout plan and that shapes and widths are simplified. It shows a main gate, main drive, inner and outer radial roads, lanes, sports and social areas, a clubhouse, a lake, a north arrow and a separately labelled private parcel. The road index has A1–A33, B1–B88, C1–C124 and D1. [The transcription audit](../research/layout_index.py) confirmed each identifier appears once in the index. It checks range coverage and duplication. Fine print and plot labels in the graphic still merit a second human read where needed.

The image supports likely lane relationships, grouping of villas and a manual crosswalk to geographic roads. The lake centre, paired gate area, lane tips, and clubhouse corners are candidate control points, subject to identification in a second source. The access direction or turn rules, villa doors and driveway positions, elevation, actual passability, and surveyed perimeter require independent evidence. Treat decorative parcel geometry, angle, spacing and road width as schematic. The gate arrow depicts entry on the image and requires field confirmation before encoding access.

## 3. Verified geographic coverage

The supplied Google short link resolves to a **villa listing** near 13.01351 N, 77.75735 E. It locates the intended development and serves as orientation only. The first search around a secondary listing's Phase 3 coordinate returned a named OSM way whose full geometry showed that the query missed part of Sterling. The corrected extract covers the entire **mapped residential perimeter**, which encloses roughly **16.63 hectares** and has a centroid near **13.01264 N, 77.75761 E**. It is a working perimeter for this audit. The approved boundary, phase coverage and visitor circulation area remain to be confirmed. The developer describes a larger 39-acre development and confirms the lake and clubhouse. [Supplied map link](https://maps.app.goo.gl/aiVYQ8NbrQwaMJ2H7), [OSM perimeter and history](https://www.openstreetmap.org/way/121107487/history), [developer project page](https://sterlingdevelopers.com/villa-grande-bangalore/).

| Measure | Result and interpretation |
| --- | --- |
| OSM snapshot | Retrieved 2026-12-11, 4,726 nodes, 459 ways and 13 relations across the full query box. The perimeter way's latest recorded edit was 2026-09-08. |
| Internal roads and paths | 31 residential and 3 footway OSM ways intersect the perimeter with positive length, totalling about 4.11 km inside. Splits in OSM ways make this count different from named lanes. |
| Visitor approach | All counted residential ways are tagged private and three have explicit one-way tags. Two lift-barrier nodes belong to the graph and model one physical entrance, confirmed firsthand by the project owner. Three other gate nodes in the 55 m buffer are outside the perimeter and have no established connection to the Sterling entrance. The sample includes the internal drive and the map shows nearby roads. Connection from the public approach and actual operating direction remain unverified. |
| Buildings and landmarks | 202 tagged closed building ways selected by representative point, a mapped lake, and the road loops and lane bank around it. The 202 outlines and 246 villa identifiers have different units. A percentage of villas with mapped buildings requires matching individual footprints and checking for shared or non-villa structures. |
| Destination metadata | Zero explicit `addr:housenumber` and `entrance` tags among audited inside nodes and ways. The count excludes relations and does not characterize informal labels in unrelated tags. The audit verified zero explicit routable villa entrances. |
| Surrounding freshness | Inside road/footway last-edit counts by year were 11 in 2024, 20 in 2025 and 3 in 2026. On 27 ways in the outside comparison set within the 55 m search area, 2 were last edited in 2020, 9 in 2023, 5 in 2024, 9 in 2025 and 2 in 2026. Some surrounding geometry has older edits. Edit date alone cannot establish whether the roads are outdated, and the sample covers the immediate perimeter only. |
| Managed-provider coverage | Google link resolution verified the site reference. The current internal basemap, routing, imagery capture dates and Street View coverage were not independently audited. Mapbox and other managed services were not queried for this site. Coverage and quality comparisons with OSM remain open. |

The [coverage map and route](../research/sterling-osm.svg) show where the schematic has a recognizable counterpart and where destination evidence is absent. The [audit output](../research/osm-results.txt) documents gates and timestamps. The graph has **143 nodes and 289 directed arcs in one weakly connected component**. The two barriers at the single entrance reach **143 and 2 nodes** respectively in the direction-aware, perimeter-limited experiment. They are **11.0 m** apart on opposite one-way carriageways. OSM node 6753244888 lies on inbound way 719349578 and node 11171843916 on outbound way 719349576. This supports the entry/exit interpretation. Actual operation and visitor rules require a site check. Boundary clipping can cut real connections. The experiment uses shared OSM node IDs, respects the observed one-way tags and omits footways for the vehicle topology test. It does not resolve turn relations, private access or physical gate operation. [Snapshot query, code and reproduction](../research/README.md).

## 4. Source availability and reconciliation

| Source | Use and limits |
| --- | --- |
| OSM | Seed road geometry and node topology, perimeter, footprint and landmark layers. Keep IDs and revision dates. Site verification determines permission, actual condition and entrances. |
| Sterling schematic | Seed the villa register and expected lanes. Compare visually with existing geography. Assign coordinates from observed entrances or another approved geographic source. |
| Administrator and residents | Confirm gates, restrictions, villa entrance pins and correct road sides. A pin can locate a doorway. It requires a reviewed connector to support routing. |
| Permissioned survey or traces | Walk or ride uncertain links, capture a timestamped location and accuracy plus the observed lane and movement direction. Use several observations where confidence is low. Trace density is evidence of passage and gives limited evidence about legal access or connections. |
| Other open data | If needed, test Overture for missing footprints or alternative geometry. Check feature versions, underlying sources and per-theme licensing before conflating. A detected building does not identify its entrance. [Overture attribution and licensing](https://docs.overturemaps.org/attribution/). |

Maintain raw source layers and a reviewed release. Match geometry with local metric distances and direction, then compare connectivity and road names. A review queue should flag conflicting access, near-miss junctions, grade-separated crossings and entrances near several roads. Never connect roads solely because lines cross. Keep observation date, match rationale and reviewer decision per changed feature. Publish only accepted edges and entrances and retain previous releases for rollback. Confidence belongs to specific assertions, for example high confidence in a villa identifier and unknown confidence in its actual entrance.

## 5. Mapping platforms and data providers

| Option | Capability and Sterling evidence | Cost and constraints |
| --- | --- | --- |
| OSM data | Verified internal geometry and gaps above. Edits and history can be inspected. An extract can seed independent routing. OSMF tiles and Nominatim are separate services. The internal villa lookup needs neither. | ODbL attribution and applicable share-alike. Host or buy basemap capacity if warranted. Community tile services have usage policies and best-effort availability. [OSM copyright](https://www.openstreetmap.org/copyright), [tile policy](https://operations.osmfoundation.org/policies/tiles/). |
| Google Maps Platform | Managed maps, place search, directions and imagery. Supports displaying custom overlays. A customer overlay does not add private roads to the managed Routes API network. Sterling's consumer listing locates the development. Internal coverage, freshness and directions require a permitted comparison with field observations. | Proprietary terms, billing and service quotas. Check the specific SKU and deployment region before mixing layers or storing content. [Routes policies](https://developers.google.com/maps/documentation/routes/policies), [India pricing](https://developers.google.com/maps/billing-and-pricing/pricing-india). |
| Mapbox | Managed maps, style customization and directions for several profiles. Custom tilesets can visualize the site. The documented Directions API routes over managed data and profiles. Sterling coverage is untested. | Map loads and requests can incur charges. Plan for token management, service terms and metering. Native navigation SDK functionality should be evaluated separately from browser support. [Directions API](https://docs.mapbox.com/api/navigation/directions/), [pricing](https://www.mapbox.com/pricing/). |
| Leaflet | Open-source mobile-capable renderer for local vectors and raster tiles. Simple north-up route, destination, GPS uncertainty and schematic fallback. No supplied data or navigation engine. | No library fee. Tile spend is optional. Small local vector layers suit this POC. Verify on target phones. [Leaflet reference](https://leafletjs.com/reference.html). |
| MapLibre GL JS | Open-source WebGL renderer for custom GeoJSON, raster and vector basemaps with advanced styling and bearing. Coverage depends on loaded sources. No supplied routing backend. | No library fee. Style, glyph and tile hosting still matter. Compare performance and WebGL behaviour on inexpensive and older phones before choosing it for the pilot. [MapLibre guide](https://maplibre.org/maplibre-gl-js/docs/), [source specification](https://maplibre.org/maplibre-style-spec/sources/). |
| OpenLayers | Open-source renderer with broad raster and vector formats and projection support. A candidate if importing and viewing multiple GIS formats becomes a browser requirement. | No library fee. More GIS capability than needed for viewing one normalized community bundle. [OpenLayers documentation](https://openlayers.org/). |

Separate **acquisition** (OSM plus owned observations), **rendering** (Leaflet or MapLibre with optional lawful tiles), **geocoding** (local villa aliases), **live positioning** (browser geolocation), **network representation** (directed reviewed edges), and **routing and guidance** (local path search and application logic). This hybrid makes basemap availability independent of internal navigability. Coverage, accuracy and freshness attach to particular data sources and features. A provider comparison should use the same gate-to-lane trips and verified references. A tile-free map is the lowest-dependency POC and can be tested against a raster basemap for user orientation.

## 6. GIS workflow and alignment

| Tool | Use | Stage |
| --- | --- | --- |
| [QGIS](https://docs.qgis.org/3.44/en/docs/user_manual/working_with_raster/georeferencer.html) | Inspect vector and raster layers, collect control points, edit topology in GeoPackage and review residuals. | Use for initial manual review. |
| [OSMnx](https://osmnx.readthedocs.io/en/stable/getting-started.html) | Automated OSM acquisition, directed road graph construction, simplification and analysis. Configure filters and retain all components during coverage audits so gaps and private roads are visible. | Adopt for repeat imports if it reduces work. Direct OSM XML sufficed for this audit. |
| [Shapely](https://shapely.readthedocs.io/en/stable/) and [PyProj](https://pyproj4.github.io/pyproj/stable/) | Point/line snapping, intersections and spatial indexes. Transform to a metric CRS for distances and tolerances, for example WGS 84 / UTM zone 43N at Sterling. | Use offline for validation. Experiments approximated local metres across this small area. |
| [GeoPandas](https://geopandas.org/en/stable/) | Batch spatial joins, density or coverage analysis, reproducible I/O. | Add when several communities or many datasets justify tabular spatial pipelines. |
| [GDAL/OGR](https://gdal.org/en/stable/) | Reprojection, raster warping and format conversion. | Use through QGIS or command-line batch tooling if needed. The runtime reads exported files. |

### Full-community reconstruction

The [research exhibits](../research/reconstruction/README.md) include the original layout, OSM-only map, entire schematic panel overlaid on OSM, a colour-coded geographic reconstruction, and a confidence map. The [offline reviewer](../research/reconstruction/review.html) has independent layers and searches all villas. [The 246-row register](../research/reconstruction/villas.csv) records category, pixel position, printed label, road and match status. It stores geographic points only for the 112 inferred footprint associations. Those points identify footprints for review. They are unsuitable as navigation entrances.

**Source extraction.** Segmenting the four plot fill colours recovered 33 A, 88 B, 124 C and 1 D connected components. A visual transcription links component centres to identifiers and combines with the image's road index. Two plots south of the lake appear to read B83. The intended inventory expects both B63 and B83, and order suggests the lower plot is B63. Retain the printed label and inferred catalogue ID separately and flag both for review. The original image remains the source for all schematic facilities and areas.

**Full-site control tests.** The earlier northern-only affine test achieved 1.8 m holdout RMS along one row. The new test includes 25 proposed correspondences across the site, spanning lane tips, junctions, lake, clubhouse and the paired barriers at the main entrance. Each control was omitted in turn and compared to its OSM counterpart. Errors are metres against visually associated OSM controls, with no independently surveyed reference.

| Region | Controls | Global affine RMS | Locally weighted affine RMS | Piecewise affine RMS |
| --- | ---: | ---: | ---: | ---: |
| North | 10 | 4.3 | 4.0 | 4.1 |
| Centre | 4 | 4.5 | 5.2 | 4.9 |
| East | 4 | 5.7 | 5.0 | 4.5 |
| South | 7 | 8.6 | 7.7 | 6.5 |
| Overall | 25 | 6.0 | 5.6 | 5.1 |

A global affine makes a simple, inspectable overlay and carries coherent distortion through the whole map. Locally weighted affine adapts gradually and supplies the candidate search positions. Piecewise affine gives lower point-wise RMS in the southern test, with discontinuity risk at the outer hull where it falls back to the global affine. Seven leave-one-out trials use that fallback. The largest holdout errors for the three models were 13.7, 12.9 and 12.1 m. Compare all three before accepting even a provisional footprint match. Withholding an entire region separately shows extrapolation sensitivity. Further controls should prioritize the southern perimeter and lane 08 and include independent field measurements. [Model diagnostics](../research/reconstruction/summary.txt), [per-control errors](../research/reconstruction/errors.csv).

**Topology and landmarks.** There are OSM candidate corridors for all **17 printed road labels**. North lanes 11–18 correspond in sequence. Three labels have specific topology discrepancies for review. Lane 02 is printed on each side of the eastern villa block. The mapped eastern leg ends and the western leg continues toward lane 03. Lane 05 has a roughly 30 m mapped side spur that needs confirmation. The west segment of lane 08 ends about 26 m from the nearest outer-radial geometry at its northern end. Proximity provides insufficient evidence to add a connection. Preserve OSM road shapes and node connections for the experiment without editing or inferring missing links. The map keeps the lake outline from OSM, an inferred clubhouse footprint at the schematic's position, and one physical entrance with two barrier nodes. The schematic overlay preserves the sports area, SVG Social, the proposed kids' area and the adjacent private parcel as source-only information. [Road crosswalk](../research/reconstruction/road-crosswalk.csv), [entrance model](../research/reconstruction/entrance.json).

**Villa association.** Candidates use distance to the transformed plot, OSM footprint geometry, road side, and projected frontage. A one-to-one assignment rejects duplicate use of a footprint. Retain matches only where the three alignments stay near the same footprint and there is a clear margin against other candidates. The 94 same-side ordering comparisons among retained associations on lanes 11–18 had zero inversions. This is a consistency check on a selected subset against a shared model. Adjacent villas can still share or swap candidate footprints, and an OSM building can be an annex. Counts were:

| Category | Verified | Inferred footprint | Unmatched | Unresolved |
| --- | ---: | ---: | ---: | ---: |
| A | 0 | 22 | 1 | 10 |
| B | 0 | 42 | 26 | 20 |
| C | 0 | 47 | 20 | 57 |
| D | 0 | 1 | 0 | 0 |
| Total | **0** | **112** | **47** | **87** |

Unmatched means no usable association survived assignment. Four unmatched villas competed for an existing footprint. Unresolved means a source label conflict or an ambiguous or alignment-sensitive footprint association. Of the 47 unmatched villas, **42** have no admissible candidate and are at least 14 m from any audited footprint in all three projections, with no more than 10 m inter-model spread by the chosen diagnostic. Most are on southern lanes 05–08. This is an apparent coverage gap to verify. The other unplaced villas may have nearby geometry whose identity cannot yet be determined. There are 89 unused OSM building rings after excluding the clubhouse and inferred matches.

**Missing features and repeatability.** Keep unplaced villas in the searchable register with their source pixel and lane, with geographic coordinates empty. Show approximate projections only in an explicitly marked review layer. A future reviewed estimate can use a per-villa frontage interval derived from observed neighbouring anchors, known side and connected road, with an uncertainty envelope and provenance. Keep any estimate outside navigation unless its actual entrance is verified. Collect the minimum field evidence by working down ordered streets, checking the B63/B83 conflict and coverage-gap cluster, then confirming ambiguous footprint associations where a pilot destination needs them. Reuse palette extraction when layouts have legible fills, switch to assisted review for other formats, and save a standard control, road crosswalk and villa register per community. Have a reviewer approve ambiguous controls, associations and release eligibility rather than adjusting thresholds to fill missing rows.

### Road-constrained follow-up

The first reconstruction required a matching OSM building for every geographic label. The follow-up uses road geometry as the spatial anchor and adds plots even where there is no footprint. The renderer preserves original type colours, OSM road geometry, one physical entrance, the lake and clubhouse, and labels schematic-only facilities as approximate. The [road-constrained exhibits and data](../research/road-constrained-reconstruction/README.md) preserve the previous experiment as a baseline.

**How well does it work?** On 48 previously inferred northern OSM building identities across lanes 11–18, the new plot construction withholds villa geometry until after prediction. It uses only the schematic and road centreline junctions, endpoints and previously identified independent landmarks. Reported errors are to building centroids, so roof placement inside a plot and errors in the provisional identity both affect the result.

| Method | Median | RMS | p90 | Maximum |
| --- | ---: | ---: | ---: | ---: |
| Global affine | 5.91 m | 5.89 m | 7.61 m | 8.00 m |
| Locally weighted affine | 6.23 m | 6.15 m | 6.99 m | 7.59 m |
| Piecewise affine | 6.52 m | 6.32 m | 7.67 m | 8.90 m |
| Road-relative | 5.51 m | 5.83 m | 7.31 m | 13.15 m |

All 48 road-relative predictions agree with the reference road side and none reverses same-side order. The estimated plots intersect 47 reference footprints and contain 38 of their centroids. The median estimated plot covers 52% of its associated building's area. The OSM matches chosen for validation are provisional and biased toward recognisable cases. These numbers provide comparative evidence for method choice. They are neither independently surveyed accuracies nor southern error bounds. The small centroid improvement and larger maximum error argue for keeping the global affine available. Road-relative warping earns its place by preserving placement along the correct road and side, and by enabling sequential constraints and geometric QA. [Blind validation map](../research/road-constrained-reconstruction/withheld-validation.svg), [row-level results](../research/road-constrained-reconstruction/withheld-validation.csv).

**What was placed?** All 246 identifiers have a source road association and all 17 labels have a candidate OSM corridor. The geographic result contains 241 approximate plot polygons, of which 158 also have a provisional OSM footprint association. The five unplaced IDs are A2, A3, A19, B9 and C122. A2, A3, A19 and B9 fail neighbour overlap checks. C122 conflicts with mapped road or perimeter geometry near the lane 08 gap. B63 and B83 are separate plotted schematic cells with unresolved identity. In lanes 05–08, 43 of 44 villas now have estimated plots. The polygon QA found zero plot overlaps or road-buffer and landmark exclusion violations above 0.05 m². The buffers indicate visual separations and do not establish public road width or parcel boundaries. [Southern close-up](../research/road-constrained-reconstruction/southern-close-up.svg), [villa register](../research/road-constrained-reconstruction/villas.csv).

**Are the new footprint links more accurate?** The ordered matcher produced 158 provisional links, up from 112. It retained 95 identical links, proposed different footprints for A18 and B8, and proposed 61 links for villas without previous matches. Fifteen previous links did not pass. Road side and an ordered assignment with gaps reduce obvious misplacements, with geographic proximity and overlap also required. The count grew, but without field identities this is an increase in candidates, not a measured improvement in precision. Retain and review the previous links as competing hypotheses where they disagree. [Comparison](../research/road-constrained-reconstruction/comparison.html).

**Can incomplete maps support useful approach guidance?** The experiment emits 233 candidate points on the associated road centrelines, independent of building geometry. They exclude unsupported stations, missing plots and conflicted source identifiers. Zero field-verified entrances are available. Plot estimates and points are separate exports. They support internal review of the likely road and chainage. Navigation must wait for release approval of the access, direction, actual roadside arrival and safe entrance for each enabled destination. [Approach point data](../research/road-constrained-reconstruction/candidate-approaches.geojson).

**Open footprint supplements.** These datasets establish that the missing OSM footprints are partly a coverage issue. The subset comparison filters to the same mapped perimeter and treats a detection as additional when less than 20% of its area overlaps OSM. A detection intersecting a southern estimate by at least 20% of its own area counts toward overlap evidence. These tests are geometric and do not establish the villa labels. Overture's Sterling extract has 390 detections inside, 188 with low overlap against OSM, and 58 of those overlap 39 distinct southern estimates. Its OSM and Google Open Buildings records make it a convenient combined source, with no independent confirmation from duplicates. The direct Google V3 tile has 666 detections inside, 250 with low overlap against OSM, and 70 of those overlap 40 southern estimates. The Microsoft release tile yielded zero detections within Sterling after scanning over one million features. Its nearest candidate vertex was about 1.7 km from the centre of the site bounds, consistent with a gap in coverage in this release. Annexes, roof fragments and changes since inference contribute to differences where detections are present. [Provider coverage and provenance](../research/road-constrained-reconstruction/README.md).

**Next verification.** Walk the southern lanes and lane 08 gap first, record which actual frontages correspond to the projected rows, and resolve the duplicate B83 label. Cross-check the five unplaced IDs, the changed A18/B8 footprint links and likely facility locations. Prioritize A4, A8 and C123, whose plot estimates differ by more than 12 m from the affine projection. Review the physical barrier roles, bearings, road-side arrivals and connector permissions before using points for routes. For other communities, keep road/landmark correspondence in a small site configuration. Automate source segmentation, geometry checks, holdout comparisons and gap-tolerant matching. Require human review where source distortions, road continuity, identities or access conflict.

### Building provider comparison

The provider-independent matcher reuses the same schematic, reviewed road correspondences, georeferencing and road-relative plots for three catalogs. With legacy source preference disabled across the board, OSM supplied **155** candidates, Overture **189**, and filtered Google Open Buildings **167**. Southern candidates were **0, 30 and 28** respectively. These are provisional associations and do not measure identity precision. [Controlled comparison and maps](../research/provider-footprint-comparison/README.md).

Use an **Overture-first building layer with an OSM fallback**, while keeping OSM as the source of the roads and access tags. Reject small non-OSM candidates under 28 m² as potential parts, keep conflicting or weakly assigned areas as estimated plots, and retain Google as corroborative geometry rather than treating its raw count as villa coverage. Direct Google sensitivity showed 167 sequence candidates after filtering with nearly the same count as the unscreened run (169), and reduced the number of plots with competing shapes from 157 to 98. Some apparent Google gains can be multiple polygons from one building. The 19 small Overture rejects had a median area of 19.57 m², and 11 had another candidate within 4 m in the same plot. None of the six rejects with an available provisional OSM counterpart intersected that counterpart. This supports retaining fallbacks for these cases without inferring a fragment merge. [Fragment audit](../research/provider-footprint-comparison/fragment-audit.csv).

The recommended result keeps **184 provisional footprint associations** (169 from Overture, 15 from OSM) and **60 estimated plots**. It upgrades **27 of the prior 83 estimated-only villas**, and has **23 provisional footprint associations on southern lanes 05–08**. A2, A3 and B9 have provisional geometric associations through an explicit unplaced-cell review gate. A19 remains ambiguous near A18. C122 has neither a reliable road-relative plot nor an intersecting provider footprint in the audit probe. All existing approach and entrance verification requirements still apply. [Updated map](../research/provider-footprint-comparison/full-reconstruction.svg), [southern close-up](../research/provider-footprint-comparison/southern-close-up.svg), [offline reviewer](../research/provider-footprint-comparison/review.html).

## 7. Routing and navigation options

| Option | Capabilities and operational trade-off | Decision |
| --- | --- | --- |
| [NetworkX](https://networkx.org/documentation/stable/reference/algorithms/shortest_paths.html) | Imports any custom weighted graph. Dijkstra is sufficient for this topology trial. Mode and access filtering, turn legality, geometry and instructions must be supplied. Python is appropriate for offline checks. | Use for data QA and to verify runtime route costs against a reference implementation. |
| Lightweight browser graph | A maintained shortest-path library can route on a small edge list with distance weights and permitted modes. Split the origin and destination into their approved edges or attach through verified connectors. Use edge-aware graph state if a validated prohibited turn needs it. Application owns maneuvers, confidence, map matching and reroute cadence. | POC candidate. Choose and license-check a library during implementation, verify parity against reference fixtures, and benchmark on target phones. |
| [OSRM](https://project-osrm.org/docs/v26.4.0/http/) | Self-hosted routing with route steps and trace matching, built from OSM-format data with profile and preprocessing work. Distinct profiles can require separate builds. Custom data is possible with correct OSM encoding. | Evaluate if larger road networks or engine-quality instructions justify service operation. |
| [Valhalla](https://valhalla.github.io/valhalla/) | OSM-style graph build, dynamic costing, directions, and trace matching. Multi-mode and maneuver capabilities are attractive for more complex deployments. Requires tile building and runtime operations. | A strong later candidate when hand-authored local maneuver logic or matching falls short. |
| [GraphHopper](https://github.com/graphhopper/graphhopper) | Self-hostable Java engine with OSM import, turn costs, instructions and map matching. Custom data requires prepared input or import integration. Hosted products and capabilities have separate commercial terms. | Reconsider when managed deployment or richer routing policy is worth the dependency. |

For the POC use directed, mode-filtered shortest path and show remaining distance and simple junction instructions. Derive turns from approach and departure bearings at decisions, grouping continuous road segments and using verified lane names or landmarks. A gate QR supplies a known preview origin. When GPS is available, choose a plausible edge and reroute from a point along it. Reapply closures and directional rules on every route. A route preview plus written directions provides value while positioning or maneuver logic is being field-tested. Keep preview and live navigation visibly distinct.

## 8. Recommended minimal architecture

| Component | Problem and recommendation | Simpler choice or reason to defer |
| --- | --- | --- |
| Static HTTPS web app | QR links to a community and verified gate. Load search, vector layers, routes and GPS in the foreground. Use stable villa aliases and a local catalog. | A PDF can show lanes but cannot track progress. Defer accounts, installation, service workers and general-purpose geocoding. |
| Versioned map bundle | Review and release geometry, topology, permissions, entrance connectors and index together. Include schema version, revision, geographic bounds and provenance. Pin each session to a consistent version. | A single GeoJSON could draw the map. A small manifest and explicit edge/entrance IDs are needed for reliable routing and rollback. Defer a GIS database. |
| Map display | Leaflet with local vectors first. Add a compliant raster basemap if it measurably helps orientation. | MapLibre is a reasonable choice when rotated navigation and vector styling earn their cost. Defer WebGL dependency and hosted tiles until tested. |
| Client routing and positioning | Calculate locally, preserve raw accuracy and show uncertainty. The private visitor graph needs project control even when OSM seeds the geometry. | A route service or full engine would add ops. Test simple instructions and conservative matching before adding a service. |
| Offline editing and verification | Use QGIS or a GeoPackage and checked export scripts. Validate graph reachability, endpoints and licences before release. | Pilot contributions can arrive through an agreed manual channel. Defer admin dashboards and multi-community contribution services. |
| Data access policy | Public bundles can ship via static hosting. If a future map requires privacy, deliver its bundle through access-controlled storage and authenticated or short-lived authorized sessions. | A public QR and public URLs cannot enforce privacy. Defer the private delivery layer unless the pilot requires it. |

## 9. Repository structure and community model

The investigation stores the image in `data/`, report in `docs/` and reproducible experiments in `research/`. Suggested implementation structure after approval:

```text
src/                               renderer, routing and navigation logic
communities/<community-id>/
  manifest.json                    schema version, revision, bounds, gates, attribution
  roads.geojson                    reviewed linework and directed routing attributes
  destinations.geojson             verified entrances and approved connectors
  context.geojson                  optional boundary, landmarks and footprints
  SOURCES.md                       licenses, observations and release lineage
tools/                             import, validate and export
docs/
research/
data/sterling.png
```

Canonical fields include stable node IDs, directed edge endpoints and ordered geometry, per-mode permission, length, surface or closure when needed, and explicit decision/turn restrictions where mapped. Destination records contain stable ID, display identifier, aliases, point, access mode and connector to a reviewed edge or node. Keep the physical door or driveway separate from the safe road-side arrival point when appropriate. A villa can have several entrances. A known identifier without a verified connector can show a lane lookup and carry a status such as `unverified`. Keep footprints as optional features with independent IDs. Publish coordinates as GeoJSON longitude then latitude. Each feature or assertion can reference source IDs, licence, acquisition and verification dates, confidence and reviewer. Private contributions or datasets belong in separate controlled storage. Publish no contact details through the public bundle. [GeoJSON standard](https://www.rfc-editor.org/rfc/rfc7946).

## 10. Community onboarding

1. Confirm administrator authority, site boundary and entry/exit policy. Choose public or restricted publication up front. Identify pilot road segments and modes.
2. Import an OSM extract and other approved sources. Where an image exists, transcribe its identifiers, seed lane names, and review obvious landmarks and graph gaps. Without a layout, ask the administrator for a destination register or collect identifiers with resident entrance pins. With multiple sources, review conflicts and retain provenance per field.
3. Gather entrance submissions with identifier, pin, accuracy or source, access type and road side. Collect proposed road edits separately with observed endpoints, connections, allowed direction, mode and gate status. Trace collection can remain optional.
4. Automate import, normalization, proximity suggestions, duplicates, geometry and connectivity checks, unknown access flags and candidate road/entrance joins. Have a reviewer verify entrances with competing candidates, gaps, closures, rules and permission to publish. Start with coverage gaps and high-use destinations rather than requiring a full survey.
5. Build and release the reviewed subset. Test reachability from the allowed gate for every released mode and destination. Accept reports against a revision, approve corrections and rerun checks for each update. Issue lane-only directions for destinations that remain unverified.

Resident pins can scale destination collection. They cannot establish drivable topology by themselves. Where a community has sparse map coverage, the efficient minimum is to map and validate one connected pilot corridor, then expand. An automated full-site onboarding promise is premature.

## 11. GPS and navigation reliability

Use `watchPosition()` over HTTPS after a user action, recording accuracy and timestamp with each position. Try high accuracy during active guidance and stop the watch when it ends. Browsers and operating systems control cadence, sensor selection and background behaviour. Handle permission denial, unavailable heading, stale samples, page suspension and connectivity changes. Keep a route preview and lane lookup available while the app is open. Reacquire a fresh fix on return from background before resuming progress. [MDN Geolocation watchPosition](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/watchPosition), [W3C Geolocation](https://www.w3.org/TR/geolocation/).

- **Display:** Render the raw fix with an uncertainty circle, distinguish stale from current positions, and show matched movement only when evidence separates plausible edges. Report approximate position on ambiguous fixes and suppress confident turns.
- **Candidates:** Compare distance in metres to nearby eligible directed edges, considering the accuracy radius, last plausible segment, graph continuity and motion direction. Treat planned-route membership as a weak signal so a missed turn remains detectable. Use browser heading when credible, or estimate from successive fixes only when movement exceeds observed noise. At rest, freeze inferred direction and avoid moving a cue on drift alone.
- **Progress and rerouting:** Project onto a plausible segment and hold progress steady through transient jumps. Require several fresh, consistent fixes and a credible new road candidate before rerouting. If the highest-ranked candidates are on different parallel roads with overlapping uncertainty, show the raw fix and wait for clearer evidence. Hysteresis thresholds should come from Sterling trace replay and field tests.
- **Arrival:** Confirm proximity to the verified connector, plausible approach edge and direction. Announce the correct side when verified. If GPS cannot distinguish neighbouring entrances, show the villa label and confirmed lane or landmark as a visual handoff.
- **Implementation boundary:** A geometry library can provide distances and projections. The app needs its own uncertainty display, state transitions, rerouting and maneuver timing even if a matching engine supplies candidates. Consider trace-based probabilistic matching only if the first approach fails on reviewed data.

## 12. Licensing and privacy

Keep MIT for software. Record distinct terms for the image, geographic datasets and outputs. Owner permission supports public inclusion of the image. Record rights holder, permitted redistribution and any attribution wording before publishing. OSM attribution should appear in the app and exported visualizations. Public use of an adapted OSM database can trigger offering the derived database or changes under ODbL. Keeping files apart helps track rights but does not determine whether a fused dataset is derivative. Review where the private or contributed data depends on OSM, and keep genuinely independent datasets and independent survey provenance identifiable. [OSM copyright and licence](https://www.openstreetmap.org/copyright), [OSMF collective database guideline](https://osmfoundation.org/wiki/Licence/Community_Guidelines/Collective_Database_Guideline_Guideline).

Use the supplied Google link for orientation. Check service-specific terms and display conditions before adopting any Google content. Avoid tracing or extracting its roads or imagery into the reusable map data without explicit rights. Apply the same source-level process to Mapbox tiles, Overture themes, aerial imagery and resident contributions. [Google Maps Platform FAQ](https://developers.google.com/maps/faq), [Google Routes policies](https://developers.google.com/maps/documentation/routes/policies), [Overture attribution and licences](https://docs.overturemaps.org/attribution/).

Process visitor GPS in memory by default. Exclude coordinates and destination selections from analytics, URLs, logs and crash reports. External map providers can receive location-revealing tile requests, so use a fixed initial view and consider tile-free guidance for privacy-sensitive communities. Separate optional survey consent from navigation, use only the necessary trace data, restrict access and prescribe deletion and withdrawal procedures before collection. Review publication of residence-level entrance coordinates with the administrator and confirm applicable Indian data protection duties and staged commencement before launching a contribution or trace programme. [India DPDP Act](https://www.meity.gov.in/static/uploads/2024/06/2bf1f0e9f04e6fb4f8fef35e82c42aa5.pdf), [DPDP Rules and notices](https://www.meity.gov.in/documents/act-and-policies/digital-personal-data-protection-rules-2025-gDOxUjMtQWa).

## 13. Costs

Planning estimates for one engineer and one pilot community. They assume 20–30 diverse pilot destinations, an OSM seed of comparable quality to Sterling, administrator availability and no paid vendor integration.

| Work | Estimate |
| --- | --- |
| Field review and data preparation | 3–5 person-days for gate, main links, 20–30 entrance checks, attribution and QC |
| Static route preview, bundle validation and QR | 3–5 person-days |
| Foreground tracking, maneuvers and rerouting | 5–8 person-days |
| Replay, device field trials and refinements | 4–7 person-days |
| Total | **15–25 person-days** plus administrator time, travel and QR printing. At an illustrative ₹8,000 per person-day this is **₹1.2–2.0 lakh** in engineering effort. Full 246-entrance verification is additional. Estimate it from measured per-entrance throughput and review time during the pilot. |

A tile-free public POC can fit a static host's free tier. Budget **US$0–15/month** as an initial hosting allowance, excluding domain, paid maps, and private hosting. As an illustrative volume, 1,000 monthly visits at 300 kB per visit consume about 300 MB of transfer before any tiles. A managed basemap adds provider-billed map loads or tile requests, and managed routing adds billable requests including reroutes. An optional early self-hosted routing or authenticated service would need a separate budget, provisionally **US$10–40/month** for small compute and monitoring, plus maintenance. These are estimates, and any spend needs approval. [Cloudflare Pages platform limits](https://developers.cloudflare.com/pages/platform/limits/), [Google India pricing](https://developers.google.com/maps/billing-and-pricing/pricing-india), [Mapbox pricing](https://www.mapbox.com/pricing/).

## 14. Incremental implementation roadmap

| Milestone | Independently testable exit |
| --- | --- |
| 1. Confirm site data | Administrator confirms pilot perimeter and entrance operating rules. Field-check entry/exit, main connections and a diverse set of 20–30 entrances. Record mode, side and restrictions. |
| 2. Release an audited bundle | Every enabled destination has a verified connector and is reachable via legal edges. Tests detect disconnected nodes, invalid geometry, wrong-way links and contradictory access. Replay the archived OSM route as a topology regression. |
| 3. QR route preview | On iOS Safari and Android Chrome the gate QR opens over HTTPS, finds aliases, renders legal routes and offers lane lookup for unverified destinations. Confirm there is a tile-free path through the experience. |
| 4. Live positioning | Replay stationary drift, crossed parallel roads, poor accuracy, stale samples, wrong turns and blocked roads. Show uncertainty and only reroute with consistent evidence. |
| 5. Controlled pilot | Compare first-time visitors' arrivals and wrong turns to gate-to-lane directions. Run a second community ingestion dry run with different identifiers and no layout to test config-driven onboarding. Expand coverage after results review. |

## 15. Field testing and acceptance

First walk or ride the graph with community approval. Verify gate operating direction, mode restrictions, possible phase boundaries, junction continuity, lane tips, signage and destination road sides. Observe the actual entrance at each sampled villa. Use labelled route observations or independent reference points for ground truth. Repeat under tree cover, near buildings, stationary at the gate and where roads run close together. Include two low- or mid-range phones, iOS Safari, Android Chrome, permission denied and resumed after screen lock. Only exercise navigation during operation with a passenger or observer recording results.

Proposed acceptance criteria for review are **100% legal reviewed routes** and correct endpoint road side for every enabled destination, **zero wrong-road confident turns** in the predefined ambiguity/replay set, and **at least 90% unassisted arrival** in at least 30 first-time pilot trips. Log failed or abandoned trips as failures, with consent. Measure median and 90th-percentile time to first usable fix, frequency of ambiguous position, stationary false reroutes, time from a confirmed deviation to a replacement route, and any wrong-side arrival. Set time thresholds after measuring pilot conditions. Report sample sizes and uncertainty before generalizing results.

## 16. Risks and unresolved questions

- Sterling has one physical entrance with likely separate OSM entry and exit barriers. Field-check actual barrier operation, visitor access, waiting point, and the public-road approach.
- Entrance data is the largest verified coverage gap. Dense buildings and adjacent lane geometry make centroid-based snapping unreliable.
- The OSM perimeter and original layout may cover different development phases. Establish pilot limits with the administrator and confirm the expected villa inventory.
- The full-community alignment has larger errors in the south and relies on visually matched controls. It cannot verify recent construction, exact villa footprints or absolute positioning.
- Actual browser location quality, reroute delay and parallel-lane ambiguity remain unmeasured in Sterling. Dated imagery and outdated surrounding roads remain hypotheses pending a lawful provider comparison and field check.
- A private bundle changes access and distribution requirements. Clarify what a visitor may view after scanning and what data may be derived from OSM before deciding hosting.
- The prototype routing experiment does not establish instruction quality or route legality. A full engine can improve maneuver support but cannot repair missing topology, permissions or entrances.

## 17. Decisions for owner review

1. Approve an initial 20–30 destination pilot with verified entrance pins, or set a different minimum coverage. Choose the first mode or modes and the priority lanes.
2. Confirm administrator participation, visitor procedures at the main entrance, approved routes and phase boundaries. Assign who can approve corrections and entrance publication.
3. Approve the public or restricted dataset policy, image attribution wording, and whether anonymous opt-in field traces may be collected. Confirm the retention window if traces are collected.
4. Approve the proposed trial stack of Leaflet, local GeoJSON and browser-side routing or require a direct renderer comparison before selection. If Google or Mapbox evaluation is desired, approve any account, terms review or spending separately.
5. Review pilot acceptance thresholds and budget before authorizing implementation or public deployment.

**Study limits.** The original image was inspected and kept byte-identical. Experiments used Python 3.14 in WSL, isolated NetworkX, NumPy and Shapely dependencies, and a read-only OSM download. Direct sandbox DNS failed. The public extract and supplied map redirect were retrieved through reviewed network calls. QGIS, Node and GDAL CLI were unavailable in the observed environment. No production implementation, paid API calls, provider imagery extraction or field survey was performed. [Experiment details](../research/README.md).

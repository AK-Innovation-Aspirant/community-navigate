# Sterling Villa Grande data and credits

The files linked below are the complete machine-readable community package used by the app. The project offers the database rights in the combined geographic database under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The software is MIT. Source imagery and individual contents retain their applicable rights and credits.

| Source | Attribution and changes |
| --- | --- |
| OpenStreetMap | © OpenStreetMap contributors, ODbL 1.0. The read-only extract was filtered and split into community road segments. The bundle includes topology, access tags, perimeter, barriers, lake, candidate clubhouse and OSM fallback footprints. The snapshot SHA-256 is in the [manifest](community.json). [OSM copyright and licence](https://www.openstreetmap.org/copyright). |
| Overture Maps Foundation Buildings | © OpenStreetMap contributors, Overture Maps Foundation and applicable upstream contributors. The 2026-11-18.0 Buildings release is ODbL 1.0. A local subset of selected outlines was associated with provisional villa IDs. [Overture Buildings attribution](https://docs.overturemaps.org/attribution/#buildings). |
| Google Research Open Buildings V3 | The selected Overture footprint set includes 26 Google-derived outlines. Credit Google Research, Open Buildings V3, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). This package uses Overture’s adapted geometry with provisional villa associations. [Original dataset and citation](https://developers.google.com/earth-engine/datasets/catalog/GOOGLE_Research_open-buildings_v3_polygons). |
| Sterling community schematic | Owner-provided layout used with permission. Villa identifiers, the road-name crosswalk, approximate plots and schematic facility cues were extracted and aligned to mapped roads. The source image has separate rights and is kept in the source repository. |

The [manifest](community.json), [road network](network.json), [map context](map.geojson), [building footprints](footprints.geojson), [estimated plots](plots.geojson), [approaches](approaches.geojson) and [verified arrivals](verified-arrivals.geojson) are available for download as JSON or GeoJSON.

The 240 provisional approaches are road-centreline points checked for geometric fit. Eight were recovered by projecting current villa geometry onto the schematic-assigned road and checking road side, neighbour order and graph access. B63 and B83 have inferred numbering from the original layout and legend. The owner confirmed a single physical entrance. Its mapped barrier roles, actual villa arrivals and signs await field verification. The verified-arrival layer is empty.

The local road-relative experiment adds six approximate villa-specific roadside points. It uses the existing schematic, admitted OSM road graph, and published approaches as anchors. No footprint or parcel was added.

[Estimated villa map locations](villa-locations.geojson) contains display-only points for A19 and C122, with the contributing schematic models and neighbour anchors recorded per feature. The points are separate from the roadside destinations and represent approximate locations. No building or parcel boundaries were added.

The clubhouse amenity references the existing clubhouse polygon in the map and adds an approximate frontage-based point on the admitted Outer radial centreline. The schematic supports the building identity and its relation to the radial roads. The physical door and stopping location await confirmation.

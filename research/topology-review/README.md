# Sterling schematic topology review

Release baseline, **240 of 246 villas routable (97.6%)**. The 238 routes from the first recovery pass are identical. B63 and B83 add two provisional routes with inferred numbering, and six villas remain unavailable. The earlier deployed bundle had 232 routes.

[Before-and-after comparisons for the eight villas](comparison.html) · [246-villa route audit](routing-audit.csv) · [Reproducible measurements](measurements.json)

## A4 · Inner radial

The source crop shows A4 between A3 and A5 in the A row. Inner radial is on the lake side of that row. The diagram shows no passage through A3. The published A4 shape is a clipped estimate with 16.9 m disagreement from the affine model. Its original point passed centreline snap and side validation but its connector was 33.83 m against a 32 m limit.

A scan of 480 frontage points between the accepted A5 and A3 stations gives a shortest centre-to-road connector of 33.82 m, crossing A3. The nearest straight line avoiding other villa geometry is about 54.11 m. The 25.58 m edge-to-road shortcut examined in the first pass cuts through A3 for about 12.6 m. The conflict follows from the estimated shape and the Inner radial bend aligning A3 between the tested A4 position and the road. There is no evidence to move the mapped road, and searching more points inside the ordered interval does not fix the distance check. Keep A4 unavailable and verify its actual frontage and driveway. [A4 comparison](comparison.html#A4)

## A19 · Inner radial

The image confirms A20–A19–A18–A17. The fuller crop qualifies the cross-row hypothesis. A19 straddles the B23/B24 seam and is almost equally close to those two coloured polygons (3.94 and 4.00 source pixels, respectively). A18 is closest to B22 (3.88 pixels), with B23 farther away (6.32 pixels). These B cells back onto the A row and face Outer radial. Their relationship supplies a neighbourhood constraint across two road corridors, without identifying a driveway.

The old clipping step retained 52.85% of the A19 estimate. Both affine and regional alternatives overlap the currently assigned A18 footprint (81.7 and 87.6 m²). The stronger unassigned Overture outline at station 207.54 m is closer to B22 and could fill the A18 slot in a reassignment, freeing OSM 1431895767 (Overture `f19e18af…`, 198.47 m) for A19. The latter is closer to B23 than B24. Keeping the present A18 match instead leaves a small 29.4 m² Google-derived outline at 192.59 m as an A19 candidate. It is closer to B24 and preserves order, but direct Google repeats the same detection and does not establish that it is a villa. Both ordered assignments are plausible, and the diagram cannot distinguish an annex from a separate dwelling. Keep the working A18 route and leave A19 unplaced pending a two-door and frontage check. [A19 comparison](comparison.html#A19)

## C21 · Lane 12

The legend assigns C21–C34 to Lane 12. The printed C21 cell is below C22 and beside C19, at the row start near the Outer radial junction. The road-relative shape projects to −2.89 m. The affine and regional shapes project to +3.99 and +0.84 m, giving an apparently plausible interval before C22 at 13.16 m. But they overlap the existing C22 footprint by about 119 and 80 m². The overlapping Overture detection and Google fragments do not supply a second independent frontage. The existing estimate is closer to the Outer radial than to the Lane 12 segment, and while an endpoint connector is geometrically clear, it meets a shared junction. Keep C21 unavailable until its numbered frontage on Lane 12 can be located. [C21 comparison](comparison.html#C21)

## C122 and C123 · western Lane 08

The diagram confirms C123 above C122 on the perimeter. The legend assigns both to Lane 08. B51 starts the B row near the junction below and to the right of C122, and B52 follows it. Treating the two blue cells as a pair preserves their order and tests location against that B row.

- **C122.** The road-relative plot intersects the 2 m buffer around OSM `791378207:0`, losing 43.3% and leaving two pieces below the 45% single-piece threshold. Its raw plot representative point is just 0.69 m from the centreline. Affine and regional trials put it at stations about 22 m and lateral offsets around 12 m, but overlap the mapped B51 estimate by 16.5 and 19.7 m².
- **C123.** Its existing estimate projects to −3.68 m. The two alternative models place it about 11 m inside the section and on the expected side. In both trials the C123 and C122 outlines clear each other, but the pair still conflicts with B51. The two alternative projections share the same control source. Footprint probes of both villas found no supporting Overture or direct Google detection and the prior OSM reconstruction also left both unmatched.

The paired displacement is consistent with a local geometry or control problem near the junction. Moving the pair further to clear B51 would select a placement by fit alone, with B51 and B52 themselves estimated. Retain the current C123 geometry as an estimate, keep C122 unplaced, and leave both routes unavailable pending a single joint survey. [C122 comparison](comparison.html#C122) · [C123 comparison](comparison.html#C123)

## C124 · western Main drive

The source puts C124 immediately below C1 at the western end of the east–west Main drive. Its legend assigns C1–C2 to Outer radial and C124 to Main drive. The OSM way `1278979349` is a private residential way with no mapped name. The schematic crosswalk splits it at node `6753219977`: segment `:0` is Main drive, while the continuation bends north past C1 as Outer radial. The south Outer radial continuation is `791378210:0`. C124’s footprint projects to 67.86 m on the extended Main drive tangent, 11.09 m past the actual 56.77 m segment. Its representative point is approximately 11.12 m from the shared junction and equally close to all three incident segments there. Neither global nor regional mapping resolves the offset or supplies a geographic continuation west of the junction. The legend is evidence for Main drive, but an approach at the junction would conflate the three arms. Keep the assignment and verify which side of the junction has the numbered entrance and a usable stopping point. [C124 comparison](comparison.html#C124)

## B63 and B83 · Lane 07

The original crop reads B67, B66, B65, B64, B84, B83, a second apparent B83, B62, B61. The legend puts both B61–B67 and B83–B84 in Lane 07. The extracted image has 88 B cells, with B83 the sole duplicate and B63 the sole missing printed ID across all 246 cells. Preserving the B84–B83 pair and the descending B67–B61 run independently selects the lower duplicate as B63, between B83 and B62. This is strong evidence of an apparent schematic typo. The source pixels are too coarse to distinguish a typo from a poorly rendered digit with certainty.

The exporter records the printed label and explicit **inferred** numbering for both approaches. It validates the reviewed source row against the extraction before allowing the two existing estimated plots through the ordinary geometric and access checks. The approaches are separate, on admitted edge `791378209:0` at 72.47 m for B83 and 87.53 m for B63 along the lane, in source order between B84 and B62. The routes are about **505 m to B83** and **520 m to B63**. The visitor sees a door-number warning. Physically verify both numbers and roadside stopping points. [B63 comparison](comparison.html#B63) · [B83 comparison](comparison.html#B83)

## Constraints and scope

| Constraint | Existing implementation and what this review adds |
| --- | --- |
| Road assignment and side | Source legend, configured road section, projected side and graph eligibility were already checked. The C124 review uses junction incidence to distinguish schematic naming from OSM way segmentation. |
| Along-road order and one-to-one matches | The provider pipeline already matches ordered corridor-side groups with one-to-one assignments. The approach exporter also checks neighbouring published stations. This review adds a narrowly scoped check on duplicated printed IDs, explicit reviewed source order and recorded numbering provenance. |
| Cross-row adjacency | The earlier pipeline used overlap and individual spatial fit. Pairing A19/A18 with nearby B rows adds independent schematic relationships, but cannot settle the footprint identity. |
| Joint local consistency | Existing regional and road-relative transforms share source controls. The paired C122/C123 experiment checks their mutual order and collisions against the B51/B52 row. Only fitting the blue cells would miss the B51 conflict. A small explicit review suffices here without a new global solver. |

The two newly routed approaches are provisional. No map geometry, geographic road access, existing route, or core routing or GPS algorithm changed.

## Site checklist

- **A4** Photograph the A3/A4/A5 plates or driveway entries and record which Inner radial road point serves A4.
- **A19** Photograph the A18 and A19 plates and note which roof and driveway each belongs to, using A17, A20 and the B22–B24 row as landmarks.
- **C21** Confirm the numbered door or driveway below C22, its side of Lane 12, and whether a vehicle can stop there or must use Outer radial.
- **C122/C123** Walk the western perimeter together. Record both plates, parcel or driveway positions, the Lane 08 centreline from the junction past both locations, and B51’s frontage.
- **C124** Confirm the door or driveway below C1, the approach arm and the nearest legal stopping point. Record any Main drive or Outer radial sign at the junction.
- **B63/B83** Read both plates in order from B84 toward B62. Record the frontage of each and where a visitor can stop.

For each visit, one annotated photo plus the entrance and roadside stopping point on the map is sufficient to start a desktop review. Record any gate or access restriction you observe.

## Reproduce

Use the named Conda environment and the [same OSM snapshot and checked-in provider data](../approach-recovery/README.md#reproduce). Run from the repository root.

```sh
mkdir -p /tmp/sterling-topology-before /tmp/sterling-topology-after
python -B tools/prepare_sterling.py /tmp/community-navigate-phase2.osm --without-numbering-inferences --out /tmp/sterling-topology-before
python -B tools/prepare_sterling.py /tmp/community-navigate-phase2.osm --out /tmp/sterling-topology-after
python -B research/topology-review/probe.py /tmp/community-navigate-phase2.osm /tmp/sterling-topology-before > research/topology-review/measurements.json
node research/approach-recovery/audit.mjs /tmp/sterling-topology-before /tmp/sterling-topology-after research/topology-review/routing-audit.csv
python -B research/approach-recovery/exhibit.py /tmp/community-navigate-phase2.osm /tmp/sterling-topology-before /tmp/sterling-topology-after --topology
```

[Geographic data attribution and licences](../../DATA-LICENSE.md).

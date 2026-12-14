# Villa-specific destinations at mapped road endpoints

The local prototype offers **246 villa-specific navigation routes and zero road-only fallbacks**. It keeps the previous 243 approaches, distances and routes identical. The three additions use existing admitted OSM nodes as **approximate** destinations. Their pins coincide with the earlier preview pins. The new decision is based on the villa evidence, the assigned road and measured competing projections. The UI names the endpoint, warns that the point is estimated and prompts the visitor to check the villa number on arrival.

[Map and schematic comparison](comparison.html) · [Candidate measurements](results.json) · [Endpoint holdouts](withheld-endpoints.csv) · [243-to-246 route audit](routing-audit.csv)

## C21 · Lane 12

The original C21 extrapolation from C22 and C23 produces a station 3.244 m before the mapped lane start. Including the endpoint gives −3.242 m. Both the estimated plot representative point and the nearest point on its outline project to the same Lane 12 endpoint on the assigned arm. C21 is the first source cell on this side, and the next accepted approach, C22, lies 13.16 m into the lane. C20 belongs to Lane 11.

| Permitted arm | Representative point gap | Nearest outline gap | Outline projection from shared node |
| --- | ---: | ---: | ---: |
| Lane 12 `759785461:0` | 13.39 m | 5.63 m | 0 m |
| Outer radial `759785458:1` | 8.80 m | 2.00 m | 5.52 m |
| Outer radial `759785465:0` | 13.39 m | 5.63 m | 0 m |

The closer Outer radial geometry does not override the schematic's explicit Lane 12 assignment. It does matter for entrance uncertainty. Use the Lane 12 junction at **station 0**, about **458 m from the gate**, and verify the actual driveway and stopping point. This is a +3.24 m constrained station adjustment and a 0 m displacement from the older road-only pin.

## C123 · Lane 08

C123 precedes C122 and B51 in the schematic. B51/B52 extrapolation places C123 1.02 m inside Lane 08. Anchoring to the mapped end gives −4.807 m. Using the newly approved C122 point and B51 yields −4.804 m, which is closely related to the endpoint fit because C122 was estimated with the endpoint/B51 pair. The first and last B stations produce a different slope from the endpoint-anchored interval. That disagreement straddles the same mapped north end.

The mapped endpoint has one incident motor edge. It is a terminal node rather than a three-way junction. Both the estimated plot representative point and its outline constrain to that endpoint, 3.76 m and 1.99 m away respectively. Use **station 0**, about **764 m from the gate**. This adjusts the +1.02 m estimate by −1.02 m and the closest endpoint-bound scenarios by +4.80 m, with a 0 m change from the earlier preview pin. Confirm where the visitor can approach C123 and turn or stop.

## C124 · western Main drive

The original schematic puts C124 below C1, beside the western end of Main drive. The mapped OSM way has no road name. The schematic crosswalk identifies Main drive as `1278979349:0`, with two Outer radial arms meeting its western endpoint. This is a real mapped bend/junction, and extending the Main drive arm west would add unsupported road geometry. The earlier extrapolation reached 69.384 m on a 56.769 m section. The current footprint's representative point also projects beyond that end on the extended tangent.

| Permitted arm | Representative point gap | Nearest outline gap | Outline projection from shared node |
| --- | ---: | ---: | ---: |
| Main drive `1278979349:0` | 11.12 m | 3.38 m | 0 m |
| Outer radial `1278979349:1` | 11.12 m | 3.38 m | 0 m |
| Outer radial `791378210:0` | 11.12 m | 2.91 m | 4.12 m |

All three representative-point projections coincide at the node. Even the competing nearest facade projection is only 4.12 m away along another arm. The known footprint distinguishes the general location; the schematic supports approaching via the Main drive arm. Use **station 56.77 m**, about **465 m from the gate**. This adjusts the source estimate by −12.62 m and the footprint's along-section projection by −11.09 m, with a 0 m change from the earlier preview pin. The exact frontage and viable stopping point are still unknown. Check the C124 door below C1 and record the serving arm and roadside stopping location.

## Endpoint holdout

The earlier leave-one-out run estimated 58 villas by same-side extrapolation. For these, the diagnostic measures the error from the reference to the nearest mapped section end in the extrapolation direction. Published approaches are provisional references. The groups illustrate when an endpoint hypothesis is weak and are not survey accuracy bounds.

| Probe | n | Along-road median / RMS / p90 / max (m) | Geographic median / RMS / p90 / max (m) |
| --- | ---: | --- | --- |
| All extrapolation endpoints | 58 | 10.248 / 22.299 / 36.290 / 77.507 | 10.248 / 22.142 / 35.305 / 77.507 |
| Endpoints at junctions with at least three permitted arms | 30 | 18.149 / 28.150 / 43.429 / 77.507 | 18.149 / 28.065 / 43.429 / 77.507 |
| Signed prediction outside the assigned section | 2 | 2.715 / 2.741 / 3.017 / 3.092 | 2.715 / 2.741 / 3.017 / 3.092 |
| Existing geometry also projects to the selected endpoint | 2 | 5.175 / 5.376 / 6.341 / 6.633 | 5.175 / 5.376 / 6.341 / 6.633 |

B67 and D1 are the two out-of-section references. Their published approaches are 3.092 m and 2.338 m inside the road. C11 and C29 are the two geometry-endpoint cases. Snapping them would miss their published points by 6.633 m and 3.716 m, respectively. These small samples do not support a blanket endpoint rule. The local review additionally requires the exact assigned arm, existing allowed connectivity, source order or a known footprint, and agreement between the current outline and representative-point projections at the reviewed node. It preserves the existing geometry-offset checks for the ordinary pipeline.

## Reproduce

Use the named Conda environment and the [documented public OSM extract](../approach-recovery/README.md#reproduce). The endpoint rerun used raw SHA-256 `4d93829def2348c1933852fb1d426387b72b83b4126801e015b63f4a3a0b3013`. The original road-relative export produced byte-identical approach GeoJSON to the prior 243-plus-three-preview experiment on this extract.

```sh
root=$(mktemp -d)
git archive 7deba72 public/communities/sterling-villa-grande | tar -x -C "$root"
base="$root/public/communities/sterling-villa-grande"
mkdir "$root/before" "$root/after"
cp "$base"/* "$root/before/"
python -B research/destination-estimation/estimate.py /tmp/community-navigate-endpoint.osm "$base" --out "$root/before"
cp "$root/before"/* "$root/after/"
python -B research/endpoint-recovery/run.py /tmp/community-navigate-endpoint.osm "$base" "$root/before" --out "$root/after"
python -B research/approach-recovery/exhibit.py /tmp/community-navigate-endpoint.osm "$root/before" "$root/after" --endpoint
```

No villa polygons, road graph edges, road access, core routing or GPS algorithms changed. [Geographic data attribution](../../DATA-LICENSE.md).

## Live arrival check

All three emitted the estimated-roadside arrival message and stopped watching location with mocked WebKit GPS fixes. At C21, the exact-junction fix switched the match from the incoming Outer radial segment to the other connected Outer radial segment. With only two endpoint observations, the existing off-route guard was still resolving that match. With five stable endpoint fixes, the same rules rerouted to the shared node and then confirmed arrival. A physical handset should be used to assess the pause at that junction.

# Road-relative destinations without building footprints

The local experiment preserves all **240** existing villa approaches, then adds **three approximate villa roadside destinations** and **three road-level previews**. That means **243 villa-specific routes** and **three road-level fallbacks**. The road-level option shows a gate route to a named junction or lane end and offers preview directions. Live navigation remains available for villa-specific approaches. No property geometry, routing graph, access, routing algorithm or GPS logic changed. A19 and C122 still have no footprint.

[Source, baseline and destination comparison for each villa](comparison.html) · [Route audit](routing-audit.csv) · [Holdout CSV](withheld.csv) · [Estimates and metrics](estimates.json)

## Method

1. Use the schematic legend and existing branch crosswalk to identify the exact OSM road section and its orientation. Project each source cell onto the schematic centreline. Keep signed chainage before the first node or after the last node so a bad endpoint fit remains visible.
2. For a source chainage (p) bracketed by same-side neighbours (p_0,p_1), use (t=(p-p_0)/(p_1-p_0)) and (s=s_0+t(s_1-s_0)). Here (s_0,s_1) are the neighbours' existing approach chainages in metres. Place the candidate on the curved geographic centreline at (s). Its footprint or centroid is irrelevant.
3. Compare same-side, both-side and endpoint-assisted estimates. An endpoint supplies a control only when the source branch maps to that endpoint. The C122 review additionally requires the endpoint-assisted estimate and the B51–B52 extrapolation to agree on the same permitted edge. A road-level preview uses the known endpoint itself when placement is outside or contradictory. It carries no estimate of a villa entrance.
4. Require the route point to lie on the assigned road section and an allowed or admitted edge reachable from the gate. The report records reviewed method, anchor IDs, anchor interval and source evidence. No coordinate is entered by hand. The exporter applies this review only to the six named cases.

## Per-villa decisions

Stations refer to the start and orientation of the configured road section. The anchor intervals and model spreads below are **planning uncertainty**, not statistical confidence bounds or surveyed offsets. They exclude unknown common map bias and cannot certify a stopping or crossing location.

With fixed schematic spacing, perturbing the two anchor stations by Δs₀ and Δs₁ moves a prediction by (1−t)Δs₀ + tΔs₁. For bounded anchor errors u₀ and u₁ the worst-case station shift is |1−t|u₀ + |t|u₁, before schematic distortion. A4 inherits about 91% of A3's station shift. A19 inherits about 79% of A18's station shift under its primary fit. C122 inherits about 40% of B51's station shift if the mapped section endpoint is fixed. A common offset passes through both-approach interpolation unchanged. Same-size anchor errors can amplify by about 3.26× for C21 and 4.27× for C123 in the unconstrained extrapolations. The provisional anchor errors themselves are unknown, so the coefficients are sensitivity estimates rather than claimed metre accuracy.

| Villa | Evidence, method and uncertainty | Destination and gate route | Field check |
| --- | --- | --- | --- |
| A4 | Schematic order A5–A4–A3. Its source chainage lies 91.3% of the way from A5 to A3. Their centreline stations are 43.00 and 90.83 m. The 86.66 m interpolation is 3.43 m from the previous 90.09 m candidate. A uniform midpoint would fall at 66.91 m, about 19.75 m earlier. The bracket is 43.00–90.83 m, with the model comparison concentrated near its A3 end. The published plot's connector crossing A3 says nothing about which roadside point falls in the correct sequence. | **Approximate**, 86.66 m on Inner radial, **459.68 m** from the gate. The plot is unchanged. | Confirm A4's door number and which roadside stopping point serves it. |
| A19 | A20–A19–A18 gives station 195.30 m in a 174.86–200.77 m bracket. A uniform midpoint would be 187.82 m. Omitting the contested A18 anchor and bracketing with A20–A17 gives 195.95 m, a 0.65 m shift. Agreement across anchor choices supports the approximate road position, while unverified approach bias and A18/A19 footprint ownership remain uncertain. | **Approximate**, 195.30 m on Inner radial, **351.04 m**. A19 remains unplaced as a building. | Verify both doors and frontage assignments together. |
| C21 | C22 and C23 extrapolate to −3.24 m. Adding the Lane 12 entrance as a control still predicts −3.24 m. C20 is geographically adjacent in the schematic, on the other side of the intervening villa block, but its existing approach is on **Lane 11**, not Lane 12. C34 is the other-side Lane 12 anchor, and is too far along to support C21 independently. A footprint-free estimator still places C21 before Lane 12. | **Road-level**, Lane 12 at Outer radial node `6753219973`, **457.78 m**. C22's geometry and route are identical. | Check the numbered entrance below C22 and which arm serves it. |
| C122 | Source order C123–C122–B51–B52 and matching Lane 08 section. Section-start/B51 interpolation gives 13.65 m, B51/B52 extrapolation gives 16.73 m, and earlier affine/regional plot projections gave about 22 m. Both road-relative candidates are inside the same admitted segment. The section start and B51 bracket 0–34.26 m. Model agreement is coarse and the nearby B approaches are provisional. | **Approximate**, 13.65 m into northern Lane 08, **749.88 m**. No parcel or footprint was fabricated. | Confirm frontage and a legal stopping point, especially relative to C123 and B51. |
| C123 | B51/B52 extrapolation gives +1.02 m but the endpoint-constrained estimate gives −4.81 m. The previous road-relative estimate is also outside the lane. Order supports being north of C122, but the disagreement straddles the accessible end of the road. | **Road-level**, northern end of Lane 08 at node `14162097345`, **763.53 m**. This mapped endpoint has one incident motor edge and is not a junction. | Verify the accessible entrance and scope to turn or stop. |
| C124 | Main drive legend assignment and the C1 relationship identify the western end. Crosswalk splits unnamed OSM way `1278979349`; the Main drive arm and two Outer radial continuations meet at `6753219977`. Endpoint-based prediction is 69.38 m, roughly 12.62 m beyond the 56.77 m Main drive section. No independently identified western arm or roadside point resolves that discrepancy. | **Road-level**, western Main drive junction at node `6753219977`, **465.38 m**. The label remains Main drive. | Check the door below C1 and the road serving its driveway. |

### Confidence model

| Level | Meaning |
| --- | --- |
| Verified | Physically checked roadside arrival. None in this experimental bundle. |
| Provisional | Previously published approach with geographic geometry and graph checks. All 240 preserved. |
| Approximate | Inferred villa-specific road point with explicit anchor evidence and an on-screen uncertainty warning. |
| Road-level | Directions to the named road entry or end. The preview says the villa entrance is unknown and does not offer live villa arrival guidance. |

## Leave-one-out validation

Used all 240 published approaches as holdout cases. Same-side interpolation/extrapolation produced **234** testable estimates. Six lacked two same-side anchors on the same exact branch (B1, B2, B78, B79, C1, C2), so they were counted as abstentions. Both-side and endpoint-augmented sensitivity variants could produce numbers for all 240, but this does not establish better access identification.

| Method | n | Along-road median / RMS / p90 / max (m) | Geographic median / RMS / p90 / max (m) |
| --- | ---: | --- | --- |
| Same-side interpolation | 176 | 0.004 / 0.879 / 0.379 / 7.350 | 0.005 / 0.878 / 0.379 / 7.340 |
| Same-side extrapolation | 58 | 0.007 / 2.249 / 1.139 / 12.223 | 0.008 / 2.117 / 1.137 / 12.223 |
| Eight later geometry-based references, both methods | 8 | 2.817 / 3.945 / 6.178 / 7.350 | 2.365 / 3.391 / 4.473 / 7.340 |

Geographic error is straight-line distance from the evaluated point to the reference. For the two out-of-section predictions (B67 and D1) the diagnostic geographic distance uses the endpoint so it can be measured. Their signed extrapolation is still counted outside in the CSV and in the along-road error. Neither would pass the villa-point policy based on extrapolation alone.

There were **zero road-label mismatches, zero source-side label mismatches and zero neighbour-order inversions** among the 234 estimates. Side is a source-category check. A centreline point has no demonstrable physical approach side. Road assignment and order are partly enforced structurally. Zero violations do not establish on-site access.

Most comparison approaches were themselves estimated from this schematic and branch model. The small pooled medians measure consistency with the earlier pipeline, not absolute positional accuracy. The eight revised geometry-based approaches give the more informative sensitivity sample, but even those are provisional and share source evidence. Both-side extrapolation had 4.01 m p90 and 12.22 m maximum error in 40 cases, worse than the same-side extrapolation sample. Endpoint anchors reduced extrapolation count to two, and both still fell outside. Abrupt road bends, wide or unequal gaps, unconfirmed anchor identities, discontinuous mapped corridors and extrapolation past lane ends remain the main failure modes.

## Reproduce

Use the recorded [OSM snapshot and environment](../approach-recovery/README.md#reproduce). The baseline is the release commit `7deba72`. Run from the repository root.

```sh
baseline=$(mktemp -d)
experiment=$(mktemp -d)
git archive 7deba72 public/communities/sterling-villa-grande | tar -x -C "$baseline"
baseline="$baseline/public/communities/sterling-villa-grande"
cp "$baseline"/* "$experiment"/
python -B research/destination-estimation/estimate.py /tmp/community-navigate-phase2.osm "$baseline" --out "$experiment"
node research/approach-recovery/audit.mjs "$baseline" "$experiment" research/destination-estimation/routing-audit.csv
python -B research/approach-recovery/exhibit.py /tmp/community-navigate-phase2.osm "$baseline" "$experiment" --destination
```

The experimental overlay consists of `community.json` and `approaches.geojson` only. [Geographic attribution and licences](../../DATA-LICENSE.md).

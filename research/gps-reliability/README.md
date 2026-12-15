# Sterling clubhouse routing and GPS reliability

## Clubhouse approach

The existing community map has one polygon labelled Clubhouse. The original layout shows a standalone clubhouse between Outer radial and Inner radial. The north-east short frontage faces Outer radial near Lane 14. The mapped network admits community traffic in both directions on the selected Outer radial segment. The bundle contains no mapped clubhouse entrance, driveway or stopping bay.

The approach at **77.7578154° E, 13.0134478° N** is on Outer radial edge `759785466:0`, at fraction **0.2849808**. Project the two north-east wall endpoints onto the infinite line through the edge in local metres. The projected fractions are about −0.43050 and 0.56996. The overlap with the edge is [0, 0.56996], and its midpoint is 6.33 m from the Lane 14 junction. A connector to the short frontage clears the mapped villa polygons. The point produces a **346 m** preview from the main gate. No connector was added to the routable graph.

The adjacent Outer radial segment is also defensible geometrically. Its nearest point to the footprint is 5.35 m away, but is aligned with the northwest corner of the frontage. Projecting the frontage midpoint toward Lane 14 produces a target within about 1.6 m of the junction on the selected Outer radial edge. Inner radial has clear side-wall alternatives around 9.6 m and 14.6 m from their wall midpoints, without evidence of an entrance on either side. The chosen target faces the short frontage without placing the visitor at the junction. Ask the facilities manager to confirm which door visitors use and where they can safely stop.

The optional manifest `places` list identifies a named amenity or access point separately from villa IDs. A place references an existing map feature by label and supplies a normal, access-checked arrival. Sterling adds the clubhouse only. Roadside estimates remain labelled approximate. Other villa data and route algorithms remain intact.

## GPS pipeline audit

1. **Acquisition.** Start navigation starts a foreground geolocation watch with `enableHighAccuracy: true`, a 1-second cache allowance and a 15-second provider timeout. The secure-context check and browser permission remain required. High accuracy is a request to the provider. The provider timeout can exclude permission and visibility waits. Application elapsed time is measured from Start and can include those waits. Android Chrome and iPhone Safari both use the browser API, while their OS settings, per-site permission and provider behaviour can differ. [W3C Geolocation](https://www.w3.org/TR/geolocation/) · [Chrome site permissions](https://support.google.com/chrome/answer/142065?co=GENIE.Platform%3DAndroid) · [Android app precision settings](https://support.google.com/accounts/answer/6179507) · [iPhone Location Services](https://support.apple.com/en-gb/guide/personal-safety/ips9bf20ad2f/web)
2. **Validation.** Nonfinite or out-of-range coordinates, invalid accuracy or timestamp, and timestamps more than one second in the future are rejected. Fixes older than 12 seconds are too stale. Duplicate or out-of-order fixes relative to the position history are ignored. For gaps under six seconds, movement exceeding `18 × elapsedSeconds + previousAccuracy + currentAccuracy` metres is rejected. Poor accuracy above **22 m** is rejected before it can become the reference for jump or inferred course checks.
3. **Course.** Device heading is optional and used above 1.3 m/s with a valid bearing. Otherwise the matcher may infer course from a displacement above max(6 m, 70% of summed fix accuracies) within eight seconds. A clear stationary fix can start navigation without heading or speed. Stationary jitter, bad bearings or high apparent movement can still make candidate directions disagree. A heading-filter failure receives its own diagnostic reason.
4. **Map matching.** Only permitted/admitted segments participate, within max(5 m, reported accuracy). A course, when present, must agree within 63° with a permitted direction. A second distinct snap more than 4 m from the best snap blocks confident matching if the distance margin is below max(3 m, 65% of accuracy). At 22 m accuracy this margin is **14.3 m**. That protects against picking the wrong carriageway or lane, but can delay acquisition between parallel roads or near a junction. A fix inside an amenity or villa can meet the accuracy cap but be too far from any mapped permitted centreline.
5. **Initialization and tracking.** The first reliable match routes from the matched edge and fraction. An inaccessible route from that position gets a separate message. Guidance pauses after a failed match, stale observation or an implausible route progress reversal over 15 m. Three connected off-route observations are needed for a reroute. Arrival still requires two good observations, 10 m or better accuracy, proximity to the target and the correct approach edge or junction.

### What produced the former uncertainty message

| Original path | Condition | Current handling |
| --- | --- | --- |
| Initial session `receiveLocation` | Invalid or stale fix, implied jump, accuracy failure or no unique map match | Separate accuracy, road ambiguity, no mapped road and unreliable-fix messages |
| Live `advance` | The same failed assessments, or a station more than 15 m behind accepted progress | Guidance pauses while the current route remains available, with the reason recorded |
| Browser error callback | A timeout or unavailable-position error replaced the active session | Keep route and progress, show acquisition or reconnecting state, and continue trying |
| Display freshness timer | Active session's last fix aged past 12 seconds | Show temporary signal loss, pause guidance and request a fresh fix when the foreground watch is quiet |
| Duplicate, background and permission paths | Duplicates could leave the last fix to age out. Hiding the tab previously reset navigation. Permission denial already had its own error | Duplicates still provide no new evidence. Foregrounding restarts the watch with guidance paused. Permission denial ends live tracking and retains the gate preview |

The exact “Location uncertain. Move to an open area.” message now means the reported horizontal accuracy exceeded 22 m. Nearby-road ambiguity gets a separate prompt. A quiet watch triggers one foreground fresh-fix request at a time at least 15 seconds apart, without promoting cached fixes, guessing a road or moving the route. A better fix resumes tracking. Indoor or persistently approximate fixes can still leave live guidance paused.

## Evidence and field trial

The synthetic tests cover the 22 m boundary, stale and duplicate observations, implausible jumps, competing parallel roads, stationary start without heading, an interrupted watch, recovery through a fresh probe, rerouting and arrival. At 10 m accuracy a synthetic midpoint between parallel roads 12 m apart is ambiguous, while a 4 m fix directly on a road starts without motion. Emulated Chromium and WebKit verify browser application behaviour with injected observations. Physical-device latency, location providers and sensor quality require handset measurements.

The [threshold sweep](threshold-sweep.mjs) samples each admitted segment at least 10 m long at 25%, 50% and 75% along the road. At each sample it tries a centreline fix and two lateral offsets at half the tested accuracy, without a heading. Run `node research/gps-reliability/threshold-sweep.mjs` from the repository root.

| Reported accuracy | Exact source edge | Different edge | Ambiguous | Rejected by accuracy |
| --- | ---: | ---: | ---: | ---: |
| 4 m | 739 | 1 | 34 | 0 |
| 10 m | 434 | 0 | 340 | 0 |
| 16 m | 219 | 0 | 555 | 0 |
| 22 m | 122 | 0 | 652 | 0 |
| 27 m | 0 | 0 | 0 | 774 |

These are 774 constructed cases per row, including deliberately off-centre positions. They are sensitivity measurements on the mapped network. They cannot estimate how frequently a real handset will supply a fix at each accuracy or offset. At 22 m, ambiguity alone blocked 84% of these stationary cases. That makes it a credible contributor to intermittent starts even when a phone meets the accuracy cap. The different-edge match at 4 m also shows that the reported accuracy alone cannot certify the chosen road.

Keep **22 m** as the initial cap until handset traces quantify false starts and acquisition delays. A wider cap would also enlarge the candidate set and the separation margin, so it may increase ambiguity. If traces show prolonged ambiguity on parallel lanes, evaluate using several sequential observations and road-graph continuity before changing the cap. Compare successful starts, wrong-road snaps, time to usable location and recovery time. Include any stopped or failed runs in the counts.

For a handset trial, serve the build over HTTPS. Open the map with `?dev=1`, expand **Map and route details**, enable **Record GPS diagnostics for next trip**, then start navigation. After the run select **Download GPS diagnostics**. A new session replaces the current trace. The recorder holds up to 2,000 events in memory while enabled and exports a JSON file through the browser. It stores raw location, accuracy, provider timestamp, fix age, speed, heading, nearby candidate edges and course eligibility, matching and rejection outcomes, browser errors, state transitions and elapsed time until a usable route. The app sends none of this data to a server. The downloaded file contains precise coordinates.

Repeat on Android Chrome and iPhone Safari at the gate, beside parallel internal lanes, and near the clubhouse. Try a stationary outdoor start, a stationary start under cover followed by moving outside, and resume after briefly switching apps. Record handset, OS, browser version, site permission and precise-location setting. Label the actual road manually when comparing snaps. Confirm the clubhouse visitor door and permitted stopping point separately.

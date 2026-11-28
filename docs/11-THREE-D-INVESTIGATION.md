# 11 · 3D investigation

> Public edition of a working design note, edited only to remove internal references.

Status: investigation complete, **no 3D library installed, no WebGL surface shipped**. Written 2026-11-24.

## Question
Should Wardline ship a 3D view (Three.js, React Three Fiber, Drei, GSAP) now, and which 3D views does the evidence support?

## What the data supports
| Candidate | Needs | What the bundle holds | Verdict |
|---|---|---|---|
| 3D-01 Seasonal terrain | A grid of years by calendar months (a surface) | One fiscal year of monthly FAE: one row of twelve values | **Not buildable.** One row is a strip, not a surface. Extruding twelve values into a 3D bar chart would add depth without information (gratuitous 3D is ruled out). The 2D matrix (FIG 04) and clock (FIG 12) show the same values. The Seasonal page states this in a card, with the year count read from the bundle. |
| 3D-02 Specialty landscape | A treatment-specialty table | No specialty table has been retrieved | **Not buildable.** Blocked with the other multi-table downloads (B-1). |
| 3D-03 Geographic atlas | Licensed boundaries and geography-level counts | England-level totals only | **Not buildable.** No regional or provider data, no boundary licence checked. |
| 3D-04 Research pipeline diagram | The pipeline's steps and real counts | Available | **Built, as semantic HTML** (an ordered list on Data & methods), not 3D and not an SVG drawing: the text stays readable at 320 px and is identical for screen readers. This is a deliberate departure from "SVG preferred". |

## Compatibility facts checked (npm registry, 2026-11-24)
These were read from the registry, not assumed:

| Package | Latest | Peer requirements |
|---|---|---|
| `three` | 0.187.0 | none |
| `@react-three/fiber` | 9.8.2 | `react` and `react-dom` `>=19 <19.4`, `three >=0.156` |
| `@react-three/drei` | 10.7.9 | `react` and `react-dom` `^19`, `three >=0.159`, `@react-three/fiber ^9.0.0` |
| `gsap` | 3.15.1 | none |
| installed here | `react` / `react-dom` 19.3.1 | satisfies the fiber range (`<19.4`) |

So the stack is *compatible today*. Note the fiber upper bound `<19.4`: a React minor bump past 19.3 would need a fiber release first. Context7 resolved the library (`/pmndrs/react-three-fiber`, versions up to 9.8.2); its documentation was **not** read for lazy-loading, disposal or context-loss behaviour, so those practices below are requirements to verify when the work is done, not findings.

**Not measured:** the gzip cost of `three` + fiber (it is large relative to the current 153 KB JS total and must be measured, not assumed), WebGL behaviour in the target browsers, and frame cost on a low-end device.

## Decision
Do not add the dependencies now. A 3D scene would be decoration on top of one row of data, would add a large dependency and a failure mode (WebGL unavailable, context loss), and would not help the research argument.

## When this changes
Revisit when the bundle holds at least three consecutive fiscal years of **monthly** FAE (the same condition that unlocks recurrence and the forecast). Then a terrain over years × months is a real surface. Conditions for shipping it:

1. Lazy-loaded behind a user action, in its own chunk, with the chunk size tracked against a stated budget.
2. WebGL detected before loading the chunk; a context-loss or no-WebGL path shows the 2D matrix (FIG 04) instead, with a sentence saying why.
3. Geometry, materials and textures disposed on unmount; no render loop while the tab is hidden.
4. `prefers-reduced-motion`: no camera animation; a static view with manual orbit.
5. Keyboard: arrow keys step through months and years; the focused cell is announced; the same values are available as a table.
6. The 2D equivalent stays on the page; the terrain never carries a value that is not in the table.
7. The surface is drawn from the observed cells only. A missing month is a hole, never interpolated.

## 2026-11-26: reconsidered with the expanded data (mission N05)

The condition this document set (several comparable years of monthly values) is now met for **one** series: the A&E emergency admissions have ten complete fiscal years plus two part years. A seasonal terrain (month x year x admissions per day) could be drawn from real values. It is still **not built**, for reasons measured on that data:

* (Figures as measured before ADR-022; the comparison now uses a moving-average trend.) The 2020 disruption is about 25% below its year's average (April 2020), while the recurring monthly differences that answer the research question are within a few percent (August about -4%, November about +3%). One vertical scale must fit both, so in a surface the recurring pattern would be nearly flat beside a single deep pit; perspective and occlusion would hide the cells behind it.
* The year x month grid (FIG 14) shows exactly the same two dimensions and value, prints every number, works with keyboard and screen readers, and needs no WebGL fallback. A 3D version would add no variable.
* It would add a large dependency (Three.js) and a second rendering path to test, for a view that reads worse.

Nothing was installed. Revisit only if a question appears that needs three independent dimensions at once (for example admission route as a third axis, across years and months).

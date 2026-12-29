# PitchDial technical report

With 47 marks on a 40:1 head and a 49-hole circle, uniform integer steps cannot close. On an intact ring, rounding cumulative positions solves this neatly. If some stops are unavailable, a locally attractive landing can force an unusually long next move. This project tests whether a different start and a coordinated sequence can reduce the worst gap.

The model uses a stationary plate and freely chosen zero. Its geometric convention reproduces the [seven-division worked example](https://tte-lisa.ac.uk/wp-content/uploads/vle_content/Phase2/mechanical/CME29/Resource/Milling/Dividing%20Head.pdf). The example plate sizes also occur in [indirect indexing instructions](https://ostiatools.co.uk/wp-content/uploads/2021/10/Universal-Dividing-Heads.pdf). The unavailable stops and tolerances are scenario inputs. No physical equipment was tested. The UI and drawings use original code and no third-party artwork.

## Model and architecture

[core.mjs](core.mjs) solves a ring independently. Let H be its hole count, T the ratio times H, n the number of marks and s a permitted start. Count positive crank spaces, unwrapped across turns. For cumulative steps x with x₀ = 0 and xₙ = T, all (s + xᵢ) mod H must be allowed. The last step completes one spindle revolution, including the gap across the seam. The start is marked once. Define

    p = max |n (xᵢ − xᵢ₋₁) − T|
    q = max |n xᵢ − i T|

Multiply either by 1296000 / (n T) to get arcseconds. Minimise p then q, breaking ties by start then lexicographic move sequence. Compute this both without bounds and under the stated q limit. A circle has an acceptable plan exactly when its constrained optimum exists and passes the p limit. Compare the constrained winners in angular units via integer cross products, preferring fewer holes on a tie. Inputs keep all products below 2⁵³. Rounded displays never decide feasibility.

[formats.mjs](formats.mjs) parses the job, replays every winning step selected for export, checks closure and both peaks and decomposes each move into whole turns and extra spaces. The browser and CLI call the same solver. [app.mjs](app.mjs) draws the selected landing and signed position history. The download check recomputes the report. Independent Python implementations check the shared solver separately.

## Why the search is exact

1. There are ratio × (H − excluded count) usable forward stops through the return. With fewer than n the ring is impossible. Otherwise a closed path exists without error caps. For a position bound alone, choosing the earliest usable stop inside each mark's interval is a feasibility test. Replacing a feasible stop by an earlier allowed one leaves all later stops reachable.
2. At a trial pitch bound P, every step must be in the integer interval from max(1, ceil((T − P)/n)) to floor((T + P)/n). Work backward from the forced return. For an allowed landing x at layer i, the least attainable peak position error equals the larger of its local error and the minimum suffix cost over this successor window. Missing successors give infinity. A monotone queue computes sliding minima. Distance and position bounds only remove unreachable states. Induction gives the optimal q for each start. Once a start wins, later starts only need to beat it strictly.
3. Feasibility is monotone in P. Unless T/n is integral, at least one step is at or below the floor and another at or above the ceiling. Their worse deviation is a lower bound. Expand the search until feasible, then bisect integer thresholds. When the free optimum violates the position cap, repeat under the cap starting one tick above the free pitch optimum. The preliminary earliest-stop check rules out an endless search.
4. Recompute the winning suffix table. At every layer choose the first allowed child with suffix cost no larger than the optimal q. This gives the lexicographically smallest path even when a previous large error hides differences between suffix costs.

Worst-case planning time per circle is O(H n T log(n T)) and working memory is O(T) during search plus O(n T) for reconstruction. Actual searches visit narrow bands around ideal marks. Computation is synchronous. The objective ignores counting effort, sector adjustments and variance of strides. No differential gearing, direct spindle locks, reversals or mid-plan circle changes are modelled.

## Paired study

[benchmark.mjs](benchmark.mjs) generated 96 synthetic jobs in each group with seed 0x73a12b9e. Each of 24 method orders ran four times per group after 28 warmups. All methods used the same inputs and one thread without time cutoffs. The fixed method requires one integral stride and exact closure. The stronger cumulative method tries all usable starts, rounds each absolute target to its nearest usable forward stop, reserves enough stops to finish, and tries both consistent tie directions. A further run uses only the first start. No third-party software was timed.

The following comparison uses **free** optima on both sides. The last column includes only ties on both angles.

| Group | Fixed closes | Lower peak pitch vs cumulative | Lower peak position at equal pitch | Ties |
|---|---:|---:|---:|---:|
| Divisible, intact | 96 | 0 | 0 | 96 |
| Fractional, intact | 0 | 0 | 0 | 96 |
| One exclusion | 11 | 11 | 0 | 85 |
| Contiguous exclusions | 1 | 50 | 0 | 46 |
| Three circle choices | 9 | 22 | 1 | 73 |
| Dense layouts | 0 | 6 | 28 | 62 |

Another 96 jobs had insufficient stops and were rejected. Of 576 feasible jobs, 443 lacked an integral stride on any ring and 16 more had no usable constant path. Searching starts improved cumulative rounding in 283 cases. The exact solver improved pitch on 89 jobs, but 18 of those had worse peak position. Both intact groups tied throughout. On intact rings the nearest absolute positions attain the smallest pointwise errors and use only floor and ceiling strides. In the obstruction groups the improvement depends on the generator, so these counts do not estimate shop prevalence.

With the generated position limits and pitch left unrestricted, checking all free ring winners allowed 430 jobs. Searching under the position limit allowed 434. The four additional jobs demonstrate the cost of filtering only after optimisation. [Evidence](evidence/benchmark.json) contains input and output witnesses, including the trade-off, ties, infeasibility and the position-constrained rescue.

On Linux AMD EPYC 9V74 with [these versions](runtime.lock), median / p95 time in milliseconds was 0.00094 / 0.01234 fixed, 0.00822 / 0.04731 first start, 0.12635 / 1.03695 cumulative, 0.04826 / 2.32251 exact. The exact time includes both objectives. Its p95 was slower than cumulative rounding. Timing excludes audits. One 120-mark six-circle case took 179.49 ms. Peak process RSS was 49,732 KiB. The benchmark fails at 5 seconds on that stress case or 384 MiB overall. This one measurement gives no worst-case guarantee.

## Review and counterexamples

- [Exhaustive oracle](reference.py) enumerates subsets of unrolled allowed stops and compares rational scores, starts, complete moves and selections. [Results](evidence/reference.txt) cover 12 fixtures and 540 seeded jobs with 1,104 rings and nine mutations.
- [Forward checker](reach.py) propagates sets of attainable cumulative spaces as integer bitsets. At each reported optimum it tests the chosen start, excludes all earlier starts and attempts to reduce each objective by one tick under its proper constraints. [Results](evidence/reach.txt) cover 122 jobs, 231 optimal pairs and 27 refusals.
- [Thirteen tests](test.mjs) include a [damaged report](evidence/damaged.json) with compensating errors in the first two exported moves. It still sums to 1960. The CLI refuses it. A 79-mark 17-hole case on a 40:1 head gives 1158.004468 arcseconds, just over 1158. Review led to more precision near integer limits and a centred zero marker for exact steps.
- [Browser checks](evidence/browser.txt) cover the project subpath, English and Simplified Chinese, four viewports, touch simulation, keyboard, refresh, exports, invalid edits, a changed winning circle, exact and failed layouts. [Twelve axe scans](evidence/axe.txt) found no violations of the selected WCAG 2.0 and 2.1 A/AA rules. Incomplete contrast checks received a separate computed colour check. Physical phones, screen readers and printed copies remain untested.
- No runtime packages. QA tools are separate and pinned. Playwright uses Apache-2.0, greenlet MIT and PSF terms, pyee MIT, typing_extensions PSF terms and axe-core MPL-2.0. None are bundled on the public site.

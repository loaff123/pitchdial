# PitchDial

[Open PitchDial](https://loaff123.github.io/pitchdial/) · [简体中文](#简体中文)

On a 40:1 dividing head with a 49-hole circle, a 47-mark rosette needs 1,960 crank spaces. Repeating 42 spaces gives 1,974. PitchDial finds a forward sequence that closes exactly and checks how far each interval and each mark can stray from equal spacing.

**Exact closure does not imply equal spacing.** Use this for planning decorative layouts on ideal geometry. Set both error limits to zero if only exact divisions are acceptable. Check the actual head, plate and process independently. The planner has no allowance for backlash, plate errors, wear or setup faults.

## Try the example

Run `node cli.mjs demo` with Node 24. No packages or network required. With Python 3, run `python3 -m http.server 3000 --bind 127.0.0.1` in this folder and visit [the local app](http://127.0.0.1:3000/) for the interactive dial. Calculations stay in the browser. Refresh restores the example.

```text
Marks 47 Circle 49 Start 17
Peak pitch / position (arcsec) 858.1850 745.6361
First moves 41,42,41,42,42
Return to 17 after 1960 spaces
```

1. The [sample job](examples/rosette.json) allows 900 arcseconds of pitch error and 750 of position error. The 43-hole option cannot meet the position limit. On 49 holes, the best pitch alone would miss that limit too. A different sequence on the same circle passes both.
2. In **Edit setup**, raise only the position limit to 900. The 43-hole circle now wins. For a separate exact example, try ratio 40, seven marks, both limits zero and a single line of `21`. Each step is five crank turns plus 15 spaces.
3. Label holes from 0 in the positive crank direction, drawn clockwise. Choose the stated start as the work datum and mark it once. Each move uses whole turns plus extra **intervals** counted after the starting hole. The dial arc shows only the extra spaces. The last row returns to the start without adding a mark.
4. Use the slider or arrow keys to inspect a step, or choose its number in the sheet. CSV exports the selected sheet. Input and report JSON remain available even when no circle passes.

## Input and CLI

Use whole numbers. Enter up to six increasing circle sizes in the editor, one per line. A line such as `49:5,13,14,20` excludes those four holes from all landings. Passing an excluded hole is allowed. The start must be freely selectable. A plan stays on one stationary circle.

```json
{"ratio":40,"marks":47,"rings":[{"holes":33,"skip":[]},{"holes":43,"skip":[3,4]},{"holes":49,"skip":[5,13,14,20]}],"pitchLimit":900,"positionLimit":750}
```

- Ratio 1–100 crank turns per spindle revolution. Marks 2–120. Each circle has 2–60 holes with up to five distinct excluded indices in ascending order, leaving at least one usable hole.
- Limits 0–1296000 arcseconds, inclusive. One degree is 3600 arcseconds. Pitch error concerns one interval. Position error is measured from the chosen start. Positive errors mean ahead of target.
- UTF-8 JSON up to 1 MiB, plain unsigned decimal integers and unique literal field names. Keep the generated report compact. Verification recomputes the plan for the supplied input. It checks consistency, not file origin.

```sh
node cli.mjs plan examples/rosette.json > ../plan.json
node cli.mjs verify examples/rosette.json ../plan.json
node cli.mjs csv examples/rosette.json > ../steps.csv
```

The report uses zero-based ring indices and hole numbers. Each ring has a free optimum and a position-limited optimum. Peak errors `p` and `q`, and signed row errors `pitch` and `position`, use ticks of 1296000 / (marks × ratio × holes) arcseconds. Move counts are crank spaces. A null selection means no ring passes both limits. The CSV command then fails instead of issuing an out-of-limit sheet. CSV error columns are rounded to four decimal places.

## Reproduce

Use [the measured versions](runtime.lock) for comparisons. Run from the source directory, with fresh paths for ZIPs and screenshots. The first group needs only Node and Python. The second needs Chromium on PATH and the pinned test tools.

```sh
node --test test.mjs
python3 -I -B reference.py
python3 -I -B reach.py
node benchmark.mjs > ../benchmark.json
python3 -I -B release.py ../source.zip
python3 -I -B release.py --site ../site.zip
```

```sh
python3 -m venv ../env
../env/bin/python -m pip install -r requirements.txt
npm ci --prefix qa --ignore-scripts
../env/bin/python -I -B browser.py ../shots
../env/bin/python -I -B a11y.py
```

Compared with rounding cumulative targets to usable stops, 89 of 576 feasible synthetic jobs had lower peak pitch error and 29 more improved position at tied pitch. All 192 unobstructed controls tied. See the [technical report](REPORT.md) for the proof, costs, counterexamples and limitations. [MIT licence](LICENSE).

## 简体中文

使用 40:1 分度头的 49 孔圈规划 47 等分花盘，一周共需 1960 个手柄孔距。每次固定走 42 个孔距会多走 14 个。PitchDial 自动选孔圈和起孔，生成一张正向、整周闭合的步骤表，同时检查相邻间距和累计位置误差。

**闭合不代表精确等分。** 适用于装饰性圆周划线的理想几何规划。如果只接受精确等分，两项上限都设为 0。模型不计回差、孔位制造误差、磨损和安装误差。请另行核验设备及工艺。

运行 `node cli.mjs demo` 即可离线体验。网页端在项目目录运行 `python3 -m http.server 3000 --bind 127.0.0.1`，访问[本机页面](http://127.0.0.1:3000/)并切换简体中文。数据只在浏览器内计算，刷新恢复样例。

- 样例间距上限为 900 角秒，位置上限为 750 角秒。选中 49 孔圈的 17 号孔，前五步为 41、42、41、42、42 个孔距。只将位置上限放宽到 900 角秒，会选中 43 孔圈。
- 传动比为主轴一周对应的手柄整圈数，范围 1 至 100。等分数 2 至 120。两项上限均取 0 至 1296000 的整数角秒，每度 3600 角秒。
- 每行一个孔圈，2 至 60 孔，按孔数升序填写，最多六行。例如 `49:5,13,14,20` 排除四个落点。孔号从 0 开始，最多排除五个孔，按升序填写且至少留一孔可用。要能自由选起孔。全程固定一个孔圈，可经过排除孔。
- 沿正方向编号，图中按顺时针表示。起点先划一次，之后按每行的整圈数加额外孔距前进，起孔不计数。弧线只示额外孔距。最后一步只返回，不再划线。可用滑块、键盘或表中步号查看。
- 上方命令可生成报告、核验和导出 CSV。未达标时仍提供分析报告，不生成操作表。报告的刻度单位为 1296000 ÷（等分数 × 传动比 × 孔数）角秒。导出表用角秒。请保留原始输入与紧凑格式的报告。

复现可运行 `node --test test.mjs`、`python3 -I -B reference.py`、`python3 -I -B reach.py` 和 `node benchmark.mjs`。576 个可闭合的合成任务中，较累计就近取孔有 89 个降低最大间距误差，另有 29 个在间距持平时改善位置。192 个无排除孔对照全部持平。详见[技术报告](REPORT.md)及 [MIT 许可](LICENSE)。

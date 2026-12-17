# 夹心磁转子 · 3D 场线 / 等磁密包络面交互仿真台（v2.8）

**打开 [`index.html`](./index.html)**（单文件 **845,466 B**；three.js r160 / CSS / JS 全内嵌；离线运行）。

![v2.8 宽屏默认界面（1920×1000）：左列 3D 夹心磁转子，中列独立 2D |B| 云图，右列并列的参数面板](screenshots/desktop-1920-three-column.png)

**v2.8 宽屏（≥1600px）默认三列并列**：3D 动图在左、`|B|` 云图卡在中、参数面板在右，三列同时可见；参数面板仍可收起（`收起参数`/`×`/`Esc`），收起后云图卡回到右侧。窄桌面（1181–1599px）继续用「云图在右、参数抽屉点开覆盖」的两列布局；≤1180px 云图卡隐藏，参数是带 scrim 的抽屉。相机与 HUD 的右侧预留由 `updateProjection` 按可见栏的真实左边界计算（1920px 三列时约占 952px，3D 视宽约968px）。

**v2.8 新增老师点名的三项**

1. 右列云图的 3 个独立图层开关：`等值线`（5条 marching-squares 阈值）、`转子投影`（转子盘+8枚转子磁体轮廓）、`定子投影`（定子内/外圆+外圈磁体轮廓）。QA 记录三种关闭后的独立 canvas 摘要值都不同，恢复后回到默认摘要。中心花纹来自**实际等值线+投影叠加**，不是单独图标。见 `screenshots/desktop-1440.png`。
2. **Δx 四联对照图**：`screenshots/gap-compare-4panel.png`（1990×1080）。由 QA 在默认假说开启、8/8+全180°、c=12mN·m·s/rad下逐个设置 Δx=10/28/60/160mm 实拍；每张图卡右上角的实时读数**就是** `G结构 / P隐 / 预估怠速`（金色描边），图上附有实测数值条。四格：10mm G0.29408、P隐19.998mW、怠速11.825rpm；28mm G1、68mW、22.24rpm（默认）；60mm G2.06747、140.588mW、32.198rpm；160mm G2.51908、171.297mW、35.592rpm。同一组数值在 QA `report.gapCompare` 与 `screenshots/gap-compare-{10,28,60,160}.png` 可复算。
3. **3D 场线独立开关 + 密度/流速**：`局部环` / `全局环` / `磁探针` 三个 checkbox 独立；`场线密度` 0.50–1.50×（step0.25）、`探针流速` 0–3.0×（step0.1）。默认1×：场线80（局部64+全局16）、探针40；密度0.5×→40条/20探针，1.5×→120条/60探针（QA 实测）；密度只重建种子/局部近极锥数+全局环数与探针预算，不改变场方程。流速0冻结，随 `simSpeed`、暂停状态变化。

![Δx 四联对照：10/28/60/160 mm，在每张图卡右上角直接标出 G结构 / P隐 / 预估怠速](screenshots/gap-compare-4panel.png)

v2.7 保留：`#showArrows` 黑屏 bug 已修（`.switch` 成为 `position:relative` 的定位容器），真实鼠标点开关后 `checkVisibility()=true`、正文不位移；3D 全局/局部场线、粉色磁探针、等磁密包络面、右列云图都在。`screenshots/desktop-1440.png` 展示1440px两列布局（参数抽屉收起）。

## 一、v2.7–v2.8 的 3D 场：完整场线，不再只是 2D 切片

左列同一套点偶极解析场现在同时叠加：

| 层 | 做法 | 默认 |
|---|---|---|
| **全局返场磁力线** | 在外缘 `r=1.70`（world）的中面环上取 16 个种子，**沿 B 正、反两个方向 RK4 积分**，得到跨整个定子/转子的青绿大环（如页面中跨上下两端的大圈）。 | 开 |
| **近极局部磁力线** | 每枚磁体北极附近 ±52° 锥面 3 个种子，沿 B 正向积分至南极点；橙红小环。 | 开 |
| **流动磁探针** | 沿场线移动的粉色小球（80 条线中 40 个探针）：全局线每线2个、局部线抽样；随 `simSpeed`、暂停状态变化。方向就是 +B，不是转子受力方向。 | 随场线 |
| **3D `|B|` 等磁密包络面** | 24×36×36 全3D标量网格（16mm显示软化），marching tetrahedra；每帧段两档 `|B|` 等值面（默认约7.4mT与24.3mT）半透明显示。是等磁密面，不是机械等效力面/有限元结果。 | 开 |
| **3D 场矢量** | 原132个采样中的64个方向箭头（蓝→红）。 | 关（可在右列打开） |

- 场线用 `physics.fieldAt(x,y,z,theta,soft)` 的**同一个解析点偶极场**，`r⁻³` 软化只用于显示（局部线13mm、包络面16mm、2D切面14mm），**不进** `U(θ)/Q(θ)` 动力学。颜色按沿线 `|B|` 对数同色标；全局线点数/时长受显示盒与极区截断限制，是积分曲线，不保证每条闭合。
- 2D `|B|` 云图保留为独立右列（160×160，对数色标3.2数量级，5条等值线，磁体投影；切面右外层/中面/左外层）。默认 `Δx=28mm` 时右外层切面 `x=+14.0mm`；默认 QA `maxSlice≈242.0mT`。解析点偶极叠加，不是有限元。
- 默认场显示：`showLocalLines=true, showGlobalLines=true, showFieldProbes=true, fieldLineDensity=1, fieldProbeSpeed=1, showFieldShells=true, showField3D=false`；局部/全局/探针各自关闭只影响本层（`showLocalLines=false`→仅全局16；`showGlobalLines=false`→仅局部64；`showFieldProbes=false`→探针0）。密度改动需重建场线（非运动方程），流速只改探针步进因子。主云图图层默认 `showFieldContours=true, showFieldRotorProjection=true, showFieldStatorProjection=true`，关闭各自只少对应画布层。

### 中间“花纹”是什么

右图中间的花纹**不是手画的图标，也不是“涌现的磁粒子”**。默认切片 `x=+14.0mm` 正好是右外层磁体所在面，也是距中面转子偶极子 14mm 的平面；中心区 0.18–14mT 的 `|B|` 由 8 枚交替径向转子偶极场主导，`fieldAt` 直接求值后，`marching squares` 在 5 个归一化对数阈值上画等值线，叠加转子/定子磁体的透明投影轮廓，就自然出现 8 瓣玫瑰花形。`Δx=28` 时这个尺度尤其明显；改变 `Δx`、转子角 θ 或切面，花纹会移动/变形。它是**模型的几何-场分布可视化**，不是实验现象，也不是新物理。

### 关于环面纽结与 Möbius 环带（拓扑对照，不是本页 B 场结论）

老师给的 `TorusPaths.html` 里路径是 `Torus[n·a, k·a, R]`，在标准环面上绕洞 n 圈、穿洞 k 圈；互素时闭合成 (n,k) 环面纽结/链环。物理上，**轴对称磁场的磁通面上确实会这样绕行**：若环向场与极向场同时存在，磁力线在环面上的转数比 `ι/2π` 为有理数 p/q 时闭合成 (q,p) 环面纽结，无理数时在环面上稠密覆盖。
但本页的 8/8 离散点偶极场并不是轴对称环面场：实测积分曲线是终止于磁极的开放/近闭合弧，不能把它们直接称为标准环面纽结。若要做参考层，应当画一个**独立标注的几何对照 torus**，而不是声称它是 `physics.fieldAt` 的积分结果。

Möbius 环带也不是“另一种环面纽结”：它是一条闭合中心线（可以是圆周，也可以是 (n,k) 纽结）上一个宽度的带状面，沿一周累计奇数个半扭转（最简半扭转 π）；扭转必须沿周连续累积，**不存在必须在某一点突然翻转的局域接头**。标准环面本身可定向，不能在标准环面“表面上”嵌入一个 Möbius 带；半扭带必须离开环面表面（在三维空间里），其边界是一条覆盖中心线两圈的单一闭合线。若未来加到页面，应作为 `几何对照层：非 B 场 / 非受力面`，默认关闭，不与真实场线混名。

## 二、假说自激：唯象“引擎”，不是 Kryon 公式的推导

### 先说边界（必读）

老师给的两段元宝回答本身标注为 **“教学编译，不是 Kryon 给的工程方程”**。其中相关式子是：

- `|ψ⟩=(|q,+⟩+e^{iφ}|q̄,−⟩)/√2`；`ψ̄=CPT·ψ(−z,t+δt)`；`⟨Ô⟩ε=χε+O(ε³)`，`ΔF=−½χε²`；
- `W_out=½χε²`，**`W_reset≥½χε²`，`∮W≤0`**；
- `W_N=Nw₀+(J/2)N(N−1)⟨σ⟩²`，`⟨σ⟩=tanh(μB_g/k_BT_g)`，`Δ_unseen=(J/2)N(N−1)⟨σ⟩²`。

这些式子里的 `Δ_unseen` 是极化/自旋交叉**相互作用能**，不是可对外净输出的自由能；守恒条款自己写明还账 ≥ 输出、闭合循环净功 ≤0。**没有一条给出可与转子运动方程 `Iθ̈=Q(θ)−cθ̇+…` 耦合、持续注入正功率的额外项。** 所以不能把本页的“自激”说成从 Kryon/元宝材料推导出的物理漏洞；那只会是再编一个项。本页把未知项公开标成 **人为唯象假设**，单列 W隐，不声称真实永动。

### v2.7–v2.8 实际采用的唯象公式（全部在页面“模型与假设”中列出）

结构耦合因子（`12×16×16=3072` 点全3D网格，30mm软化压掉单点自场尖峰）：

```
B_rms(θ₀) = sqrt( mean_grid( Bx²+By²+Bz² ) )
G结构 = ( B_rms(θ₀) / B_rms,ref )²
```

`ref` 是页面首次 reset 的默认结构（8/8、全180°、Br1.30T、Δx28mm、θ₀22.5°）→ 默认 `G结构=1`。Δx、数量、Br、相位、θ₀ 改变并 reset 时重算；转动过程中 G 固定为该次初值，所以不会随 θ 抖动。默认实测 `B_rms≈2.80mT`。

假说隐源功率与正则化恒功率扭矩曲线：

```
P隐 = P₀ × G结构
τ隐 = P隐 · (ω+ω_b) / [ (ω+ω_b)² + ω_k² ]，  ω_b=ω_k=0.10 rad/s
Iᵣ θ̈ = Q(θ) − cθ̇ + τext + τ隐
W隐 += τ隐·ω·dt
E − E0 = W外 + W隐 − Q热 + 数值残差
```

- `P₀` 默认 **68mW**（可调0–250mW），`c=12mN·m·s/rad`；τ曲线低速段供能、高速段限扭（类似恒功率源），静止时 τ隐>0 能自启动，**与阻尼 c 平衡给唯一稳定怠速**。它不是从 Kryon 文本推导，也没有可证伪的新物理预言。
- 改结构会重算 `G`：默认 `Δx=28mm → G=1, P隐68mW, 预估怠速22.24rpm`。QA 实测：`Δx=10mm → G0.294, P隐20.00mW, 怠速11.83rpm`；`60mm → G2.067, P隐140.59mW, 怠速32.20rpm`；`90mm → G2.424, 怠速34.90rpm`；`120mm → G2.513, 怠速35.55rpm`；`160mm → G2.519, 怠速35.59rpm`。**Δx、Br、数量、相位、θ₀ 一起通过实测三维场能量指标决定怠速**（不是固定τ/c）。
- 拨一下（+22rpm）再跑60s：从44.2402rpm回到22.2402rpm（与稳态一致）；默认30s从0自启动到22.240186rpm，无保护停机，`minRpm` 第一步0.05rpm，`W隐=1946.758mJ`、`Q热=1859.980mJ`、E=86.787mJ、残差+8.14µJ。`c=0` 时无粘滞稳态，会到保护限速。`hypPower=0` 或关闭假说即回到标准守恒模型（默认对称结构下 Q≈0、静止）。
- 四套一键方案仍强制 `hypothesisMode=false` 并锁定8/8全180°、Br1.30T、**Δx28mm**。

## 三、默认参数与交互

- 打开默认：8/8、`alt-radial`、对望8对全180°、θ₀=22.5°、Br1.30T、**Δx=28mm**（滑块 `min10 max160 step1`）、`damping=12mN·m·s/rad`、`drive=0`、`initialRpm=0`、`simSpeed=1`、`hypothesisMode=true`、`hypPower=68mW`、`showField3D=false`、`showLocalLines=true,showGlobalLines=true,showFieldProbes=true,fieldLineDensity=1,fieldProbeSpeed=1`、`showFieldShells=true`。
- **≥1600px 宽屏三列**：3D场景左列；中部 `.field-dock`（宽度 `clamp(392px,24vw,466px)`）只放云图卡；右列 `.panel` 参数面板同排并列，启动时默认展开（`mqWide`→`setPanel(true)`），`收起参数`/`×`/`Esc` 收起后 `.field-dock` 回右侧。QA 1920×1000 实测：HUD右缘744 < 云图卡x966.4 < 参数面板x1443.2（各宽460.8），无重叠；`view.P=952`，3D视宽968。右上侧按钮 `收起参数/参数面板` 在宽屏打开时位于三列之间左侧。
- **1181–1599px**：照旧两列，云图在右，参数抽屉点击后浮在云图上；≤1180px隐藏云图卡，抽屉带 scrim。参数抽屉在桌面/手机都由 `#panelToggle` 开合，`aria-expanded`/`inert` 同步。
- 四套一键方案点击后仍然各跑：①c0 τ0 rpm22 → 60s恒22rpm；②c0 τ0 rpm0.5 → 30s恒0.5rpm；③c0.5mN·m·s/rad rpm80 → 120s从80降到12.2683rpm；④c5、τext10mN·m → 60s稳态19.097rpm、W外1072.02mJ。前两套是理想无耗散条件，不是永动机。

## 四、QA（2026-12-17，Chrome159 headless / WARP；全部从构建产物复跑）

| 检查 | 结果 |
|---|---|
| `tools/qa.mjs` | 退出0，page/console/log error **0/0/0**；1440默认 FPS **20**、三角面 **151,110**；真实鼠标点 `#showArrows` 后 `checked=true`、面板 `checkVisibility()=true`；1440默认抽屉 `open=false,inert=true`；**1920宽屏** `panelOpen=true,inert=false`，HUD右缘744<云图卡966.4<参数面板1443.2，无重叠，`view.P=952`；收起后云图卡回x1443.2，`view.P=493`，重开恢复；手机抽屉可开合 |
| 图层独立断言 | 2D：关闭等值线/转子投影/定子投影三者的 canvas 摘要值分别与默认不同，恢复后摘要回到默认值；`fieldStats.contours` 5↔0、`statorProjection/rotorProjection` 跟随。3D：默认场线 **80** 条（局部64+全局16）、采样点1,540、探针 **40**；局部关闭→显示16条，全局关闭→64条，探针关闭→0；密度0.5×→**40条/20探针**，1.5×→**120条/60探针**；流速输出从1.0×→2.0×→1.0× |
| 等磁密面 | 默认 **2** 层、三角面约 **35,704**、iso≈7.49/24.50mT、3D网格24×36×36；关闭/打开时 mesh count/visible 正确 |
| 假说30s账本 | finalRpm **22.240186**（hypIdleRpm同值）、W隐**1946.7583mJ**、Q热**1859.9796mJ**、残差**+8.14µJ**；键后44.24→22.24rpm；耦合因子表见上 |
| 四联对照 | `report.gapCompare` 四格 G/P隐/怠速与图卡实时读数一致：10mm **0.29408/19.998mW/11.825rpm**；28mm **1/68mW/22.24rpm**；60mm **2.06747/140.588mW/32.198rpm**；160mm **2.51908/171.297mW/35.592rpm**。`tools/gap_compare.py` 合成1990×1080对照图，并给实时读数框加金色描边 |
| `static_check.py` | **6/6 PASS**；845,466 B 单文件，无外部资源 |
| `browser_probe.js` 桌面 | **6/6 PASS**：0运行期错误、WebGL2、3canvas、画面非空、无横向溢出、截图 |
| `browser_probe.js` 手机390×844 DPR3 | **7/7 PASS**（手机视口生效） |
| `tools/pixel_check.py` | **19张全 PASS**；lumStd 48.51–99.41，非背景38.58–99.07%，独特色7,458–33,590 |

复算入口：`window.__rotorLab.getTelemetry()` 返回 `hypG/hypRms_T/hypPower_mW/hypIdleRpm/hypWork_mJ` 与残差；`window.__rotorLab.fieldViz` 暴露 `fieldLineStats/fieldLineGroup/fieldShellStats/fieldParticleMesh`（只读查看用）。`getTelemetry().residual_uJ` 为 `E−E0−W外−W隐+Q热`。

## 文件 / 重跑

```
magnet-motor-lab/
├─ index.html                交付单文件（845,466 B；SHA-256 33389240…6e16a1）
├─ index.sha256
├─ build.mjs                 src/ + vendor/three.min.js → index.html
├─ src/template.html         v2.8：2D图层/3D场线独立checkbox、密度/流速slider、图卡右上实时G/P隐/怠速
├─ src/styles.css            ≥1600px三列并排（云图居中、参数右列）；窄屏抽屉；独立图层/滑杆样式
├─ src/app.js                宽屏三列/HUD预留；独立图层绘制与种子密度；3D场线三层控制；探针流速
├─ vendor/three.min.js       r160
├─ tools/qa.mjs              1440+1920宽屏、独立图层摘要、密度/流速、Δx四联实拍、真实点击/手机
├─ tools/gap_compare.py      读QA报告+4张实拍 → screenshots/gap-compare-4panel.png
├─ tools/pixel_check.py
├─ screenshots/              19张v2.8截图（含1920三列、Δx四联及单帧、独立图层/参数面板、假说控制、四方案）+qa/pixel报告
└─ _check/                  static_report + desktop/mobile browser_probe（已去除本地绝对路径）
```

```powershell
node build.mjs
node tools/qa.mjs
python tools/gap_compare.py
python tools/pixel_check.py
python <web3d-validate>/static_check.py --page index.html --json
node <web3d-validate>/browser_probe.js --page index.html --out _check/desktop --settle 5000
node <web3d-validate>/browser_probe.js --page index.html --out _check/mobile --mobile 390x844 --mobile-dsf 3 --settle 5000
```

研究参考材料未纳入本仓库；`_scratch`、QA 运行日志与 Chrome 配置目录都只留在本地且被 `.gitignore` 排除。单文件无外部网络依赖。

## 下一步能给老师的增量（预判）

1. 若老师要“环面纽结/Möbius”视觉：新增默认关闭、强标注的**几何参考层**，可选 (2,3)/(2,5)/(3,4)，显示带半扭的紫色环带并验证边界单环；绝不把它当作本页偶极场的积分 B 线。
2. 对实际 8/8 点偶极场做**环向傅里叶分解**：报告 m=0 轴对称分量与 m=8 离散分量、环向/极向能流比，判断是否存在近有理转数的闭合全局流线。
3. 给 Δx 四联加浏览器可点缩略图/滑杆对照并把 `G结构→P隐→怠速` 的当前值导出 CSV，便于老师改参数做实验记录。

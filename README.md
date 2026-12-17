# 夹心磁转子 · 3D 场线 / 等磁密包络面交互仿真台（v2.7）

**打开 [`index.html`](./index.html)**（单文件 **836,551 B**；three.js r160 / CSS / JS 全内嵌；离线运行）。

![v2.7 默认界面：左列 3D 全局场线/局部场线/等磁密包络面，右列为独立 2D |B| 云图，参数面板默认收起](screenshots/desktop-1440.png)

v2.7 把界面改为 **3D 动图左列 + 独立的 2D `|B|` 云图右列**；参数控制移入默认收起的 `参数面板` 抽屉（点击打开，`Esc`/`×`/再次点击收起）。点击「显示磁矩箭头」曾导致面板黑屏的根因（隐藏 checkbox 的绝对定位参照了 `overflow:hidden` 的面板，聚焦时把整面板滚动出视口）已修：`.switch` 现在是 `position:relative` 的定位容器。QA 用真实 CDP 鼠标点击该开关验证面板保持打开、`checkVisibility()===true`、正文不位移。

## 一、v2.7 的 3D 场：完整场线，不再只是 2D 切片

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
- 默认场显示：`showFieldLines=true, showFieldShells=true, showField3D=false`；`showFieldLines` 关闭时探针随组隐藏。

### 中间“花纹”是什么

右图中间的花纹**不是手画的图标，也不是“涌现的磁粒子”**。默认切片 `x=+14.0mm` 正好是右外层磁体所在面，也是距中面转子偶极子 14mm 的平面；中心区 0.18–14mT 的 `|B|` 由 8 枚交替径向转子偶极场主导，`fieldAt` 直接求值后，`marching squares` 在 5 个归一化对数阈值上画等值线，叠加转子/定子磁体的透明投影轮廓，就自然出现 8 瓣玫瑰花形。`Δx=28` 时这个尺度尤其明显；改变 `Δx`、转子角 θ 或切面，花纹会移动/变形。它是**模型的几何-场分布可视化**，不是实验现象，也不是新物理。

## 二、假说自激：唯象“引擎”，不是 Kryon 公式的推导

### 先说边界（必读）

老师给的两段元宝回答本身标注为 **“教学编译，不是 Kryon 给的工程方程”**。其中相关式子是：

- `|ψ⟩=(|q,+⟩+e^{iφ}|q̄,−⟩)/√2`；`ψ̄=CPT·ψ(−z,t+δt)`；`⟨Ô⟩ε=χε+O(ε³)`，`ΔF=−½χε²`；
- `W_out=½χε²`，**`W_reset≥½χε²`，`∮W≤0`**；
- `W_N=Nw₀+(J/2)N(N−1)⟨σ⟩²`，`⟨σ⟩=tanh(μB_g/k_BT_g)`，`Δ_unseen=(J/2)N(N−1)⟨σ⟩²`。

这些式子里的 `Δ_unseen` 是极化/自旋交叉**相互作用能**，不是可对外净输出的自由能；守恒条款自己写明还账 ≥ 输出、闭合循环净功 ≤0。**没有一条给出可与转子运动方程 `Iθ̈=Q(θ)−cθ̇+…` 耦合、持续注入正功率的额外项。** 所以不能把本页的“自激”说成从 Kryon/元宝材料推导出的物理漏洞；那只会是再编一个项。本页把未知项公开标成 **人为唯象假设**，单列 W隐，不声称真实永动。

### v2.7 实际采用的唯象公式（全部在页面“模型与假设”中列出）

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

- 打开默认：8/8、`alt-radial`、对望8对全180°、θ₀=22.5°、Br1.30T、**Δx=28mm**（滑块 `min10 max160 step1`）、`damping=12mN·m·s/rad`、`drive=0`、`initialRpm=0`、`simSpeed=1`、`hypothesisMode=true`、`hypPower=68mW`、`showField3D=false, showFieldLines=true, showFieldShells=true`。
- 左列：3D场景；相机为右列让位固定预留约498px（`updateProjection` 用 `#fieldDock` 真实矩形）；HUD在左下。
- 右列：独立 `.field-dock`（466px）只放磁感应云图卡片；参数抽屉 `#panel` 同一位置滑入并覆盖，收起后恢复云图。`.field-dock` 在≤1180px隐藏；参数抽屉在桌面/手机都由 `#panelToggle` 开合，`aria-expanded`/`inert`同步，手机有 scrim。
- 四套一键方案点击后仍然各跑：①c0 τ0 rpm22 → 60s恒22rpm；②c0 τ0 rpm0.5 → 30s恒0.5rpm；③c0.5mN·m·s/rad rpm80 → 120s从80降到12.2683rpm；④c5、τext10mN·m → 60s稳态19.097rpm、W外1072.02mJ。前两套是理想无耗散条件，不是永动机。

## 四、QA（2026-12-17，Chrome159 headless / WARP；全部从构建产物复跑）

| 检查 | 结果 |
|---|---|
| `tools/qa.mjs` | 退出0，page/console/log error **0/0/0**；默认 FPS **20**、三角面 **152,206**、sim t=0.70s；真实鼠标点 `#showArrows` 后 `checked=true`、面板 `checkVisibility()=true`、正文高度742.5px；默认抽屉 `open=false,inert=true`；手机抽屉同样可开合 |
| 3D场断言 | 默认场线 **80** 条（局部64 + 全局16）、采样点1,544、探针 **40**；等磁密面 **2** 层、三角面 **36,240**、iso≈7.44/24.34mT、3D网格24×36×36；关闭/打开开关时 mesh count/visible 正确 |
| 假说30s账本 | finalRpm **22.240186**（hypIdleRpm同值）、W隐**1946.7583mJ**、Q热**1859.9796mJ**、残差**+8.14µJ**；键后44.24→22.24rpm；耦合因子表见上 |
| `static_check.py` | **6/6 PASS**；836,551 B 单文件，无外部资源 |
| `browser_probe.js` 桌面 | **6/6 PASS**：0运行期错误、WebGL2、3canvas、画面非空、无横向溢出、截图 |
| `browser_probe.js` 手机390×844 DPR3 | **7/7 PASS**（手机视口生效） |
| `tools/pixel_check.py` | **13张全 PASS**；lumStd 48.66–99.18，非背景38.64–97.34%，独特色7,530–26,909 |

复算入口：`window.__rotorLab.getTelemetry()` 返回 `hypG/hypRms_T/hypPower_mW/hypIdleRpm/hypWork_mJ` 与残差；`window.__rotorLab.fieldViz` 暴露 `fieldLineStats/fieldLineGroup/fieldShellStats/fieldParticleMesh`（只读查看用）。`getTelemetry().residual_uJ` 为 `E−E0−W外−W隐+Q热`。

## 文件 / 重跑

```
magnet-motor-lab/
├─ index.html                交付单文件（836,551 B；SHA-256 8f9fd9cf…7ccd636）
├─ index.sha256
├─ build.mjs                 src/ + vendor/three.min.js → index.html
├─ src/template.html         v2.7：独立 field-dock、参数抽屉、Δx28 step1、假说自激/边界说明
├─ src/styles.css            收起式 panel、field-dock、.switch position:relative 修复、hyp-readout
├─ src/app.js                3D全局/局部场线+探针+等磁密面；结构耦合G；正则化恒功率τ隐/W隐
├─ vendor/three.min.js       r160
├─ tools/qa.mjs              真实点击/抽屉/场线/包络面/假说G与键后回归/四方案/手机
├─ tools/pixel_check.py
├─ screenshots/              13张v2.7截图（默认、包络面、参数面板、假说控制、四方案、gap10、mixed等）+qa/pixel报告
└─ _check/                  static_report + desktop/mobile browser_probe（已去除本地绝对路径）
```

```powershell
node build.mjs
node tools/qa.mjs
python tools/pixel_check.py
python <web3d-validate>/static_check.py --page index.html --json
node <web3d-validate>/browser_probe.js --page index.html --out _check/desktop --settle 5000
node <web3d-validate>/browser_probe.js --page index.html --out _check/mobile --mobile 390x844 --mobile-dsf 3 --settle 5000
```

研究参考材料未纳入本仓库；`_scratch`、QA 运行日志与 Chrome 配置目录都只留在本地且被 `.gitignore` 排除。单文件无外部网络依赖。

## 下一步能给老师的增量（预判）

1. 把右列场图中心的“转子偶极等值线 / 转子磁体投影 / 定子磁体投影”做成三个可勾选图例，避免把花纹误当新现象。
2. 将 Δx=28mm 与10/60/160mm做成 2×2 并排截图，在右上角图卡直接写 G、P隐、预估怠速，用一屏看清结构→怠速关系。
3. 给全局场线加“同时显示 N/S 种子/双向箭头”和场线密度滑杆（8/16/24种子），避免高场时视觉拥挤。

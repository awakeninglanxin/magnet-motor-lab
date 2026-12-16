# 夹心磁转子 · 3D/2D 磁场交互仿真台（v2.6 · 假说模式默认开启）

**打开 [`index.html`](./index.html)**（单文件 811,957 B；three.js r160 / CSS / JS 全内嵌；离线运行）。

![v2.6 默认界面：假说模式开启，隐源做功 W隐 单独入账](screenshots/desktop-1440.png)

v2.6 按老师要求新增 **「假说模式」** 并**默认开启**，默认阻尼保持 **c=12 mN·m·s/rad > 0**。页面默认因此会从静止加速并稳定转动；但这不是永磁体或「多维取能」被验证——它是**人为假设的隐源扭矩 τ隐**在供能，界面、HUD、图例与能量账本都把它单独标出并记账。下文第五节说明为何不能把它叫作真实物理漏洞。

## 一、先说诚实结论：没有找到可当作“真实物理漏洞”的耦合

我读了老师给的三个研究参考文件，以及审计页直接引用的归档对话（这些第三方参考材料**不随本仓库分发**，仅列结论出处）：

- 《Kryon_Bashar磁动机_诚实审计.html》§02：静态磁势闭路净功 `∮τdθ=−∮dU=0`；不可定向双覆盖只把结算周期 2π→4π，`W4π=0`；Earnshaw 禁止被动翻极门；翻转能垒要付磁晶各向异性能；结论是“**拓扑能改相位，不能改账本**”。
- 《双缝干涉、涡旋穿缝与磁场耦合.pdf》第4页式(11)–(13)：单值势能下磁功 `Wm=U(θi)−U(θf)`，闭合循环为0；周期稳态 `Pout≤Pin`。第5页双四面体八个径向偶极子在中心逐项抵消，`Bc=0`，改转速/相位不增强。PDF也明确：额外维/零点能等主张需要可测外能流或内部储能消耗。
- 《Kryon磁动机原理原版传导版本汇总.md》：原版传导从未给出图纸、尺寸、气隙、角间距、磁极朝向、相位或功率；文本自身还互相矛盾（先说需巨大启动能量，后说零燃料永转）。
- 同目录归档对话《元宝对话全文_Kryon_Bashar磁动机.md》第385–532行：唯一较正式的尝试是把磁当额外维标量场的探针 `ℒ ⊃ −¼ B_F(φ)FμνFμν`，属宇宙学尺度的可证伪安萨兹；归档自己明确写“**本模型不预言任何桌面磁机能输出净功，基态被动性 no-go 依然成立**”。这条通道也没有给出可接到转子上的耦合项或能量数值。

**所以：现有可靠物理 + 这些资料没有提供“从多维宇宙取多余能量”的可计算机制。** 我不能声称找到了真实漏洞，也不把下面的人为扭矩叫物理成果。若要让它成为物理，至少需要：一个明确拉氏量耦合、额外自由度的边界/初态条件、能量通量守恒式、独立可复现的异常功率测量。当前一个都没有。

## 二、v2.6「假说模式」：人为隐源、默认开启、透明记账

「03 动力学」底部新增粉色 **HYPOTHESIS · NON-STANDARD PHYSICS** 卡片（默认开）：

```
τ隐 = hypothesisMode ? hypTorque : 0
Iᵣ θ̈ = Q(θ) − c θ̇ + τext + τ隐
E − E0 = W外 + W隐 − Q热 + 数值残差
W隐 += τ隐·ω·dt
```

- 默认：`hypothesisMode=true`，`hypTorque=+28 mN·m`，`c=12 mN·m·s/rad`，`τext=0`，`ω0=0`，结构8/8、对望180°。无磁力矩时解析解 `ω(t)=τ隐/c·(1−e^(−ct/Iᵣ))`；`Iᵣ/c=2.667s`，稳态 `τ隐/c=2.333 rad/s≈22.2817 rpm`。**若关掉假说开关或把 τ隐 调0，这个转动立即消失**（默认对称下变回静止）。
- 可调 τ隐 0–200 mN·m（step1）；开关可关；c、τext、ω0仍可独立调。颜色：图例粉色曲线 `假说隐源 W隐`；HUD脚注 `假说隐源 W隐 … mJ`；HUD状态橙色「假说模式 · 隐源 τ隐供能中」；品牌先验提示改为“默认假说隐源是人为假设项，不是永磁免费能”；粉色卡片明写“不是已验证的多维取能，也不是从 Kryon 文件推出的真实漏洞”。
- **四套固定结构方案会自动关闭假说模式**（`applyTunePlan` 硬设 `hypothesisMode=false`），以保持它们各自的理想/有阻尼/外驱边界：方案①/② c=0 恒速；③微阻尼有限滑行；④c=5、τext=10mN·m外驱稳速19.1rpm。
- 默认 QA（点击假说关闭前的后台手动复算，30s/60k步）：ω从0→**22.28140 rpm**（理论稳态22.28169），10.15075圈；`W隐=1785.7964 mJ`，`Q热=1698.6957 mJ`，最终机械能`87.1088 mJ`，`W外=0`，初始势能≈1.6e-15 mJ，残差+8.17µJ。`W隐=Q热+ΔE`，说明能量确实来自这条人为源项，并非额外产生。
- 默认页面加载约1s时 HUD 实测：sim t≈0.95s、rpm≈6.68、`W隐≈9.84 mJ`（正在从静止加速）。默认截图 `desktop-1440.png` 与假说卡片截图 `desktop-1440-hypothesis-control.png`。

## 三、四套一键方案（v2.5；全部锁定8/8与全180°，不使用假说模式）

| 方案 | 设置 | 实测（手动步进） |
|---|---|---|
| ① 无耗散·标准拨动 | c=0、τext=0、ω₀=22 rpm | 60s：始终22.000rpm，22圈，E84.922mJ |
| ② 极小扰动·恒速 | c=0、τext=0、ω₀=0.5 rpm | 30s：始终0.500rpm，0.25圈 |
| ③ 微阻尼·长滑行 | c=0.5mN·m·s/rad、τext=0、ω₀=80 rpm | 120s：80→12.268rpm，72.25圈；热耗1096.53mJ，**有限时长** |
| ④ 外驱稳速·19.1rpm | c=5mN·m·s/rad、τext=+10mN·m、ω₀=0 | 60s→19.09697rpm；热耗1008.03mJ、W外1072.02mJ，**持续外驱供能** |

所有四套：`statorCount=8, rotorCount=8, alt-radial, globalPhaseDeg=180, pairPhasesDeg=[180×8], phaseDeg=22.5°, br=1.3T, gapMm=120`；实测势能峰谷ΔU≈2.124e-14 mJ、最大|Q|≈4.126e-10 mN·m，即磁力矩≈0。面板体上方暖金卡「一键调优·4套方案」一点应用/重置/开始；底部金色「✦ 理想匀速」是方案①快捷键。全180°反相对称下磁力矩≈0，因此方案①/②恒速只是惯性，方案④才是持续外驱。

## 四、保留的场图与结构（v2.2–v2.4）

- 两列：左列3D夹心磁转子+3D场矢量（132采样取64箭头，可关）；右列顶部2D`|B|`云图（160×160，mT对数色标3.2数量级，5条等值线，磁体投影；切面右外层/中面/左外层，默认右外层+60mm最大265.710mT；中面119.458mT）。解析点偶极叠加、非有限元；14/18mm软化只用于显示，不进U/Q。
- 可调：外圈每层/转子各4–16（含奇数step1）、统一与逐对/单对相位0–360°、θ₀0–90°、Br0.3–1.8T、Δx10–160mm、阻尼0–40（默认12）、外驱±400mN·m、初始拨动0–80rpm、仿真速度、磁矩箭头。
- 默认几何8/8，τ0，damping12，ω0=0。关闭假说模式后默认静止；开假说后默认以τ隐28加速到约22.28rpm（未计入任何磁力矩，Q≈0）。
- 场图求值 `B=Σ μ0/4πr³[3(m·r̂)r̂−m]` 与能量模型独立于假说扭矩；假说只进运动方程外力项与W隐账本，不伪造磁场。

## 五、QA（2026-12-16，Chrome159 headless / WARP）

| 检查 | 结果 |
|---|---|
| `static_check.py` | **6/6 PASS**（811,957 B 单文件） |
| `browser_probe.js` 桌面 | **6/6 PASS**：0错误/WebGL2/3canvas/画面非空/无溢出/截图 |
| `browser_probe.js` 手机390×844 DPR3 | **7/7 PASS**：含手机视口生效；默认假说模式在手机截图同样开启 |
| `tools/qa.mjs` | **0** page/console/log error；假说默认值/30s能量账本 + 四方案回归 + 旧回归全部通过 |
| `tools/pixel_check.py` | **11张全 PASS**：lumStd 74.95–99.89，独特色9,594–21,488，非背景39.87–97.35% |

**v2.6 新断言**：初始 `hypothesisMode=true, hypTorque_mNm=28, damping=0.012`；30s结果见上；关闭 checkbox→`hypothesisMode=false`；四套方案 params `hypothesisMode=false`，且各自长跑结果与v2.5一致。旧回测（初始拨动22rpm、反相初始E≈0、全0°同相32.4451mJ/126.673mN·m、单对相位、奇数8→9→26粒子/144对、Δx10、场图默认265.710mT、11张截图等）均通过。默认3D三角面72,670，WARP FPS≈20。

**屏幕可读**：`window.__rotorLab.params.hypothesisMode/hypTorque/damping`、`sim.hypWork`、`hist.hyp`、`getTelemetry().hypWork_mJ`、`window.__rotorLab.getTelemetry()`。`hist` 与 `getTelemetry` 都包含W隐；任何时刻 `E−E0−(W外+W隐−Q热)` 即数值残差。

## 文件 / 重跑

```
magnet-motor-lab/
├─ index.html           交付单文件（811,957 B；SHA-256 6b44c17f…f7c58fef）
├─ index.sha256
├─ build.mjs            src/ + vendor/three.min.js → index.html
├─ src/template.html    v2.6：粉色假说卡、默认checkbox checked、W隐图例/脚注、v2.6说明
├─ src/styles.css       hyp-control/hyp-switch、粉色W隐线
├─ src/app.js           hypTorque进physicsStep与W隐账本；statusInfo/updateDriveNote/plans关闭hyp
├─ vendor/three.min.js
├─ tools/qa.mjs         假说30s账本+四方案回归+旧回归
├─ tools/pixel_check.py
├─ screenshots/         默认(假说开)、desktop-1440-hypothesis-control、desktop-1440-tuned(方案①)、desktop-1440-driven(方案④)、arrows、gap10、phase-mixed、reset、short、mobile×2 + JSON
└─ _check/              static_report + desktop/mobile browser_probe
```

`node build.mjs` → `node tools/qa.mjs` → `python tools/pixel_check.py` → 官方 static/browser probe（桌面、手机390×844 DPR3）。单文件无外部网络依赖；无WebGL显示错误层。研究参考材料仅本地存档，未纳入仓库。

# 两段审阅视频 → v3.28.0 实现与验证（2026-12-18）

> 视频原件与逐帧 OCR/人工校对稿归档在 `D:\AAA我的文件\磁动机\视频归档\2026-12-18_磁动机GPT审阅\`：
> `磁动gpt的回复.mp4`（第一段，仓库审计）、`磁动机补充.mp4`（第二段，地磁场补充）、`视频要点与建议清单.md`、`OCR原始_*.txt`、`关键帧_第一段/`、`关键帧_第二段/`。
> 两段视频均为手机端对话录屏、**无语音**：信息全部来自画面 OCR（Windows.Media.Ocr zh-Hans）＋人工逐帧校对，未做语音转写。

本文件是项目侧的「建议 → 实现 → 数值验证 → 边界」总账；参数台账见 [`PARAM_LOG.md`](PARAM_LOG.md)，可复算探针与输出见 [`_check/repro/oc-audit-v328.json`](../_check/repro/oc-audit-v328.json) 与 [`probe_oc_v328_audit.mjs`](../_check/repro/probe_oc_v328_audit.mjs)。逐条公式与源码函数对照见 [`FORMULAS_v328.md`](FORMULAS_v328.md)，v3.28 之后的候选与验收见 [`ROADMAP_v329.md`](ROADMAP_v329.md)。

---

## 0. 两段视频的核心结论（照录要点）

**第一段（对 `awakeninglanxin/magnet-motor-lab` 的审计）**
- OC 当前默认带 **+50 mN·m 外驱**，不是自持：P_ext = τ·ω ≈ 0.419 W，6 s 外功 ≈ 2.51 J，必须单列账本。
- 动力学应统一为 `I·ω̇ = τ_mag + τ_ext − τ_visc − τ_Coulomb − …`；封闭系统 `dE/dt = P_ext − P_loss`。
- 硬性 QA：**外驱 = 0** 的正转/反转/多初角闭环，看是否出现加速。
- 点偶极模型有适用边界，应与有限尺寸/磁荷/等效电流/麦克斯韦应力/有限元对照；间隙与摩擦（机械间隙、接触、库仑、粘滞、涡流、磁滞、轴承）应独立建模。
- 真空零点能 / Casimir 只做数量级审计（100 nm、1 cm²：F≈1.3 mN、U≈43 pJ），循环净取能未被证明；Noether 约束拓扑类提案。
- 多目标优化（E_kick 最小、无外功运行时间最大、转矩脉动最小、损耗最小、温升/应力最小；约束 g_min>0、|ΔE_res|≤ε_E），建议 LHS→敏感度→Pareto→高精度→完整动力学。
- 可证伪实验 A–D；当前**没有任何证据支持自持**。

**第二段（地磁场能否供能的补充）**
- `B_total = B_rotor + B_earth + B_env`；地磁 25–65 µT（默认 50 µT）。
- 数量级：A=1 cm²、50 µT、10 Hz、1 匝 → ε_max≈0.314 µV；1000 匝 → ≈314 µV（开路电压）。
- 地磁非静止（GIC，1989 加拿大停电）；建议独立 **Earth Field 模块 OC-EF**：B 强度/三维方向、转子磁矩、频率、匝数、线圈 R/L、扰动；账本加 E_coil；三组对照 A 地磁+开路 / B 地磁+闭路接负载 / C 屏蔽+闭路接负载；`P_induced = I²R` 必须回溯能量来源与反作用。
- 结论：**地磁可以参与电磁能量交换，但不能证明自持加速**。

---

## 1. 建议 → 实现映射（v3.28.0）

| 编号 | 视频建议 | v3.28.0 实现（界面位置 / API） | 状态 |
|---|---|---|---|
| R1 | 外驱功/功率先审计，账本分账 | OC「v3.28 审计工具」→ `#ocLedgerReadout`（实时）：P_ext=τ·ω、W_ext、K_rotor/K_环/U、U_earth、E_coil、热分项 visc/coulomb/eddy/coil、W_env、|res| | 已实现 |
| R2 | 统一动力学 + 库仑等独立损耗 | `physicsStep`：`Iω̇=τ_mag+τ_earth−c_rω−τ_c·sgn(ω)−k_eω+τ_ext+τ_coil`；新增 `ocRotorCoulomb`、`ocRotorEddy`（默认 0，不改旧基线）；`sim.heatVisc/heatCoulomb/heatEddy/heatCoil` 分项 | 已实现（磁滞、径向滑动/倾斜未建模，见 §5） |
| R3 | 硬性 QA：外驱=0 正/反/多初角闭环 | 「运行零外驱闭环审计（实验A：16组×0.8s）」按钮 `#btnOcZeroDriveAudit`：θ₀∈{0,45,…,315}° × ω₀=±80 rpm，τ_ext 强制 0；输出末速/初速比、是否反向、热、残差、CSV | 已实现 |
| R4 | 点偶极适用边界：多模型对照 | 「有限尺寸对照」`#btnOcFiniteAudit`：每枚磁体沿磁化轴等分 n 段（默认 4，1–16 可调）子偶极，总磁矩不变；D48 段长 12.7 mm、R834DIA 沿磁矩轴 12.7 mm；360 个 θ 对比 τ(θ)、RMS 差、闭合积分 ∮τdθ | 已实现（一阶分段近似，非 FEM/BEM） |
| R5 | 涡流/磁滞/间隙/轴承 | 涡流 `k_e·ω` 已入动力学与热分项；磁滞历史依赖、孔-杆径向滑动/倾斜/碰撞未建模，界面与文档明确标注 | 部分实现 |
| R6 | 零点能 / Casimir 数量级审计 | 「候选机制数量级审计」`#btnOcCasimirAudit`：实时算 `F_C=π²ħcA/(240d⁴)`、`U_C=π²ħcA/(720d³)`（d、A 可调），与 E_kick(80 rpm)=½I_rω² 对比；零点能/拓扑仅给边界说明 | 已实现（审计层，无此类引擎项） |
| R7 | 多目标优化 | `#ocObjectiveReadout` 实时 5 项：E_kick、无外功运行（以实验A统计为准）、转矩脉动峰峰/RMS、损耗功率与累计热、温升/应力（明确未建模型，不给假精度） | 部分实现（指标层；未做 LHS/Pareto 全局优化器） |
| R8 | 可证伪实验 A–D | A=零外驱闭环（R3）；B=OC-EF 三组对照（E4）；C=有限尺寸（R4）；D=Casimir/拓扑数量级（R6） | 部分实现（B 已补为 A/B/C 三组，见 §3） |
| E1 | 独立 Earth Field 模块 OC-EF | 面板 details `#ocEfDetails`（默认关闭）：`ocEfOn`、`ocEfShield`、`ocEfBearthUT`(25–65)、`ocEfInclDeg`(−90..90)、`ocEfDeclDeg`、`ocEfTurns`(1–1000)、`ocEfAreaCm2`、`ocEfRcoil`、`ocEfLcoilMh`、`ocEfRload`、`ocEfCoilMode`(open/load)、`ocEfDistUT`、`ocEfDistHz` | 已实现 |
| E2 | 数量级估算 ε=2πfNBA、P=I²R | `#ocEfReadout` 实时：地磁矢量 B=(Bx,By,Bz)、Φ_max=NBA、ε_peak/rms、I_rms=ε_rms/√(R²+(2πfL)²)、P_load、P_coil、τ_back=P/ω、转子力矩上限 Σ|m×B| | 已实现 |
| E3 | 账本加入 E_coil / U_earth | `ledgerEnergy()`：`total=E_mech+U_earth+½LI²`；`residual=total−(E0+W_ext+W_hyp+W_env−Q)`；关闭 OC-EF 时与旧账本逐位一致 | 已实现 |
| E4 | 三组对照 A/B/C | 「运行 OC-EF 三组对照 A/B/C（12次×0.6s）」`#btnOcEfRun`：A 地磁+开路、B 地磁+闭路负载、C 屏蔽+闭路负载，各 4 初相位；输出末速、I_max、负载/线圈焦耳、能量对账与判据文本，CSV | 已实现 |
| E5 | 环境时变扰动 / GIC | `ocEfDistUT`、`ocEfDistHz`：B_ac(t)=A·sin(2πft)·ŷ；偶极 Σm·dB/dt 与线圈 −I·dΨ_exp/dt 两路**单列为外部输入 W_env**，不计为自持 | 已实现 |

---

## 2. OC-EF 模型（与源码一一对应）

所有量在国际单位制下计算（`src/app.js` 物理段）：

| 量 | 公式/实现 |
|---|---|
| 地磁矢量 | 倾角 I（自水平面）、偏角 D（自 +y 向 +z）：`Bx=−B·sinI`（竖直）、`By=B·cosI·cosD`、`Bz=B·cosI·sinD`；扰动叠加在 `By`：`+A·sin(2πf·t)`；屏蔽/关闭 → 0 |
| 偶极势能 | `U_earth = −Σ_rotor m_r·(B_y u_y+B_z u_z) − Σ_ring m_s·(B_y cosα + B_z sinα)` |
| 地磁力矩 | 转子 `τ_r=Σ m_r(u_y B_z−u_z B_y)`；环 `τ_j=m_s(cosα_j B_z−sinα_j B_y)`（=−∂U/∂α；数值校验见 §4） |
| 线圈磁链 | 点线圈位于 (0, 0.22 m, 0)、法线 +y（`OC_CONST.efCoilCenterM/Normal`）：`Ψ=N·A·B_n`，B 含全部转子/定子偶极场 + 地磁场 |
| 感应电动势 | `e=−dΨ/dt`（逐步差分 `(Ψ_n−Ψ_{n−1})/h`） |
| 线圈电路 | 开路 I=0；闭路 LR：`I=(I_{n−1}+(h/L)e)/(1+(h/L)(R_c+R_L))`（L=0 退化为 `e/R_tot`）；`E_coil=½LI²`，焦耳热 `I²R_c·h`、`I²R_L·h` 入 `heatCoil` |
| Lenz 反作用 | `τ_coil = I·(dΨ_motion/dt)/ω`（`Ψ_motion=Ψ−N·A·B_ac`）；线圈取走的机械功 `∫τ_coil·ω dt` 累加到 `sim.efMechWork` |
| 环境输入 | `W_env += [Σ m·dB_ac/dt − I·dΨ_exp/dt]·h`（`ocEarthDipoleEnvPower` 返回 ∂U/∂t=−Σm·dB/dt；线圈项为外场对电路做功） |
| 统一账本 | `E_mech=K_rotor+K_rings+U−U_min`；`total=E_mech+U_earth+E_coil`；`residual=total−(E0+W_ext+W_hyp+W_env−Q)` |

数量级自检（80 rpm、50 µT、60° 倾角、1000 匝、1 cm²、R_c=R_L=10 Ω、L=10 mH）：f=1.333 Hz、Φ_max=5.0e−6 Wb·匝、ε_peak=41.9 µV（rms 29.6 µV）、I_rms=1.48 µA、P_load=2.19e−11 W、τ_back=5.24e−12 N·m；地磁对 8 枚转子磁矩的力矩上限 0.166 mN·m（Σ|m×B|）。

---

## 3. 验证结果（均可由 `node _check/repro/probe_oc_v328_audit.mjs` 复算）

> 探针只通过页面 API `window.__rotorLab` 驱动已构建的 `index.html`，不修改源码；输出见 `_check/repro/oc-audit-v328.json`。以下数字为本次构建实测（页面版本 3.28.0）。

| 项 | 实测 | 判读 |
|---|---|---|
| 默认关闭 OC-EF + 库仑/涡流=0 的 6 s 滑行（与 v3.27 逐位一致） | rpm −0.008739、环 [0.06072, 0.02500, 0.04291] rpm、热 43.378974 mJ、E −2.97902 mJ、残差 0.0327 µJ | 旧基线未被动过 |
| 损耗通道（c_r=0.6 mN·m·s/rad, τ_c=0.2 mN·m, k_e=0.05 mN·m·s/rad，0.5 s） | 热 39.4502 mJ = 粘滞 38.2084 + 库仑 0.5093 + 涡流 0.7324；残差 1.24 µJ | 分项加和闭合 |
| 实验A 零外驱闭环 16 组 × 0.8 s | 最大末速/初速比 0.1196（无任何样本 >1.02）、最大 |残差| 2.03 µJ、guard=false | 零外驱下衰减，无自持加速 |
| 实验C 有限尺寸对照（n=4，360 θ） | |τ|max 15.6942→15.6346 mN·m；RMS 差 0.6846 mN·m（相对 RMS 8.35%）；∮τdθ：点偶极 −2.65e−13 J、有限尺寸 −3.00e−13 J | 点偶极近似偏差 ~8% 量级；两者整圈净功均为 0（定子固定保守势） |
| 实验D Casimir 数量级（100 nm, 1 cm²） | F=1.300 mN、U=43.34 pJ；U/E_kick(80 rpm)=1.07e−9 | 数量级远小于机械能；本页无此类引擎项 |
| 静态地磁场力矩 vs 势能梯度（θ=0.7、α=[0.3,−0.4,0.9]） | 三环相对误差 ~1e−10；转子整圈 ∮τ_earth dθ=−3.3e−22 J | 保守场，整圈净功 0 |
| OC-EF 三组对照（A/B/C × 4 初相位，ω₀=80 rpm，0.6 s，τ_ext=0） | 末速：A 15.37810742 / B 15.37810624 / C 15.46714409 rpm；I_max：B 17.56 µA、C 18.19 µA | B 比 A 低 1.18e−6 rpm（Lenz 减速方向正确） |
| 其中 B 的电路收支 | 线圈从转子取走功 6.6584e−10 J = 负载 3.3289e−10 + 线圈焦耳 3.3289e−10 + 末态½LI² 3.77e−14（比值 **1.00003**） | 负载电能来自转子动能，闭合到 3e−5 |
| C−B 势能对账 | 末速差 0.0890 rpm；B 的 U_earth 由 +1.84 µJ 变到 −15.51 µJ（可逆交换 −17.35 µJ）；B 末态机械能比 C 低 10.47 µJ、累计热损比 C 多 27.82 µJ；闭合差 −3.90e−9 J = 可逆交换的 **0.022%** | 静态地磁场只做保守功并微调衰减轨迹相位；屏蔽后反而更快 ⇒ 没有地磁净能量注入 |
| 时变扰动 W_env 入账（A=5 µT、2 Hz、闭路，1 s） | W_env=+7.392 µJ；残差 0.0344 µJ（与无扰动同值 0.033 µJ）；I=2.27e−7 A、负载 3.7e−4 µJ、线圈热 7.4e−4 µJ | 外部时变场对系统做的功单列入账；把 W_env 扣掉后残差回到数值噪声底（A=1/5 µT 的 0.25/0.5/0.75/1 s 采样均与 A=0 重合） |

关键结论（写入页面文案与 CSV 注释，不夸大）：
1. **零外驱闭环**：本点偶极模型 16 组全部衰减，未出现自持加速。
2. **OC-EF**：地磁静态部分只提供 −m·B 保守势（整圈净功 0）；闭路负载确实从转子取能并产生减速反作用（功=负载焦耳热+线圈焦耳+½LI²，比值 1.00003）；带时变扰动时 W_env 单列为外部输入。**模拟里没有「地磁供能」的净通道**。
3. 页面不存在零点能/Casimir 引擎、不存在任何未入账的非保守输入通道（仅 `τ_ext` 与 `W_env` 两处显式外部输入）。

---

## 4. 界面操作路径

1. 顶部「布局」选 **OC MPMM**；打开右侧参数面板。
2. 展开 **「OC-EF 地磁耦合模块（v3.28 …）」**：
   - 勾选「启用 OC-EF 地磁耦合」→ 动力学与账本纳入地磁与线圈；
   - 选「屏蔽/补偿地磁场」→ 实验C；
   - 线圈状态选「闭路接负载」→ 实验B；「开路」→ 实验A 的对照；
   - 「运行 OC-EF 三组对照 A/B/C」「导出OC-EF对照 CSV」（`magnet-motor-lab-oc-ef-abc.csv`）。
3. 展开 **「v3.28 审计工具（视频建议）」**：
   - 实时账本 `#ocLedgerReadout` 与多目标指标 `#ocObjectiveReadout`；
   - 「运行零外驱闭环审计（实验A）」「导出实验A CSV」；
   - 「有限尺寸对照」（`ocFiniteSeg` 可调）与「候选机制数量级审计（Casimir）」。
4. 控制台 API：`window.__rotorLab.ocAudit`（`ledger/ledgerText/objectivesText/zeroDrive/finite/casimir/efDerived/efText/efCompare/...`）；`window.__rotorLab.version === '3.28.0'`。

---

## 5. 边界与未建模项（必须如实告知）

- **磁体模型**仍是点偶极（可加一阶有限尺寸分段）；不是 FEM/BEM，未算磁荷分布/退磁曲线/磁化历史。
- **线圈**是点线圈近似（固定位置、固定法线的单匝等效），未建有限尺寸绕组、分布电容、涡流/邻近效应、线圈对转子的空间分布反力（反作用力矩只作用在转子上，功率按 τ_coil·ω 记账）。
- **地磁场**是均匀静场 + 单一正弦扰动；未含梯度、屏蔽材料的有限磁导、GIC 频率谱、附近电器干扰。
- **机械**：未建磁滞、孔-杆径向滑动/倾斜/碰撞、轴承摩擦、温升（只给累计耗散能 Q，不给温升数值）与应力；库仑/涡流为新增可选通道且默认 0。
- **优化**：只提供 5 项实时指标，未做 LHS/Pareto 全局优化器（R7 部分实现）。
- 任何数值结论只针对本页模型；页面从未声称自持，也不构成装置实测结论。

> 后续：本页数字冻结为 v3.28.0 快照；v3.29 候选（QA 回归固化、一阶温升/退磁、磁滞、环径向滑动、线圈物理化、LHS→Pareto）见 [ROADMAP_v329.md](ROADMAP_v329.md)。

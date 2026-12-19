# v3.29+ 路线图与文档维护计划（持续更新，2026-12-19）

> 依据：两段审阅视频（见 [VIDEO_REVIEW_v328.md](VIDEO_REVIEW_v328.md)）、v3.28 探针实测（`_check/repro/oc-audit-v328.json`）、[ASTRA_6_3_HOMEWORK.md](ASTRA_6_3_HOMEWORK.md) 与当前边界（[FORMULAS_v328.md](FORMULAS_v328.md) §9）。
> 原则不变：**新增物理量默认关闭**、旧基线逐位不变；每项都要有可复算判据；先补「可信度/可验证」，再补「画面/功能」。

---

## 0. 结论先行（本轮怎么改善）

1. **第一优先级已落地：v3.28 实测已固化为主 QA 回归**。`tools/qa.mjs` 现在调用 `tools/qa_oc_v329.mjs`，覆盖 OC-EF、审计工具、状态语义、实验工作流、快照比较与移动端；另有 `tauCoil` 反号和 `W_env` 错账两项运行时阴性对照（见 P0-1）。
2. **公式需要独立文档**：已新增 [FORMULAS_v328.md](FORMULAS_v328.md)（符号→公式→源码函数→实测→边界），因为视频审阅文档是「建议↔实现」台账，不适合当公式手册；后续物理改动必须先改公式文档。
3. **模型上最大的两个空白**（视频 R5 / R7 明说）：温升与退磁/应力模型（多目标第⑤项目前如实留空）、磁滞与环的径向滑动/倾斜自由度。先做“一阶、可关闭、入账”的版本，不追求 FEM。
4. **OC-EF 目前只是点线圈量级演示**：下一步才有意义的是有限绕组/几何电感/负载类型/屏蔽系数与时间序列记录（P1-2），以及把“地磁场不是能源、外部时变场单列”的判据固化到自动测试。
5. **优化器（LHS→敏感度→Pareto）是视频 R7 的未完成项**：等 P0-2 温升/应力有了一阶指标再做，否则目标 5 是空的；实现时用固定随机种子+可复算 CSV，结果不得写成“自持证明”。

---

## 1. 文档现状与维护分工

| 文档 | 角色 | 何时改 |
|---|---|---|
| [FORMULAS_v328.md](FORMULAS_v328.md) | **公式唯一真源**：符号/单位、几何、势能/力矩、积分格式、OC-EF、账本、审计公式、实测、边界 | 每次改 `physicsStep`/`ledgerEnergy`/`ocEarth*`/`ocCoilFlux`/新参数时同步；新版本续写或另起 `FORMULAS_v3xx.md` 并在旧文件顶部加“已由 vX 取代” |
| [VIDEO_REVIEW_v328.md](VIDEO_REVIEW_v328.md) | 视频建议↔实现↔判据的验收台账（v3.28 快照） | 只追加更正/补测，不改写历史；新增建议另记 |
| [PARAM_LOG.md](PARAM_LOG.md) | 参数/状态字段变更台账（`PARAM\|名\|旧→新\|版本\|原因`） | 每次新增/改默认/改语义必加一行；本轮已核对 18 个 v3.28 新参数全覆盖 |
| [OC_MPMM_LAYOUT.md](OC_MPMM_LAYOUT.md) | 图纸来源、几何/自由度/默认高度与衰减实测 | 改几何、自由度（径向/倾斜）、槽位、切片时更新；已附 v3.28 增补 |
| [ASTRA_6_3_HOMEWORK.md](ASTRA_6_3_HOMEWORK.md) | 给接棒代理的正式作业书（v3.27 快照） | **不改原文**；交接新代理时在文首加“v3.28+ 状态附注”（本轮已加） |
| [PROJECT_JOURNEY_v327_RETROSPECTIVE.md](PROJECT_JOURNEY_v327_RETROSPECTIVE.md) | 历程/经验/交接（v3.27 快照） | 冻结；v3.28 起用本文 + VIDEO_REVIEW + FORMULAS 承载，或在下一个里程碑写 v3.29 回顾 |
| [ROADMAP_v329.md](ROADMAP_v329.md) | 本文件：下一版候选与验收判据 | 每完成一项改状态/补实测 |
| [README.md](../README.md) | 版本、字节/SHA、QA 数字、入口、文件树 | 每次发布更新版本号、`index.html` 字节/SHA、QA 表新增一行、文件树 |
| [_check/repro/README.md](../_check/repro/README.md) + `evidence-summary.json` | 探针入口与机器可读证据摘要 | 新探针/证据文件加入说明；`evidence-summary` 随发布更新 |
| [KOILON_HYPOTHESIS_SPEC.md](KOILON_HYPOTHESIS_SPEC.md) | Koilon 假说规格（独立于 OC-EF，不入 B 场/账本） | 只有改假说层才动；不要混入地磁/线圈 |

> 注意：`docs/` 中文文件均为 UTF-8；用工具改后若整段中文变成典型“UTF-8 被按 GBK 解码再存回”的双重编码乱码，需回滚重写（不是显示问题）。

---

## 2. P0：可信度与回归（P0-1 已落地，其余为后续候选）

### P0-1 把 v3.28 探针固化为自动回归（QA golden）——v3.29 已实现
- **实现**：新增 `tools/qa_oc_v329.mjs`，由 `tools/qa.mjs` 真实调用并写入 `report.ocV329`；不是复制物理公式，而是调用 `window.__rotorLab.ocAudit` 与 `workbench`。
- **golden**：6 s coast 的 rpm/三环 rpm/热/总能量/残差、16 组实验 A、有限尺寸 RMS/闭合积分、Casimir、OC-EF 功收支与势能闭合、5 µT/2 Hz 的 `W_env` 均与 `_check/repro/oc-audit-v328.json` 对账；另验损耗分项、guard、状态语义和桌面/移动工作台。
- **工作台回归**：快速实验 A 为 4 组、OC-EF 为 6 组，验证参数在运行前保存、结果与快照一一对应；快照比较、当前遥测、JSON schema 和动态组数文案均有断言。
- **阴性对照已实测**：`tools/qa_negative_control.mjs` 生成两份仅用于测试的临时 HTML。原页通过；反转 `tauCoil` 后 `bSlower=false`、功收支比约 −1.00015；破坏 `W_env` 后残差 14.818 µJ（正常 0.03445 µJ）。报告为 `_check/repro/oc-negative-controls-v329.json`。
- **一键入口**：`pwsh tools/verify_local.ps1` 增加 ocV329 PASS 检查与阴性对照步骤；最终构建/全套验收数字以 `_check/local-verification.json` 和 v3.29 实施文档为准。

### P0-2 一阶温升 / 退磁裕度（补上多目标第⑤项）
- **问题**：`formatOcObjectives` ⑤ 明说“未建热传导/应力模型”，视频 R7 的温升/应力目标目前是空的；`ocLedger` 只给累计 `Q`（mJ）。
- **做法**（默认关闭，保持旧基线）：集总热容模型
  `C_th·dT/dt = P_loss(t) − (T−T_amb)/R_th`，参数 `ocThermalC`（J/K，默认按转子+环质量估算）、`ocThermalR`（K/W）、`ocTAmb=25°C`、`ocTempMax`；
  `Br(T)=Br₀·[1+α_Br·(T−T₀)]`（NdFeB α_Br≈−0.12 %/K，作为可调系数）影响磁矩时需重新 `configure` 或按比例缩放；热储能用 `E_th=C_th·ΔT` 选择计入/不计入账本（建议先只做诊断读数并明确写出“Q 已入账，E_th 为其一部分，不重复计”）。
- **验收**：默认关时与 golden 逐位一致；开启后 6 s coast 的 ΔT 与 `Q/C_th` 量级一致（按 Q=43.38 mJ）；温度读数 ≤0.01 K 级抖动；`PARAM_LOG` 与公式文档同步；多目标第⑤项从“未建模型”改为数值+仍标注“一阶集总、非实测”。
- **涉及**：`src/app.js`（`physicsStep`/`ledgerEnergy`/`formatOcObjectives`/`formatOcLedger`/`syncOcAuditUI`）、`src/template.html`、`FORMULAS`、`PARAM_LOG`、`qa.mjs`。

### P0-3 磁滞损耗通道（视频 R5）
- **做法**：先做“每转损耗映射”的简化模型：`τ_hyst(ω, B_local)` 或每步按有效磁导/矫顽力参数把 `P_hyst = k_h·f·|ΔB|` 入 `heatHyst`；或 Jiles–Atherton 标量简化；默认 `k_h=0`。同时定义不可逆退磁代理判据（温度 + 反向场阈值）只报警不自动改磁矩。
- **验收**：默认关时逐位一致；开启后热分项新增 `heatHyst` 且总账本闭合；`ocAudit.ledger` 输出该分项；边界写明“未做 Preisach 分布/FEM”。
- **涉及**：`src/app.js`、`template.html`、`PARAM_LOG`、`FORMULAS`、`VIDEO_REVIEW`（R5 状态从“部分实现”更新）。

### P0-4 环的径向滑动 / 倾斜自由度（视频 R2/R5；先做一阶）
- **问题**：目前只有 `α_j` 一个广义坐标；图纸净间隙 `0.0098125 world ≈ 0.98125 mm`（槽内孔-杆）明确存在但未积分。
- **做法**：每环加径向位移 `r_j ∈ [0, clearance]`（相对平衡点），受磁势梯度 + 接触/弹簧罚力 + 摩擦；先做 1 维径向、倾斜 `φ_j` 留到后续；`I_eff` 与势能 `U(θ,α,r)` 进入账本，接触摩擦热单列 `heatContact`。默认 `r_j` 锁 0（或 `ocRingRadial=false`）保证旧基线。
- **验收**：锁定时逐位一致；解锁后 `r_j` 不越界限、能量闭合、实验 A 仍无加速；性能不低于当前 FPS 基线（QA 的 FPS 断言）；文档标注“一阶罚函数、非接触力学”。
- **风险**：工作量最大；可先只做文档规格+原型分支。

---

## 3. P1：模型保真度与 OC-EF 物理化

### P1-1 静磁模型升级路线与对照表
- 现状：点偶极 + 分段（`ocFiniteSeg`，默认 4，1–16）。下一步：
  1. 做 `n=1..16` 的收敛扫描（τ(θ) 的 RMS/峰值/∮ 随 n 变化），导出 CSV 与收敛表，写入 `docs/`；避免“n=4 已足够”无证据的说法。
  2. 加“等效磁荷面/等效电流环”离线参考（Python 脚本放 `_check/repro/`，算好采样表或脚本可跑），与分段模型对比；若引入 Maxwell 应力张量对照，需注明只是离线审计，不并入实时动力学（或作为可切换 `ocMagModel`）。
  3. 磁体退磁/温度耦合按 P0-2/P0-3 做；真实 Br、矫顽力、回复线需独立测量参数，界面标“估算”。
- **验收**：收敛表与离线对照表有明确数字与脚本入口；页面默认不变。

### P1-2 拾取线圈物理化（OC-EF 第二阶段）
- 现状：点线圈（固定中心/法线）、固定 `L=10 mH`、`R_c/R_L` 手填；反作用全加在转子。
- 候选改进：
  - 有限绕组：轴向长度/径向厚度/匝数/线径 → 用多个点环叠加算 `Ψ`，用 Wheeler/Nagaoka 或离线数值算 `L`（`ocEfLAuto` 开关；关闭时用手填值保持兼容）；`R_ac(f)` 与集肤修正（可先只显示估算）。
  - 负载类型：`R`、`RC`、`RL`、二极管桥+电容；电流与焦耳/储能分别入账（新增 `E_cap`）。
  - 屏蔽因子 `ocEfShieldFactor ∈ [0,1]` 替代布尔屏蔽（C 组仍取 0 或小值）；三维方向 UI（倾角/偏角已有，加线圈法线方向/离轴位置）。
  - 可视化：线圈线框、磁链/电流方向、P_load/P_coil 实时条；时间序列 CSV（rpm、I、e、Ue、E_coil、Q、residual）。
- **验收**：所有新通道入账且关闭时逐位一致；`efCompare` 的 `ratioWorkB` 仍 ≈1（<1%）；时间序列 CSV 可复算闭合；文档补公式与边界（仍非分布绕组/FEM）。

### P1-3 记录与导出能力（支撑视频 R1/R3 与外部实验）
- 在实验按钮之外增加**连续时间序列记录**（采样间隔可调，写 CSV：t, θ, ω, α_j, ω_j, τ_mag, τ_earth, τ_coil, I, e, U_earth, E_coil, K, Q, Q分项, W_ext, W_env, residual）；供偶极/线圈通道对账和外部实测拟合。
- 文件命名与 Blob 导出沿用现有 CSV 函数，补 qa 断言（行数、表头、NaN 检查）。
- **验收**：探针能读到行数与首末行；NaN 数为 0；页面运行不卡。

---

## 4. P2：优化平台与“可证伪实验”闭环

### P2-1 LHS → 敏感度 → Pareto（视频 R7 的正式实现）
- 设计变量（示例）：`Br`、转子/环几何（`ocRotorSides`、槽位、高度）、间隙/阻尼、线圈参数；目标向量：
  ① `min E_kick`；② `max t_hold`（在给定 `|ω|≥ω_min` 下的滑行时间，或末速/初速比）；③ `min τ_ripple`；④ `min P_loss`（含线圈）；⑤ `min ΔT`（依赖 P0-2）。
  约束：`g_min > 0`（间隙/净空）、`|res| ≤ ε_E`、`guard=false`；固定随机种子；采样与评估在页面 worker/分批中跑，避免卡 UI；输出 Sobol/Morris 敏感度表、Pareto 前沿 CSV、候选参数 JSON（可“应用到面板”）。
- **验收**：固定 seed 两次结果逐位一致；Pareto 解全部满足约束与残差阈值；报告明确“本模型内多目标改进 ≠ 自持证据”；运行时间/内存有记录。
- **涉及**：`src/optimizer.js`（新，`build.mjs` 内联）、`template.html`、`qa.mjs`、文档。

### P2-2 外部实验记录与完整账本 `R_exp`（Astra 作业 P0 第三项）
- 在页面加“实验记录导入/录入”面板：驱动输入能量（外驱/角磨机脉冲）、轴承/风阻热、磁体温升/退磁、外输出；按 `R_exp = W_out + Q_out + ΔE_store − W_in` 给出闭合结论与 CSV。
- **验收**：用一份公开示例数据（标注来源/脱敏）演示闭合；无数据时不做假计算；不把页面拟合结果当实测。

### P2-3 图表与读数体验
- 实时条带图（rpm、I、P_loss、residual），历史曲线支持采样；对 `#ocLedgerReadout` 等长文本节流到 ~4 Hz（只在 details open 时更新，已有 `vis()` 判断，可复用）。
- **验收**：headless FPS 不低于当前基线；图表数据与 `getTelemetry()` 同源。

---

## 5. P3：QA、可访问性与清理

- `qa.mjs`：补新 details 在桌面/移动（390×844）可见性与不溢出断言；`#btnOcEfRun`、`#btnOcZeroDriveAudit` 等按钮的键盘可达与 `aria-label`；移动端抽屉内滚动测试。
- 文案与单位统一：`µT / mN·m / µJ / mJ / A·m²`；`formatOcEfReadout` 中“静态地磁场对转子力矩上限”与 `formatOcObjectives`（第⑤项）随 P0-2 更新。
- 性能：`measureMagneticCoupling` 仅 lab 调用；OC 无隐源；新读数的字符串拼接较重，按需刷新；`_scratch`、`tools/*-run.json` 不入库。
- 安全与依赖：保持单文件零外链；若新增 Python 参考脚本，只用标准库或本机已装包（查环境清单）；不把 `_check/repro` 外的临时文件提交。
- README 文件树与 QA 表新增 v3.29 行；`evidence-summary.json` 更新；`git commit/push` 后确认 GitHub Pages 构建与线上 SHA 一致。

---

## 6. 建议的执行顺序（P0-1 已完成，后续会话可照做）

1. **P0-1 已完成**：v3.28 golden 与 v3.29 工作台已进入 `qa.mjs`，一键验证和两项阴性对照均已实测通过；后续修改物理公式时必须保持这套回归有效。
2. **P0-2**（1 天）：集总热模型 + 退磁裕度读数（默认关），补公式与 PARAM_LOG，重跑探针与 QA。
3. **P1-2 的“时间序列 CSV + 负载类型 RC/RL”**（1 天）：不改默认，先把实验记录与电路做扎实。
4. **P0-3/P0-4**：磁滞先做；径向滑动若工作量大，先写规格/原型分支，不半成品进默认路径。
5. **P2-1 优化器**：在 P0-2 有了 ΔT 指标之后再做；没有温升指标不做第⑤目标。
6. **P1-1 收敛/参考对照**与 **P2-2 实验记录** 可穿插进行，产出以 CSV+文档为主。

---

## 7. 本次（2026-12-19）已落地

- 新增 [FORMULAS_v328.md](FORMULAS_v328.md)：公式、符号、离散更新、账本推导、审计公式、源码函数索引、实测数字、边界。
- 新增本文件 [ROADMAP_v329.md](ROADMAP_v329.md)。
- 更新：`README.md`（文献索引/文件树加入两篇新文档）、[VIDEO_REVIEW_v328.md](VIDEO_REVIEW_v328.md)（顶部公式文档链接）、[ASTRA_6_3_HOMEWORK.md](ASTRA_6_3_HOMEWORK.md)（v3.28 状态附注）、[OC_MPMM_LAYOUT.md](OC_MPMM_LAYOUT.md)（v3.28 模块增补）、[PROJECT_JOURNEY_v327_RETROSPECTIVE.md](PROJECT_JOURNEY_v327_RETROSPECTIVE.md)（v3.28 补记）、[_check/repro/README.md](../_check/repro/README.md)（新文档/证据索引）。
- 未改任何物理源码与默认参数：`index.html` 仍为 2,590,890 B / SHA-256 `252fb15f…c9133c5`，v3.28 探针结果不受影响。

---

## 8. v3.29.0 实施状态（2026-12-19）

- **首屏状态结论条**：区分外部驱动、假说隐源、环境时变输入、静态地磁/闭路线圈、零外驱、理想无耗散和数值 guard；读数与 `getTelemetry()` 同源。
- **OC 可复核实验台**：六种预设、四张实验卡、忙碌/完成/失败反馈与真实进度；实验继续调用原 `ocAudit` 内核，不在 UI 层复制物理公式。
- **运行快照与比较**：自动保存实验前参数和实验结果，支持当前状态快照、参数差/指标差、两次运行选择与 JSON 报告导出；最多保留 12 次。
- **源码模块化**：`src/app.js` 变为有序入口，原闭包无损拆到 `src/app/00…90` 十个片段；`src/workbench.js` 独立承载 UI 编排。构建时合并，交付仍是零外部依赖单文件。
- **回归与阴性对照**：v3.28 golden、工作台、桌面/移动布局已接入主 QA；`tauCoil` 反号和 `W_env` 错账变体必须被同一判据拒绝。
- **兼容性修复**：浏览器验证每次使用独立 OS 临时 profile，不在启动时递归删除旧 profile，避免安全删除门禁让 QA 在加载页面前退出。
- 最终构建字节、SHA、完整验证结果和证据索引见 `docs/IMPLEMENTATION_v329.md` 与 `_check/local-verification.json`。

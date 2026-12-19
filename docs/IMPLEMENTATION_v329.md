# v3.29.0 实施与验证记录

日期：2026-12-19  
范围：状态结论条、OC 实验工作流、预设与运行对比、QA 回归、源码模块化。  
交付：`index.html` 仍为 Three.js / gifenc / CSS / JS / 图片全内联的离线单文件。

## 1. 本版边界

本版**没有新增物理模型，也没有改变默认物理参数**。实验台只组织输入、调用既有 `ocAudit` 内核、展示结果和保存快照；不在 UI 模块复制磁场、力矩、电路或能量公式。

- 页面默认仍是 lab 布局；OC 默认外驱基线不变。
- v3.28 的 OC-EF、零外驱、有限尺寸、Casimir 和损耗通道保持原实现。
- 快照是模型计算记录，不是装置实测，也不是自持或净能量证据。
- 温升/退磁、磁滞、环的径向滑动/倾斜、有限绕组和优化器仍属于后续路线，不在本版冒充完成。

## 2. 首屏状态结论条

`#experimentStatus` 与实时遥测同源，显示外驱功率、环境输入功、账本残差和 guard。状态优先级为：

1. `guard`：本段状态不能用于物理结论；
2. lab 假说隐源：明确是人为唯象输入；
3. 外驱非零：显示 `P_ext = τ_ext·ω`，不能据此宣称自持；
4. OC 环境时变扰动：输入功单列 `W_env`；
5. lab 理想无耗散：持续转动只来自初动能与保守势交换；
6. OC 静态地磁/闭路线圈：静态地磁是保守势，负载电能由转子动能支付并产生 Lenz 反作用；
7. 其余零外驱态：是否衰减由闭环实验和完整账本判断，不预先写结论。

## 3. 实验台与运行快照

### 3.1 预设与实验卡

六种预设：外驱基线、零外驱、地磁开路、地磁闭路、屏蔽闭路、损耗分解。预设只设置既有参数并复位，不预设实验结论。

四张实验卡：

| 卡片 | 真实调用 | 默认完整判据 |
|---|---|---|
| A 零外驱闭环 | `runOcZeroDriveAudit` | 16 组，检查加速、反向越限、残差和 guard |
| B OC-EF 三组对照 | `runOcEfCompare` | A/B/C × 4 初相位，检查 Lenz 减速、功收支和势能闭合 |
| C 有限尺寸 | `runOcFiniteAudit` | 点偶极与分段偶极的 RMS 差及闭合积分 |
| D Casimir | `runOcCasimirAudit` | 只给数量级及相对初动能比值，不宣称可提取净能量 |

快速 QA 使用较少组数时，文案按实际 `rows.length` 和相位数生成，不再把 4 组写成“全部 16 组”。

### 3.2 快照语义

- 自动实验快照保存**实验开始前参数 + 对应实验结果**，不是审计结束后恢复的现场。
- 当前快照保存当前参数和实时遥测，明确标注“不是已完成的闭环审计”。
- 最多保留 12 次，仅存本页内存；刷新清空，不写 `localStorage`，不上传。
- 比较输出参数差、指标差及数值 `Δ=B−A`；跨实验类型比较只作记录，不冒充同一实验对照。
- JSON schema：`magnet-motor-lab/run-report/v1`；导出声明“模型计算记录，不是装置实测”。

## 4. 源码模块化与构建

`src/app.js` 是 389 B 的有序入口；原闭包无损拆为：

| 文件 | 职责 |
|---|---|
| `src/app/00-core.js` | 闭包入口、共享状态与基础工具 |
| `src/app/10-geometry.js` | 常量、几何和场景对象 |
| `src/app/20-physics.js` | 磁物理、OC-EF、动力学与账本 |
| `src/app/30-controls.js` | 相机、控件与主要交互 |
| `src/app/40-field-lines.js` | 2D 云图、3D 场线与探针 |
| `src/app/50-oc-audit.js` | OC 审计工具和原实验面板 |
| `src/workbench.js` | v3.29 状态语义、实验编排、快照和比较 |
| `src/app/60-visual-extras.js` | 额外可视化层 |
| `src/app/70-field-analysis.js` | Fourier、Poincaré、扫描与分析 |
| `src/app/80-tuner-loop.js` | 调谐与主循环 |
| `src/app/90-boot-api.js` | 启动和 `window.__rotorLab` API |

`tools/split_app_source.mjs` 默认 dry-run；实际拆分前备份，并要求合并字符串逐字等值。当前复核结果：

- 十片段合并后：408,835 B；
- 合并 SHA-256：`cc66b73d1862bfea9502a8e40a5f613060c7b63a0ac15f7b2832ce78a00c54c4`；
- `build.mjs` 展开所有模块后检查占位符残留；最终 HTML 不含 include 指令。

## 5. 自动回归证据

### 5.1 v3.28 golden 在 v3.29 主 QA 中复算

主报告：`screenshots/qa-report.json#/ocV329`，`pass=true`，page/console/log error = 0/0/0。

| 项目 | 实测 |
|---|---:|
| 6 s coast 末速 | −0.008739008650656022 rpm |
| 三环末速 | 0.06071671346 / 0.02499659624 / 0.04290717782 rpm |
| 热 | 43.37897431332772 mJ |
| 账本残差 | 0.03272717753006679 µJ |
| 零外驱实验 A | 16 组；`anyAccel=false`；maxKeep=0.1195580767563161 |
| 实验 A 最大残差 | 2.0288868226425034 µJ |
| 有限尺寸相对 RMS | 0.0835136939935759 |
| Casimir 力 | 0.0013001257724477532 N |
| OC-EF 功收支比 | 1.0000296941610456 |
| OC-EF 势能闭合差 | 0.022490700046662405% |
| 5 µT / 2 Hz 环境功 | 0.007391795000786999 mJ |
| 扰动残差 | 0.03444988981885985 µJ |

工作台回归还验证了状态语义、六预设、四实验卡、快速实验 4/6 组、5 次快照、2 项参数差与 12 项指标差、JSON 报告，以及 1440 桌面和 390×844 移动布局。移动端无横向溢出，面板可滚动。加强后的主 QA 于 2026-12-19 17:03（UTC+8）再次通过，最终 33 张像素复核也再次通过。

### 5.2 阴性对照

证据：`_check/repro/oc-negative-controls-v329.json`。

| 页面 | 结果 | 关键读数 |
|---|---|---|
| 原页 | 必须接受 | `bSlower=true`、`workBalanced=true`、扰动残差 0.0344499 µJ |
| 反转 `tauCoil` | 必须拒绝 | `bSlower=false`、功收支比约 −1.00015489 |
| 破坏 `W_env` 符号 | 必须拒绝 | 环境功变号，残差放大到 14.8180399 µJ |

变异页只写入 `_scratch/negative-controls/`，不修改交付源码。

### 5.3 独立专项探针

- `_check/repro/oc-audit-v329-baseline.json`：在 v3.29 构建上重跑 v3.28 探针。递归逐值比较显示，除版本号、生成时间和三项运行耗时外，其余字段与 `oc-audit-v328.json` 完全一致。
- `_check/repro/oc-workbench-v329.json`：`pass=true`、`failures=[]`；比较实测 2 项参数差、12 项指标差。
- `screenshots/v329-qa-workbench-desktop.png` 与 `screenshots/v329-qa-workbench-mobile.png` 已逐张目视复核，确认拍到目标实验台而非无关区域。

## 6. 构建与一键验收

当前构建：

- `index.html`：2,619,973 B；
- SHA-256：`16d50e302ef3a44ca5886ee9972ce283a222ceb77ac764edc3ba5f4395038e13`；
- `index.sha256` 与磁盘文件一致。

复现入口：

```powershell
node build.mjs
node tools/qa.mjs
node tools/qa_negative_control.mjs
node _check/repro/probe_oc_v328_audit.mjs > _check/repro/oc-audit-v329-baseline.json
node _check/repro/probe_oc_v329_workbench.mjs > _check/repro/oc-workbench-v329.json
pwsh -NoProfile -File tools/verify_local.ps1
```

一键脚本依次执行 build → 主 QA（含 ocV329）→ pixel → static → 桌面/移动 browser probe → 阴性对照 → report sync。2026-12-19 16:58（UTC+8）完整执行通过：

| 验收项 | 结果 |
|---|---|
| 构建与 SHA | 2,619,973 B；`index.sha256` 与磁盘一致 |
| 主 QA / ocV329 | PASS；page/console/log = 0/0/0；5 次工作台快照 |
| pixel | 33 张全过 |
| static | 6/6；无外部资源 |
| browser probe | 桌面 6/6；移动 7/7 |
| 阴性对照 | 原页接受；2 个已知错误变体均拒绝 |

权威汇总见 `_check/local-verification.json`，派生证据见 `_check/repro/evidence-summary.json`。

浏览器 QA 每次使用独立 OS 临时 Chrome profile；启动阶段不递归删除旧 profile。QA 与阴性对照日志同时保留标准输出和标准错误，避免启动失败只留下空日志。

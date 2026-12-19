# `_check/repro/` · 归档搬运证据与可移植探针（v3.15 归档，v3.29 沿用）

这里是**已筛选并脱敏**、可随仓库提交的复现材料。原始工作区`_scratch`（旧E盘工作区）已整体保存在归档项目的忽略目录 `_scratch/workspace-import-20261217/`，不纳入Git；该原件包含大量中间PNG、Chrome profile、旧绝对路径和一次性调试脚本。取舍清单见 [`../../docs/SCRATCH_TRIAGE.md`](../../docs/SCRATCH_TRIAGE.md)。

| 文件 | 性质 | 重跑方式/说明 |
|---|---|---|
| `archive-transfer-v315.json` | 归档搬运核对记录（脱敏） | 原始逐文件清单未提交；源与归档各1,261文件/652,133,402B，SHA-256+字节+mtime全部一致；搬后移除源，Git HEAD `38aa348` |
| `probe_oc_v328_audit.mjs` | 可移植探针：v3.28 OC 审计工具（账本/零外驱实验A/有限尺寸/ Casimir/OC-EF 三组对照/扰动残差） | 从项目根 `node _check/repro/probe_oc_v328_audit.mjs > _check/repro/oc-audit-v328.json`。只读index.html、页面API驱动；验证：baseline 6s与v3.27逐位一致、损耗通道分项、16组零外驱、360θ有限尺寸、Casimir量级、OC-EF静态推导、A/B/C×4相位、扰动±1/5µT残差标度。公式对照见 `../../docs/FORMULAS_v328.md`，建议/验收见 `../../docs/VIDEO_REVIEW_v328.md` |
| `oc-audit-v328.json` | **v3.28.0 golden 探针输出** | 要点：baseline rpm −0.008739/heat 43.378974 mJ/res 0.0327 µJ；zeroDrive maxKeep 0.1196、maxRes 2.03 µJ；finite relRms 8.35%、闭合积分~1e−13 J；Casimir F=1.300 mN、U=43.34 pJ（/E_kick(80rpm)=1.07e−9）；efCompare：rpmA 15.37810742 / rpmB 15.37810624 / rpmC 15.46714409，线圈取走功6.6584e−10 J＝负载3.3289e−10＋线圈3.3289e−10＋½LI²3.77e−14（比值1.00003），C−B 势能对账闭合差 −3.9e−9 J（0.02%）；扰动 residual 0.034 µJ（与无扰动同噪声底） |
| `oc-audit-v329-baseline.json` | v3.29 构建上重跑同一 v3.28 探针的输出 | 递归逐值比较：除 `version`、`generatedAt` 和三项 `elapsedMs` 运行耗时外，其余字段与 `oc-audit-v328.json` 完全一致；物理基线未漂移。重跑时输出到新文件，不覆盖 v3.28 golden |
| `probe_oc_v329_workbench.mjs` | v3.29 状态条、四种实验卡、预设、快照、参数/指标比较、JSON 报告与桌面/移动布局探针 | 从项目根 `node _check/repro/probe_oc_v329_workbench.mjs > _check/repro/oc-workbench-v329.json`；真实调用 `workbench` 与 `ocAudit` API，截图写 `_scratch/promoted-probe-out/`，退出码在任一断言失败时非零 |
| `oc-workbench-v329.json` | v3.29 专项探针输出 | 保存快速实验的**实验前参数 + 对应结果**，不是审计恢复后的现场；含快照 ID、比较结果、报告 schema、DOM/视口几何与 console/page error |
| `oc-negative-controls-v329.json` | 运行时阴性对照 | `node tools/qa_negative_control.mjs`：原页必须通过；临时反转 `tauCoil` 或把 `W_env +=` 改为 `-=` 的页面必须被同一判据拒绝。变异页仅写 `_scratch/negative-controls/`，不改交付 HTML |
| `probe_oc_long_run.mjs` | 可移植探针：OC布局无隐源长时衰减 | 从项目根 `node _check/repro/probe_oc_long_run.mjs`。脚本按自身位置定位项目根，不写旧路径；只读index.html、无第三方依赖；Chrome headless+CDP；退出时清理profile。它只读取页面API，不修改index/源码 |
| `oc-long-run-v315.json` | v3.15历史输出（旧转子误作D48DIA径向交替） | **冻结不再代表当前物理**：12个0.5s采样至6s，旧末行`rpm=-0.01, rings=[0,0,0], res_uJ=3.3924`。保留用于对照磁化方向纠正前后差异 |
| `oc-long-run-v319.json` | **当前**v3.19探针输出（D48轴向横卧交替切向 + R834DIA径向孔环） | 12个0.5s采样至6s：首行`.5s rpm=26.381,rings=[-131.7,-20,-147.7],res_uJ=.0974`；末行`6s rpm=.025,rings=[-.1,-.1,-.1],res_uJ=-1.4011,heat_mJ=43.0468,guard=false`。与主QA确定性读数位数略异仅来自探针步进采样方式；仍衰减，**不代表原视频性能或能量收益** |
| `v315-evidence-summary.json` | v3.15.0归档验证的历史派生摘要 | 保留当时appVersion/ZIP/GIF/OC等数值作历史记录，不再随新版本改写 |
| `evidence-summary.json` | **当前版本最新本地验证摘要**（v3.16.0起） | `tools/report_sync.py`在QA/pixel后从正式报告重算：appVersion、ZIP/GIF字节、Koilon、转矩台账、OC转态/长时、v3.29 golden/工作台、阴性对照和CSV行数。只读报告，不是独立实验 |

## 与项目主入口的关系

- 权威端到端回归是项目根 `tools/qa.mjs`（`tools/verify_local.ps1`会调用），它覆盖lab通量/分色/取景/CSV、Koilon球形/联动、转矩台账、OC近地姿态/高度槽位/切回恢复，以及**v3.19逐颗D48轴向横卧/交替切向向量与几何、R834DIA径向带孔环间隙**。这里保留的是按归档要求从临时scratch提升的专项探针和搬运证据，不取代主QA。
- **v3.29 起 v3.28 golden 已并入主 QA**：`tools/qa_oc_v329.mjs` 由 `tools/qa.mjs` 调用，覆盖 6 s coast、16 组零外驱、OC-EF 三组对照、损耗分项、有限尺寸、Casimir、扰动 `W_env`，并继续检查 v3.29 状态语义、预设、四类实验卡、快照/比较/JSON 和移动端。`tools/qa_negative_control.mjs` 是一键验证的独立阴性对照步骤；专项探针仍可用于单独复算。
- `probe_oc_long_run.mjs`是工作区原 `v315_long.mjs`的可移植整理版：把旧硬编码ROOT改为`path.resolve(TOOLS,'../..')`，把临时输出改到项目忽略的`_scratch/promoted-probe-out/`，补齐页面导航和finally清理Chrome/profile，输出JSON到stdout。运行示例：

```powershell
node _check\repro\probe_oc_long_run.mjs > _check\repro\oc-long-run-v315.json
```

注：上面的重定向文件名是v3.15历史复现方式；在当前v3.19源码上运行会得到新物理方向结果，应输出到`oc-long-run-v319.json`，不要覆盖历史v315记录。

## 不入库的临时材料

- 文件内容/模式：旧路径绝对位置、下载的`live-v*.html`快照、探针PNG、`__pycache__`、Chrome profiles、`egg_*.json`中间搜索、原始`archive-verify-v315.json`（含绝对路径）、被取代的旧调试脚本`v314_err.mjs`/`v315_probe.mjs`以及更早版本的一次性原型。
- 位置：只保存在归档项目的`_scratch/workspace-import-20261217/`（被`.gitignore`、本地服务器拒绝访问）；未复制进`docs/`或`_check/`，未`git add`。从仓库克隆看不到这些文件。它们不是重现主QA所必需；正式入口+归档发布文件应足够从零复算。

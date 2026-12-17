# v3.15.0 归档便携化：工作区 `_scratch` 整理台账

日期：2026-12-17。目标：归档后不依赖旧`E:`工作区；可交付证据脱敏入版本库，原始一次性材料留在项目忽略区且明确不提交。

## 1. 原始材料去向

| 类别 | 原位置（本地工作区，不入库） | 归档后的处理 | 入库? |
|---|---|---|---:|
| 本任务期 `20261217` 全部中间材料 | 旧默认工作区 `_scratch/20261217/`（508文件，99,735,803B） | 原样保存到 `_scratch/workspace-import-20261217/`；不再从旧工作区读取 | 否：`.gitignore`已有`_scratch/`，`tools/serve.mjs`拒绝该路径，移除旧工作区份本 |
| 迁移前项目内忽略材料 | 原仓库 `_scratch/20261217/v314_probe_out/`等 | 随项目搬运留在归档项目 `_scratch/20261217/` | 否 |
| 更早日期同级工作区目录 | 工作区 `_scratch/20261112`、`20261113`、`20261210`、`20261216`等 | 属于其他任务、本轮magnet-motor-lab归档不引用，未动 | 否 |
| 选中的归档记录/探针 | 工作区`archive-verify-v315.json`、`v315_long.mjs` | 脱敏/改写后提升到 `_check/repro/` | **是** |
| 复算得到的新记录 | 本轮新路径跑探针/QA/pixel/browser/report_sync | `_check/repro/oc-long-run-v315.json`、`v315-evidence-summary.json`（v3.15历史）、`evidence-summary.json`（当前版本最新）、`_check/local-verification.json`及既有正式报告 | **是** |

原始工作区`archive-verify-v315.json`含旧绝对路径，只作ignored本地raw；入库版`_check/repro/archive-transfer-v315.json`保留所有核对数字/哈希，只用相对标签，无本机绝对路径。复制raw用了robocopy `/E /COPY:DAT /DCOPY:DAT`，源/接收均确认508文件99,735,803B后移除旧工作区`20261217`。

## 2. 提升到 `_check/repro/` 的材料

- `archive-transfer-v315.json`：1261 files / 280 dirs / 652,133,402B；逐文件SHA-256、字节、mtime源/目相同；搬后源已移除；post-move git HEAD`38aa348`、index hash，脱敏。
- `probe_oc_long_run.mjs`：原`v315_long.mjs`的可移植整理版，不再硬编码旧ROOT；补导航和Chrome/profile清理；仅读页面API、结果输出JSON。置于`_check/repro`，`TOOLS/../..`解析到项目根。验证`node _check\repro\probe_oc_long_run.mjs`退出0。
- `oc-long-run-v315.json`：上述脚本最终重跑输出12行0.5s采样；t6：rpm−0.01、三环≈0、res3.3924µJ。原记录仅说明默认点偶极OC模型衰减，不是永续或额外能量证据。
- `v315-evidence-summary.json`：v3.15.0归档验证历史记录；v3.16.0起`tools/report_sync.py`从本轮正式QA/pixel/package/GIF/CSV报告实时派生当前`evidence-summary.json`，不用手写数值。

## 3. 明确不提交（临时/派生原料）

以下保留在ignored raw里便于本地追溯，**不进Git**，也不是从仓库复算的必需依赖：

- `live-v*.html`历史线上快照、`live-final-check.html`；下载的`oc.pdf`、`oc_pdf/`、`oc_pdf_probe/`、`oc_video/`、`ocmotor-page2.*`；Chrome profiles/`gpu_probe_out/`/`gifenc-pkg/`/`__pycache__`。
- `*.png`调试截图/裁剪/contact sheets（`v313-probe.png`、`v314-koilon.png`、`v315-oc.png`、`auto-egg-probe.png`、`oc_video/*`、`egg_*.png`等）。
- `egg_*.json`/`egg_*.txt`/`egg_*.py`/`egg_*.mjs`原型搜索和旧调试片段；`debug_*.mjs/js`、`flux_*.mjs`、`metric_*.mjs`、`global_trace*.mjs`、`mirror_preview.mjs`、`rosette_probe.mjs`、`eggproto_*`、`solve_proto.mjs`、`v30-final-probe/`、`v314_err.mjs`、`v314_probe.mjs`、`v313_probe.mjs`、`v315_probe.mjs`等一次性/被取代探针。
- `tools/qa-run.json`、`tools/pixel-run.json`、`tools/static-run.json`、`tools/browser-desktop-run.txt`、`tools/browser-mobile-run.txt`、`.chrome-profile-qa/`以及测试自动生成的screen/pixel报告是本地日志/验证输出；`.gitignore`忽略前几项，正式`qa-report.json`/`pixel-report.json`/`_check`报告是本项目历来随版本交付的证据、提交前需脱敏，区别于raw scratch。

## 4. 新路径复算入口

- 本地启动：`node tools/serve.mjs`（可选`--port N --no-open`）→`http://127.0.0.1:4173/`；只读loopback，不允许`.git`/隐藏路径/`_scratch`。
- 本地全流程：`pwsh -NoProfile -File tools/verify_local.ps1`；自动解析项目根、bundled Python和web3d-validate，重跑build→QA→pixel→static→desktop/mobile browser probe→report_sync。可选参数`-Python/-ChromePath/-Node/-Web3dDir`或环境`PYTHON/CHROME_PATH/WEB3D_VALIDATE_DIR`。
- 结果写`_check/local-verification.json`。任何页面错误、静态/浏览器/像素不通过、GIF/包错误或index SHA不匹配都会非零退出；不复用旧路径缓存。
- 归档项目的旧E盘路径已不在任何跟踪文件里；已发布GitHub Pages不需要/不因本归档操作重写应用版本，仍是v3.15.0。

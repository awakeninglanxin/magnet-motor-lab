# PARAM 台账（增量，从 v3.14 起）

格式：`PARAM|参数名|旧值→新值|版本|触发原因`。旧版参数默认值见仓库历史与本文件创建时的 v3.13 README；本版只记新增/改动的默认值，避免回填捏造历史。

PARAM|showKoilonFlow|新增(未定义)→false|v3.14|独立Koilon运动学假说层默认隐藏；避免自动加图/误认为真实B场
PARAM|koilonR|新增→1.10 world|v3.14|ρ_e参数化赤道半径；可调0.70–1.40
PARAM|koilonZ|新增→1.55 world|v3.14|ρ_e参数化轴向半高；可调1.00–2.00
PARAM|koilonSkew|新增→0.20|v3.14|蛋形/上下不对称偏度；范围−0.35–0.35
PARAM|koilonKnifeN|新增→3|v3.14|刀瓣方位谐波n；整数2–8
PARAM|koilonKnifeEps|新增→0.08|v3.14|刀瓣幅度ε；0–0.30
PARAM|koilonM1|新增→0.08|v3.14|m=1偶极偏心幅度；0–0.30
PARAM|koilonSwirl|新增→2.0|v3.14|环向旋流Ω；0–6
PARAM|koilonPhase|新增→0.35 rad|v3.14|刀瓣/M1静态快照相位；0–6.28
PARAM|koilonKz|固定1.8（非UI参数）|v3.14|本版无散ansatz刀瓣轴向波数
PARAM|torqueLedger.thetaSamples|固定默认512|v3.14|闭合积分审计的θ采样密度；API可改但UI固定
PARAM|torqueLedger.bootstrap|固定默认400|v3.14|确定种子moving-block bootstrap次数；不参与主仿真
PARAM|torqueLedger.biasTorque|固定默认0.25 N·m|v3.14|阳性对照κ_probe；只注入审计样本，不是物理参数、不改主物理

PARAM|layoutMode|新增→lab|v3.15|整机布局开关lab|oc；默认保留夹心磁路
PARAM|ocSlotA|新增→0（13等分槽#0）|v3.15|OC三枚径向环槽位；A默认#0
PARAM|ocSlotB|新增→4（槽#4）|v3.15|B默认#4；与#0/#8形成4/4/5格非正三角槽间隔
PARAM|ocSlotC|新增→8（槽#8）|v3.15|C默认#8
PARAM|ocHeightA|新增→−12mm|v3.15|OC定子A相对水平转子高度；默认线性梯度−12/0/+12mm，独立可调
PARAM|ocHeightB|新增→0mm|v3.15|OC定子B高度；可单独调整
PARAM|ocHeightC|新增→+12mm|v3.15|OC定子C高度；可单独调整
PARAM|ocStatorDamping|新增→0.00004 N·m·s/rad|v3.15|三枚自由转定子环各自黏滞；UI以mN单位显示0.040；非原机测量标定

PARAM|koilonSkew|+0.20→0.00|v3.16|蛋形偏度默认0；与R=Z联动为严格球形壳，包住定子层
PARAM|koilonR|1.10→1.50 world；范围max1.40→1.80|v3.16|半径改为1.50以覆盖定子层外半径1.42+壳厚(.24→外接1.440)；a=0时R/Z联动
PARAM|koilonZ|1.55→1.50 world|v3.16|与默认R相等→球；a=0时随R/Z联动，a由非零切回0时Z=R

PARAM|torusSeparation|手动默认0.30→自动导出默认0.28 world|v3.17|左右中心距d=Δx/100=gapMm/100自动跟随外层两层间距；只读不可手调；左右中心改为x=±d/2；28mm→.28，60→.60，160→1.60，10→.10
PARAM|torusSeparation range|.18–.55→.10–1.60 world|v3.17|覆盖Δx10–160mm全范围；只读disabled配合自动值，不允许自由d输入

PARAM|OC_CONST.rotorPlaneYWorld|新增显示lift→−0.70 world|v3.18|整组OC转子/三环从world y0降到贴近桌面的位置；只是视觉刚体平移，不改相对高度/点偶极动力学
PARAM|OC_ORBIT.target.y|−0.24→−0.625 world|v3.18|机型降低后同步下移取景中心，配合原有pitch.62/zoom1.08
PARAM|OC_CONST.rotorBottomGapWorld|派生→.06475 world|v3.18|转子盘底y−.79525−台面−.86=6.475mm净空；最低定子环底距台面约.018172world=1.817mm
PARAM|OC视觉支柱高度|.74world量级→.040/.160/.280world|v3.18|A/B/C支柱随降姿缩短，A不再加红套；脚垫薄.012world；中心轴缩短下移

PARAM|OC rotor part/magnetization|D48DIA直径充磁→D48轴向充磁|v3.19|图纸第3页K&J D48×8，红箭头N；D48沿圆柱长轴（平面端N/S），不是D48DIA侧面N/S
PARAM|physics.pattern (OC)|alt-radial→alt-tangential|v3.19|8颗D48横卧在八卦形八条边槽中点，磁轴/圆柱长轴沿该边切向；N端相对象限切向交替，红N/蓝S
PARAM|OC rotor visual|竖立半圆片/径向分色→横卧同轴双半圆柱|v3.19|每颗直径.0635长.127world；红半+.z为N、蓝半−.z为S；位置Rr.60325world不变；QA逐颗径向点积0/切向±1
PARAM|statorBoreRWorld/screw/clearance|新增孔.0238125 / 杆.014 / 间隙.0098125world|v3.19|R834DIA径向带孔环套螺杆，无轴承；真实径向间隙≈.98125mm可滑动/转动；当前只积分转角α_j
PARAM|OC stator torus tube|.55壁厚近似.021828→精确半壁厚.01984375world|v3.19|孔半径=.0238125吻合图纸；A环底距台改.02015625world≈2.0156mm
PARAM|ocStatorDamping label|自由定子环轴承阻尼→定子环间隙滑动/转动阻尼|v3.19|无轴承；滑杆仅作用于转动黏滞c_s，不声称已建模径向间隙滑动/倾斜
PARAM|OC dynamics transient (axial)|旧.96s13.215rpm/全负环→7.4185rpm/环−40.374/−18.981/−31.728|v3.19|轴向切向修正导致瞬态变化；6s≈.0254rpm三环<.12rpm，长时最大残差1.418µJ；仍未持续自转

PARAM|ocRotorSides|新增8（默认，3–16整数）|v3.20|OC转子D48磁体数=正多边形边数，默认8枚/8边八卦盘；改9/10实际重建physics.Nr、rotorBase、磁矩与图形并复位
PARAM|OC外圈定子环数/槽位|固定每层3枚，13均分点位0..12|v3.20|`ocStatorCountFixed`只读3枚·13点位；不再显示lab statorCount/rotorCount/pattern控件
PARAM|OC参数面板显隐|lab三区+tuner仅opacity→真正display:none|v3.20|body[data-layout=oc]隐藏labGeometry/labCoupling/labDynamics/tuner；非oc隐藏#ocControls；OC摘要/HUD用physics.Nr动态显示N枚/N边
PARAM|ocRotorInitialRpm/ocRotorDamping/ocRotorDrive/ocRotorPhaseDeg|新增OC专属默认80rpm/.0006N·m·s/rad/0/0°|v3.21|OC面板独立滑条；resetSim/physicsStep走OC分支；不再把lab initialRpm/damping/drive/phaseDeg/hypothesisMode改成OC值
PARAM|lab dynamics on OC enter|旧：临时改写为80/.0006/0/0°/false→不改写|v3.21|切OC保留lab 0/.012/0/22.5°/true；OC外驱τext通过∫τωdt单独记外功，OC无假说τHyp=0
PARAM|OC可见UI|仍显示lab磁矩箭头/夹心公式/调优状态→隐藏|v3.21|仅保留OC自有公式、OC动力学控件与通用播放/拨动/重置；tuneStatus由JS重写class，CSS另用#tuneStatus在OC强制隐藏
PARAM|ocStatorDamping|共用.00004一支→删除；拆成A/B/C各.00004|v3.22|三环独立阻尼实际进入每环阻尼力矩与热；QA单步耗散率与各自cω²和相对差1.99e-6
PARAM|ocStatorInitialRpmA/B/C|新增各0rpm范围−300..300|v3.22|三环独立初角速度赋sim.ocOmega；QA 45/−30/90rpm实测一致
PARAM|ocStatorPhaseA/B/C|新增各0°范围0..360相对槽径向|v3.22|α_j(0)=β_j+phase_j；QA10/20/35°→初角10/130.769/256.538°
PARAM|ocPreset buttons|新增OC无外驱滑行/外驱+5mN·m注入/瞬时拨动无粘滞|v3.22|只写oc*，labDrive/Damp/Rpm/Phase/Hyp原样；外驱正功单列，瞬时初动能非无源
PARAM|ocNative.runScan/CSV|新增27组扫参|v3.22|初速{0,80,160}×外驱{−5,0,+5}mN·m×转子阻尼{.2,.6,2}mN；.50s/组共27行，最大|残差|14.78µJ，0guard，12组work>0，CSV6095B/27行
PARAM|ocStatorHeightA/B/C|12/48/84→…→最终默认6/12/18mm|v3.26|离台面高度；内部ocHeightA/B/C=−10/−4/+2mm自动派生；范围6–120；最低A环底净空4.0156mm
PARAM|ocRotorDrive（OC进入默认）|0→+.05N·m=+50mN·m|v3.26|进入OC自动applyOcPreset('drive')且开始播放；滑块范围−100..+100mN·m step.5；外功单列；无外驱/瞬时预设仍0
PARAM|ocPresetDrive|+5mN·m→+50mN·m|v3.26|OC默认入口预设，非lab一键方案
PARAM|fieldSliceOc|新增默认ocB|v3.26|OC 2D切片改上/中/下=定子C/B/A赤道面；默认B离台12mm相对转子−4mm→fieldSliceXWorld−.04world；选项高度动态排序
PARAM|ocSlotA/B/C|允许重叠→强制唯一，占用时交换|v3.26|A设占用B槽#4→[4,0,8]；C再设#4→[8,0,4]；params/physics/pivots一致；恢复[0,4,8]
PARAM|面板三列/版本摘要|≥1600才三列、摘要占屏→≥1181固定三列、摘要默认折叠|v3.24|340宽限制下panel403/field374不重叠；details.panel-head-meta-fold默认closed
PARAM|torus镜像d/中心面|左右中心距→OC上下中心间距；组偏移−.70|v3.25|两带中心world y−.560/−.840，中心−.70=OC转子面；lab保持左右
PARAM|Koilon equator OC|world y0→−.70|v3.25|koilonFlowGroup.position.x=OC_CONST.rotorPlaneYWorld；赤道面/转子面同y实测
PARAM|OC四联对照|lab Δx四联→OC边数8/9/10/12四联|v3.24|OC隐藏#btnGapCompare显示#ocCompareBtn；canvas非空/弹窗标题/几何对照
PARAM|mqWide / boot panel|min-width1600且默认收起→min-width1181且桌面默认open|v3.27|桌面首次渲染参数控制台open、非inert、按钮“收起参数”；1440实测panel1020.8..1424、field634.4..1008.8三列不重叠；移动端≤1180仍默认收起
PARAM|ocRotorCoulomb|新增→0 N·m|v3.28|OC转子库仑干摩擦τ_c·sgn(ω)入动力学；热分项heatCoulomb；默认0保持v3.27基线
PARAM|ocRotorEddy|新增→0 N·m·s/rad|v3.28|OC转子涡流阻尼k_e·ω入动力学；热分项heatEddy；默认0保持基线
PARAM|ocEfOn|新增→false|v3.28|OC-EF地磁耦合总开关；关闭时与v3.27逐位一致
PARAM|ocEfBearthUT|新增→50 µT|v3.28|地表地磁强度25–65µT（视频补充默认50µT）
PARAM|ocEfInclDeg / ocEfDeclDeg|新增→60° / 0°|v3.28|倾角(水平起)与偏角；B=(−B sinI, B cosI cosD, B cosI sinD)
PARAM|ocEfTurns / ocEfAreaCm2|新增→1000匝 / 1.00 cm²|v3.28|拾取线圈匝数1–1000、面积0.1–50cm²
PARAM|ocEfRcoil / ocEfLcoilMh / ocEfRload|新增→10Ω / 10mH / 10Ω|v3.28|线圈电阻、电感、负载；闭路LR电路，开路I=0
PARAM|ocEfCoilMode|新增→open|v3.28|open开路无电流无电磁反作用；load闭路接负载R_L
PARAM|ocEfShield|新增→false|v3.28|屏蔽/补偿地磁场(B→0)，实验C
PARAM|ocEfDistUT / ocEfDistHz|新增→0 µT / 1 Hz|v3.28|时变扰动B_ac=A·sin(2πft)·ŷ；其功单列为外部输入W_env；0时不启用
PARAM|ocFiniteSeg|新增→4 段/枚|v3.28|有限尺寸对照：每枚磁体沿磁化轴等分子偶极段数1–16
PARAM|ocCasimirGapNm / ocCasimirAreaCm2|新增→100 nm / 1.00 cm²|v3.28|Casimir数量级审计：F=π²ħcA/(240d⁴)、U=π²ħcA/(720d³)
PARAM|新增details|新增→#ocEfDetails、#ocAuditDetails|v3.28|全在OC面板ocControls内、默认收起；ocAudit API；按钮btnOcEfRun/btnOcEfCsv/btnOcZeroDriveAudit/btnOcZeroDriveCsv/btnOcFiniteAudit/btnOcFiniteCsv/btnOcCasimirAudit
PARAM|sim.efMechWork|新增→0|v3.28|线圈从转子取走累计功∫(τ_coil·ω)dt；与负载+线圈焦耳+½LI²比值1.00003
PARAM|sim.efEnvWork|修正符号→+∂Ue/∂t−I·dΨ_exp/dt|v3.28|原把ocEarthDipoleEnvPower取负导致扰动残差≈2|W_env|；修正后5µT/2Hz残差0.034µJ与无扰动同底

PARAM|workbenchPreset|新增UI组织状态→coast；可选baseline/coast/ef-open/ef-load/ef-shield/losses|v3.29|只调用既有OC预设并设置既有物理字段；不是新物理参数，不改变页面默认lab与OC默认+50mN·m基线
PARAM|workbenchState.runs|新增会话内快照数组→空，最多12条|v3.29|保存实验前params、结果result、派生metrics、版本与ID；不写localStorage/不上传，刷新清空；当前实时快照明确不是闭环审计
PARAM|workbench report schema|新增→magnet-motor-lab/run-report/v1|v3.29|导出JSON含当前状态与快照；声明模型计算记录不是装置实测；文件名magnet-motor-lab-v3.29-run-report.json
PARAM|源码入口src/app.js|408,835B单文件→389B有序include入口+src/app/10片段|v3.29|仅构建源模块化；合并后SHA-256与拆分前cc66b73d…c54c4一致，最终仍为单文件index.html
PARAM|实验A/OC-EF快速文案|固定16组/4相位→按实际rows.length/唯一phase数|v3.29|工作台允许小步数快速回归；避免4组结果显示“全部16组”、2相位显示“×4初相位”；默认完整实验仍16组/4相位

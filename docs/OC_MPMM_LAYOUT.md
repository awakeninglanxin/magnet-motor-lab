# OC MPMM 复刻布局：D48轴向横卧转子、R834DIA径向间隙环、点偶极模型与验证边界（v3.15建模；v3.18近地；v3.19纠正转子磁化与横卧）

> 状态：**点偶极运动学/动力学类比，尚未复现“加速到某转速后持续自转”。** 不注入假说功率，不把原视频或历史论坛叙述当测量证据。

## 1. 来源

- 用户提供的本地图纸：[39935703-Esquema-Motor-Magnetico.pdf](D:/AAA我的文件/磁动机/39935703-Esquema-Motor-Magnetico.pdf)，元数据Title=`Drawings.idw`，Author=`Jason Owens`，Creator=`PScript5.dll Version 5.2`，5页；可读标题`OC MPMM Replication Blueprints` / `MPMM Magnet Motor`。v3.15用Chrome PDF viewer逐页截图核对第1–5页图面与文字。
- 可检索的2008年公开档案：[DirectoryOC MPMM Magnet Motor](https://studfile.net/preview/8196430/)（PESWiki材料镜像）。其中把装置称为“OC MPMM” all-magnetic motor，记2008-01-04视频、转子在球窝上由手拨/角磨机起动；引用报告转子1700rpm、secondary 4200rpm，又说手动停住两枚secondary后加速；同页作者同时承认是“anomaly/artifact”，独立复刻记录里有“showed rotation, but not self-rotation or acceleration”，且最早讨论过10/13枚自由定子、最终复刻为3枚。**这些是未同行评审、历史网页、互相矛盾的说法；只能说明布局来历，不能证明永续/额外能量。**
- **v3.19纠正**：图纸第3页明写`K&J Magnetics D48 (8 total)`并画红色N箭头。K&J[D48DIA页](https://www.kjmagnetics.com/d48dia-neodymium-diametric-cylinder-magnet?cat=190)写同尺寸另有轴向型号**D48**；[K&J magnetization-direction说明](https://www.kjmagnetics.com/blog/magnetization-direction)举D48为轴向例子。**转子=D48：1/4in直径×1/2in长，沿圆柱长轴轴向充磁，N/S在两平面端**；D48DIA才是侧面N/S的直径/径向磁化。**外环=R834DIA：1/2in OD×3/16in ID×1/4in厚，径向/直径充磁，N/S在相对弧侧，中心有孔套在螺杆上靠间隙滑动/转动（无轴承）**。v3.15–v3.18误把转子写成D48DIA径向交替，现已纠正，旧仿真数值仅作历史。本模型把有限尺寸磁体缩并成中心点磁偶极；体积→Br V/μ0用于估算磁矩。

## 2. 图纸尺寸→代码参数（1 world=100mm；1in=0.254world；v3.15初版、v3.19纠正磁体）

| 图纸读数/来源 | 物理量 | 代码(OC_CONST) | 用途 |
|---|---:|---:|---|
| Base material 5/8in acrylic，8.50in×7.75in | 2.159×1.9685world | `baseWWorld/baseDWorld` | 世界水平OC桌板 |
| 13个4-40 UNC孔位于R3.375in(6.75in分布圆) | R=.085725m=.85725world | `statorOrbitM/World` | 3枚定子环的槽位圆 |
| 转子盘HDPE R2.875in | .073025m=.73025world | `rotorDiscRWorld` | 水平转盘 |
| K&J D48 8 total，槽深.4375in，标注135° | 8枚转子磁体 | `rotorCount=8` | 图纸八边形磁体布置→点偶极取每45°一颗 |
| 转子磁体中心轨迹读为2.375in；边槽各边中点 | R=.060325m=.60325world | `rotorOrbitM/World` | 8颗D48中心每45°一颗，横向轴沿边切向交替 |
| D48 .25in dia ×.5in long，轴向充磁 | 半径.125in、长.5in→πr²h≈4.022e-7m³ | `rotorVolumeM3` | m_r=BrV/μ0沿轴；Br1.30T时m_r≈.4161A·m² |
| R834DIA .5in OD×.1875in ID×.25in thick | annulus→≈6.913e-7m³ | `statorVolumeM3` | m_s=BrV/μ0；Br1.30T时≈.7151A·m² |
| 3枚定子，非正三角；13等分中默认槽#0,#4,#8 | 间隔4/4/5格 | `ocSlotA/B/C=0,4,8` | 方位间隔110.769°/110.769°/138.462°，非120° |
| 3枚定子高度逐渐增高、默认线性梯度、各自可调 | A/B/C=-12/0/+12mm | `ocHeightA/B/C` | 局部轴x=world y，即竖直高度；范围−40..+40mm |

**重要方向**：OC模式下`rig.rotation.z=+π/2`，把原仿真局部轴x映射到世界+y；因此转子圆盘位于水平xz面，轴竖直，三枚定子的高度就是各自竖直向上/y世界坐标。原夹心实验台对象运行时隐藏，换回lab时全部恢复；OC桌板、四个脚、中心轴与高度支柱为另建世界坐标对象。

**v3.18近地降姿（只改显示的刚体平移，不改物理）**：`OC_CONST.rotorPlaneYWorld=-.70world`，仅将`ocVisualGroup.position.x`设为-.70（rig旋转后=世界y），相对高度`ocHeightA/B/C`和点偶极动力学原样不动；台面`tableTopYWorld=-.86`。转子盘中心world y=-.70，盘厚.1905→底y=-.79525world，底距台面**.06475world=6.475mm**，盘中心距台面16.0mm；三定子中心world y=[-.82,-.70,-.58]，A中心只比台面高.04world=4mm。**v3.19把环显示tube改为实际半壁厚`(outer−inner)/2=.01984375world`**（孔半径精确=.0238125），故最低A环底=-.83984375world，距台面**.02015625world≈2.0156mm**（旧显示.021828/1.817mm已作废）。支柱高度**[.040,.160,.280]world**；薄.012world法兰；A不装红套、B/C保留；中心轴缩短下移；相机target`y=tableCenter+.28=-.625`。`getTelemetry`相对高度仍读mm；视觉绝对world坐标见QA `report.ocGroundPose`。改高度−5/+3/+17mm后world y=[-.75,−.67,−.53]，转子仍−.70；转动/切回lab回归保持。`ocLayout.posts`公开。

**v3.19转子形状/取向**：每颗为两段同轴半圆柱，各长.0635world（总长.127world），半径.03175world（直径.0635world），轴水平躺在转子面内；`red`在局部+z、`blue`在−z，红=N、蓝=S。每颗磁轴/圆柱长轴沿该槽边的切向，红N端相对象限切向：偶l `u=(0,−sinb_l,cosb_l)`，奇l取负；与径向点积0、与切向点积交替+1/−1（对应PDF红箭头：顶→、右上↖、右↓、右下↗、底←、左下↘、左↑、左上↙，允许整体绕轴转角θ）。位置仍Rr2.375in圆上每45°一颗，不改变轨道。外环内孔半径.0238125world、轴杆半径.014world→径向间隙.0098125world≈.98125mm；这是套在杆上的带孔径向磁环，**不是轴承**。当前广义坐标只含θ与3个α_j，未求解孔间隙平移/倾斜。

**v3.22三环各自独立+OC预设/扫参**：活动参数改为`ocStatorDampingA/B/C`、`ocStatorInitialRpmA/B/C`、`ocStatorPhaseA/B/C`（不再有共用`ocStatorDamping`）。初态α_j=β_j+phase_j、ω_j=initialRpm_j·RPM；积分式每环各用c_sj并累加其热。3个OC预设仅改oc*：coast(80rpm,.6mN,τ0,c_s默认)、drive(同前但τext+5mN·m外功单列)、kick(80rpm,c_r/c_s全0,τ0一次初动能)。`__rotorLab.ocNative.runScan()`用当前N/定子参数扫初速{0,80,160}×外驱{−5,0,+5}mN·m×c_r{.2,.6,2}mN=27组，每组初态积分.5s(500×.001s)，返回末速、三环末速、外热残差等并导出CSV（27行）；运行前后恢复OC参数，不动lab。QA实测27组最大|残差|14.78015µJ、0guard、12正外驱组work>0、CSV6095B；参考80rpm/0/.6末速26.3813rpm、三环−131.698/−19.959/−147.670；单步耗散率独立校验相对差1.99e-6。

**v3.21 OC参数与lab参数彻底分层**：OC新增并实际使用`ocRotorInitialRpm`（默认80rpm）、`ocRotorDamping`（.0006N·m·s/rad）、`ocRotorDrive`（0N·m）、`ocRotorPhaseDeg`（0°）以及既有`ocStatorDamping`。`resetSim`仅OC分支取ocRotorPhaseDeg/ocRotorInitialRpm；`physicsStep`仅OC分支取ocRotorDamping/ocRotorDrive；OC下`tauHyp=0`，三环仍独立α_j。`applyLayoutMode`不再临时改写lab的initialRpm/damping/drive/phaseDeg/hypothesisMode，切回原样保留。面板OC专属滑条范围：ω₀0–300rpm默认80、c_r0–20mN·m·s/rad默认.60、τext−20..+20mN·m默认0、θ₀0–90°默认0、c_s0–0.2mN·m·s/rad默认.04；OC外驱正功单独累加`sim.work`并计入能量残差，是外部注入不是无源/假说。OC模式还隐藏lab磁矩箭头开关、夹心模型notes、调优状态与理想匀速按钮。QA独立状态试验：OC=135rpm/c5.5mN/τ+12mN·m/θ18°→.24s后外功26.09mJ、热120.83mJ、假说功0、残差−37.26µJ/初能116.5mJ≈.032%，同时lab仍0/.012/0/22.5°/true；恢复默认后长时衰减/残差原结论不变。

**v3.20独立OC面板/边数参数（默认8，可改9/10等）**：OC模式不再显示lab的`01夹心磁路/02磁路/03动力学`与一键调优卡；这些section加`.lab-only-section`，CSS在`body[data-layout="oc"]`下`display:none`，同时`#ocControls`显示（lab反向隐藏）。OC控件：外圈每层固定**3枚**R834DIA径向带孔环，占圆周**13均分点位**，由A/B/C槽位0..12调节（固定读数3枚·13点位）；中间转子参数`ocRotorSides`默认**8**（8枚D48↔正8边形/八卦盘），可调整数3–16。`physics.configure`取`Nr=clamp(round(params.ocRotorSides),3,16)`，`rotorBase[l]=2πl/Nr`，每颗位置Rr(cos b_l,sin b_l)、D48圆柱轴向沿切向，点偶极、力矩/能量账本、场、可见D48红蓝几何数与HUD/摘要全部随N；改边数走`reconfigureOcGeometry→physics.configure→rebuildOcVisuals→resetSim`。默认8的切向交替在环上闭合无缝；奇数N（如9）`s_l=(-1)^l`绕一圈最后l=N−1为偶，与l=0同+切向，必然有**一处同号接缝**，页面明示，不把它冒充完美交替。此参数不更改lab的`statorCount/rotorCount/pattern`；切回lab原10/12等值恢复。

## 3. 参数化磁体与自由角度

坐标（物理SI，数值在`physics`内）：转子8颗

\[
b_l=2πl/8,\quad l=0..7,\qquad
\mathbf r_l(\theta)=(0,R_r\cos(b_l+\theta),R_r\sin(b_l+\theta)),
\]

\[
\mathbf m_{r,l}=m_r\,R_x(\theta)\,(0,\ -\sin b_l\,s_l,\ \cos b_l\,s_l),\quad s_l=(-1)^l,
\]

即**轴向D48横卧、N端交替切向**（不是径向交替）。在局部(y,z)面，`u_l=(−sinb_l s_l,cosb_l s_l)`：径向点积0，切向点积=s_l。磁矩大小m_r不变，只改方向。局部x=0是转子盘中心面，转盘质量近似均匀薄盘加磁体后取`Irotor=.00115 kg·m²`（原粗估，未实测）。

定子3枚（A/B/C对应j=0/1/2）：

\[
\beta_j=\frac{360°\cdot slot_j}{13},\quad
\mathbf r_{s,j}=(h_j,\ R_s\cosβ_j,\ R_s\sinβ_j),\quad
\mathbf m_{s,j}=m_s(0,\ \cosα_j,\ \sinα_j).
\]

`m_s=m_R834DIA(0,cosα_j,sinα_j)`是径向/直径充磁：N在相对弧侧、S在另一侧。`α_j`是每枚带孔环绕竖直杆的独立转角；初值`α_j(0)=β_j`（红色N弧侧指向径向外）。环孔半径`.0238125world`大于杆半径`.014world`，径向间隙`.0098125world`，可滑动/偏摆/转动且无轴承（`OC_CONST.statorHolder='loose clearance on screw / no bearing'`）；当前模型只把α_j和ω_j列为状态，间隙的径向平移/倾斜未积分。世界坐标对照：x_world=-R_s cosβ_j,z_world=R_s sinβ_j。定子磁矩点取中心，高度`h_j=height_mm/1000 m`。固有参数只取图纸可直接读出的几何/体积；**未测图纸以外的微观磁化分布、夹具惯量/间隙摩擦**。

## 4. 动力学（只含点偶极势能+黏滞，无隐功率）

\[
U(\theta,\{\alpha_j\};\{h_j,\beta_j\})
=\frac{\mu_0}{4π}\sum_{l=0}^{7}\sum_{j=0}^{2}
\left[
\frac{\mathbf m_{r,l}\cdot\mathbf m_{s,j}}{r_{lj}^3}
-3\frac{(\mathbf m_{r,l}\cdot\mathbf r_{lj})(\mathbf m_{s,j}\cdot\mathbf r_{lj})}{r_{lj}^5}
\right],
\quad \mathbf r_{lj}=\mathbf r_{s,j}-\mathbf r_{r,l}
\]

代码用`physics.potential(theta, ocAngles)`同一对偶极势能；局部散度/能标与原来的实验室夹心模型相同公式，只换位置/体积/层配置。广义力矩：

\[
\tau_\theta=-\partial_\theta U,\qquad
\tau_{\alpha_j}=-\partial_{\alpha_j}U_j.
\]

积分采用显式子步（外部步h=.0005s内部切到h≤1e-4s，OC模式5子步；步数保护检查转子与三环角速度）。演化：

\[
\dot\theta=\omega,\quad I_r\dot\omega=\tau_\theta-c_r\omega+\tau_{\rm drive}+\tau_{\rm hyp},
\]
\[
\dot\alpha_j=\omega_j,\quad I_s\dot\omega_j=\tau_{\alpha_j}-c_s\omega_j.
\]

OC默认进入时：转子初速=80rpm，`c_r=.0006 N·m·s/rad`，`c_s=.00004 N·m·s/rad`，`hypothesisMode=false`（**无假说供能**），`drive=0`，三环初角速0。`I_r=.00115`、`I_s=2.4e-6 kg·m²`是按几何rough estimate的显示动力学参数，**非原机实测惯量**；可以换参数重跑，不应把本模型数值讲成原机性能。`ocStatorDamping`滑杆0–.2mN·m·s/rad已改名“定子环间隙滑动/转动阻尼”，仅作用于粘滞转动项-c_sω_j，**不是轴承，也不代表径向滑动耗散已被建模**。进入OC时保存lab的initialRpm/damping/hypothesisMode/phaseDeg，切回lab原值恢复，statorCount等原参数不变。

能量账本（HUD每帧）：

\[
E_{\rm mech}=\frac12 I_r\omega^2+\sum_j\frac12 I_s\omega_j^2+U-U_{\rm min},
\]
\[
R_{\rm num}=E_{\rm mech}-(E_0+W_{\rm drive}+W_{\rm hyp}-Q_{\rm heat}).
\]

`Q_heat`同时累计转子`c_r ω²`与三环`c_sΣ ω_j²`的梯形积。因为只存在磁势能+黏滞，若数值正确，R应≈0；残差是本版积分误差，不是漏算能源。

## 5. 操作与显示

- 参数面板最上“00 整机布局”：下拉`layoutMode`从`lab`切到`oc`。默认`lab`保持v3.14原行为不变。
- 切到oc：标题改“OC MPMM 磁轮”；原夹心台、支撑、轴、定子圆环及3D场线/等磁密面隐藏；新的水平透明转子盘、**8个红端N/蓝端S的D48轴向充磁横卧圆柱**、3个带孔红蓝R834DIA径向环（套细杆、有径向间隙）和短竖直支柱显示，**v3.18整组贴近台面**（见§2末）。右侧2D |B|截面改画OC模型。
- 控件：三个高度滑杆`ocHeightA/B/C`；三个槽位`ocSlotA/B/C`(0..12)；三环共用阻尼`ocStatorDamping`。默认槽#0/#4/#8，高度A/B/C=−12/0/+12mm；改变高度/槽位会重新configure、复位。可设为任意独立高度，例−5/+3/+17mm；槽位可独立改（实验时请取不同槽，重合槽会物理重叠）。
- 切回lab：所有原参数/对象/场线与视角恢复；OC表、环隐藏。
- HUD/参数窗`ocReadout`实时显示转子与三环rpm、角度/高度、Krot/K环/U/热/数值残差，并注明“D48轴向横卧、红端N交替切向；R834DIA径向带孔环靠螺杆间隙，当前只积分转动”；公开API `window.__rotorLab.ocLayout`含`group/bench/posts/visual/constants/apply`，`constants`新增rotorPart/rotorMagnetization/rotorMomentPattern/statorMagnetization/statorBoreRWorld/statorScrewRWorld/statorRadialClearanceWorld/statorHolder等。`getTelemetry()`相对高度/角量含义不变。

## 6. v3.19实测（轴向D48/切向交替 + 径向带孔环；点偶极模型，不冒充实验）

QA范围（v3.15基线，v3.18仍测）：默认lab所有老断言仍通过；切oc后实测`Ns=3,Nr=8`，桌板2.159×1.9685world，转子8磁体、3环各含红/北半+蓝/南半/轴。v3.15当时组在worldy=0，相对高度−.12/0/+.12→world y同值；**v3.18降姿后**旋转组整体lift=−.70world：相对pivot.position.x仍−.12/0/+.12，世界y变[−.82,−.70,−.58]，转子中心−.70；A/B/C槽0/4/8→间隔110.769/110.769/138.462°。改变高度−5/+3/+17mm→world y[−.75,−.67,−.53]、B槽4→5：physics/pivots/readout同步。切回lab，原10/12、damping.012、hypothesisMode=true、phase22.5°等全部恢复，field lines可见，无page error。

**v3.19磁化方向修正后的自由三环**：从80rpm转子初速、三环0起（0.96s，OC默认无隐源）：

| t(s) | 转子rpm | 三环rpm(A/B/C) | K环(mJ) | 热(mJ) | 数值残差(µJ) |
|---:|---:|---|---:|---:|---:|
| .12 | 66.333 | +36.544/−346.086/−210.882 | 2.179 | 7.839 | −3.771 |
| .48 | 27.839 | −157.349/+29.355/−176.617 | .748 | 37.203 | −.680 |
| .96 | 7.419 | −40.374/−18.981/−31.728 | .0394 | 42.642 | −1.358 |
| 6.00 | .0254 | −.111/−.075/−.082 | ≈0 | 43.0468 | −1.401 |

长时21行最大|残差|约1.418µJ；短时瞬态最大约3.77µJ（相对初始机械能约44mJ量级，有限步长误差）。**重要负结果**：在这组轴向D48交替切向+径向带孔环点偶极/惯量/黏滞默认下，转子80rpm起动的能量经正负交替的瞬态交换后衰减；6s内三环/转子都贴近0rpm，没有模拟出“加速到某稳定转速后一直转”。因此本版完成的是布局、横卧磁体取向、可调高度、径向环间隙与转动动力学类比，不是复现原视频异常或验证额外能量。原因可能含：真实有限尺寸磁体、非均匀充磁、3D边缘场、螺杆孔间隙的径向滑动/倾斜/碰撞、无轴承的摩擦/锁存、涡流等本模型未校准。不能凭κ把残差改正。

## 7. 可证伪预测/后续

1. **常规零增益基线**：无驱动/无隐源，OC闭合状态周期内R应≈0；v3.19短时瞬态最大|R|约3.8µJ、长时最大约1.42µJ（积分误差，不是能源）。若把黏滞调为零，理想保守总机械能应恒定（数值误差内）；有黏滞时机械能转热，不能持续向外输出。
2. **真实可用输出**必须测电/机械输出、热、磁体温升/退磁、轴承功率；若观察到持续旋转，先排除隐藏驱动/角磨机残留/磁体退磁放能。本版不把视频/历史网页当合格计量。
3. **敏感性**：三环初相位、磁化方向（径向/轴向或边沿非均匀）、惯量、阻尼、槽位选择、各高度差会改变瞬态转矩/转速比；这些应作为待拟合/待测参数给出CI，而非先固定后再把残差解释成额外能量。

### 本次检索到的公开口径（供继续核验，非本模型背书）

- [studfile OC MPMM archive](https://studfile.net/preview/8196430/)：历史作者称“anomaly/artifact”；同页列独立复刻“showed rotation, but not self-rotation or acceleration”。
- [K&J D48DIA](https://www.kjmagnetics.com/d48dia-neodymium-diametric-cylinder-magnet?cat=190)：1/4in直径×1/2in厚diametric（**本页也说明同尺寸轴向型号为D48；本项目转子用D48，不用D48DIA**）。
- [K&J magnetization direction](https://www.kjmagnetics.com/blog/magnetization-direction)：轴向N/S在两平面端，D48为轴向例子。
- [K&J R834DIA](https://www.kjmagnetics.com/r834dia-neodymium-diametric-ring-magnet)：1/2×3/16×1/4in ring, diametric。
- 第一手图纸的PDF元数据/尺寸见§1；视频帧仅作观察参考，未作为能量测量。

---

## 8. v3.28 增补：OC-EF 地磁模块与审计工具（不改本页几何与默认衰减结论）

- **新增（默认关闭）OC-EF 地磁耦合**：均匀静场（25–65 µT，默认 50 µT、倾角 60°、偏角 0°）+ 单频扰动 `B_ac=A·sin(2πft)·ŷ` + 点线圈（中心 (0, 0.22 m, 0)、法线 +y）与 LR 负载电路。势能 `U_earth`、线圈电感储能 `½LI²` 入账，`W_env` 单列为外部显式输入；静态地磁只提供保守势 `−m·B`。默认无外驱/无假说时“6 s 内衰减到近 0 rpm”的结论不变。公式与判据见 [FORMULAS_v328.md](FORMULAS_v328.md) §4–§6，界面/实测见 [VIDEO_REVIEW_v328.md](VIDEO_REVIEW_v328.md)。
- **新增审计工具**（§7 仍只做转动 `α_j`）：转子库仑 `τ_c·sgn(ω)` 与涡流 `k_e·ω` 通道（默认 0，热分项）；零外驱闭环实验A（16 组×0.8 s，maxKeep 0.1196、全衰减）；有限尺寸分段（每枚 n 段，默认 4，RMS 差 8.35%）；Casimir 数量级；A/B/C 三组对照（B 负载电能来自转子动能、比值 1.00003；C−B 为保守势相位/散热差，闭合差 0.022%）。环的径向滑动/倾斜、磁滞、温升/应力仍**未建模**（见 [ROADMAP_v329.md](ROADMAP_v329.md) P0-2/3/4）。
- **默认参数未变**：进入 OC 仍为 80 rpm、`c_r=0.0006`、外驱 `+50 mN·m`、三环 `c_s=0.00004`、高度 6/12/18 mm、槽 0/4/8；`index.html` v3.28.0 默认关闭新模块时与 v3.27 基线逐位一致。

# 磁动机仿真台 公式全集与推导核对（v3.28.0）

> 对应源码：`src/app.js`（v3.28.0，commit `21ae14c`），单文件 `index.html` **2,590,890 B**，SHA-256 `252fb15f1d894a54256c467a57935ecca5288eb90310e325b65007fb2c9133c5`。
> 实测来源：`_check/repro/oc-audit-v328.json`（`node _check/repro/probe_oc_v328_audit.mjs` 生成，页面版本 3.28.0）。
> 定位：这是「源码里实际在算什么」的公式总账。凡公式都给出 `src/app.js` 中的函数名；凡数字都来自构建产物或探针 JSON，不手填。**证据等级**：本页公式是**模型实现**，不是对真实装置或新物理的证明。
> 配套阅读：[VIDEO_REVIEW_v328.md](VIDEO_REVIEW_v328.md)（视频建议↔实现↔判据）、[PARAM_LOG.md](PARAM_LOG.md)（参数台账）、[OC_MPMM_LAYOUT.md](OC_MPMM_LAYOUT.md)（几何来源）、[ROADMAP_v329.md](ROADMAP_v329.md)（下一版候选）。

---

## 0. 符号、单位与约定

全部物理量用 SI 单位在「物理坐标系」中计算，只在渲染时换算到 three.js 世界坐标。

| 符号 | 含义 | 单位 | 源码位置 / 默认值 |
|---|---|---|---|
| `θ` | 转子机械转角（绕物理 x 轴） | rad | `sim.theta`；OC 初值 `ocRotorPhaseDeg`（默认 0°） |
| `α_j`, j=A,B,C | 第 j 枚定子环自转角（绕 x 轴） | rad | `sim.ocAngles[j]`；初值 `槽位角 β_j + ocStatorPhaseA/B/C`（相位默认 0°） |
| `ω`, `ω_j` | 转子 / 环角速度 | rad/s | `sim.w`, `sim.ocOmega[j]`；`RPM = 2π/60`，`rpm = ω/RPM` |
| `h` | 积分步长 | s | 默认 `H_STEP = 0.0005` s；审计脚本用 0.001 s；OC 中 h>1.01e-4 自动等分子步 |
| `I_r`, `I_s` | 转子 / 单环等效转动惯量（**图纸量级估算，非实测**） | kg·m² | `OC_CONST.Irotor = 0.00115`；`OC_CONST.Isecondary = 2.4e-6`；lab 为 `PHYS_CONST.Irotor = 0.0320` |
| `c_r`, `c_sj` | 转子粘滞 / 第 j 环粘滞系数 | N·m·s/rad | `ocRotorDamping = 0.0006`；`ocStatorDampingA/B/C = 0.00004` |
| `τ_c`, `k_e` | 转子库仑摩擦（N·m）、涡流阻尼（N·m·s/rad） | — | `ocRotorCoulomb = 0`、`ocRotorEddy = 0`（默认关，不改旧基线） |
| `τ_ext` | 显式外驱力矩 | N·m | `ocRotorDrive = +0.05`（＝+50 mN·m，默认外驱注入态，不是自持） |
| `m_r`, `m_s` | 单枚转子磁体 / 单枚定子环磁矩幅值 | A·m² | `physics.mr`, `physics.mo`；由 `Br·V/µ0` 得出，见 §1 |
| `B`, `B(t)` | 地磁场矢量（含扰动） | T | `ocEarthField(t)`，默认 50 µT、倾角 60°、偏角 0° |
| `A_c` | 拾取线圈面积 | m² | `ocEfAreaCm2 = 1`（cm² → ×1e-4） |
| `N_t` | 拾取线圈匝数 | 匝 | `ocEfTurns = 1000` |
| `R_c`, `R_L`, `L` | 线圈电阻、负载电阻、线圈电感 | Ω, Ω, H | `ocEfRcoil = 10`、`ocEfRload = 10`、`ocEfLcoilMh = 10`（→ 1e-2 H） |
| `Ψ`, `e`, `I` | 线圈磁链（Wb·匝）、感应电动势（V）、电流（A） | — | `ocCoilFlux`、`sim.efEmf`、`sim.efCurrent` |
| `K = µ0/(4π)` | 偶极常数 | T·m³/A (=H/m) | `K_DIPOLE = 1e-7`（`MU0 = 4e-7·π`） |
| `τ_mag` | 点偶极磁转矩（= −∂U/∂q） | N·m | `physics.torque`, `physics.ocStatorTorques` |
| `Q`, `W_ext`, `W_env` | 累计热、外驱功、环境时变场功 | J | `sim.heat`, `sim.work`, `sim.efEnvWork` |

**坐标**：物理系 `x` 为竖直高度，`y-z` 为转子平面（极角 `b` 从 +y 起、向 +z 转）；three.js 场景中物理 `x → 世界 y`（Y 向上），`OC_CONST.rotorPlaneYWorld = −0.70` 仅为显示平移。地磁倾角 `I` 自水平面量起、偏角 `D` 自 `+y` 向 `+z` 量起。

---

## 1. 几何常量与磁矩（`OC_CONST`、`physics.configure`）

| 量 | 图纸值 | 代码 / 换算 | 数值 |
|---|---|---|---|
| 槽数 | 13 等分 | `OC_CONST.slots = 13` | 槽角 360°/13 = 27.6923° |
| 转子磁体 | K&J **D48**，⌀1/4 in × 1/2 in，轴向充磁，横卧 | `rotorMagRWorld = 0.125×0.254`、`rotorMagThickWorld = 0.5×0.254` | ⌀6.35 mm × 12.7 mm；`V_r = π(0.0254×0.125)²(0.0254×0.5) = 4.021991e-7 m³` |
| 定子环 | R834DIA，⌀1/2 in × ⌀3/16 in 孔 × 1/4 in，直径充磁 | `statorOuterRWorld = 0.25×0.254`、`statorBoreRWorld = 0.09375×0.254`、`statorThickWorld = 0.25×0.254` | 外径 12.7 mm、内径 4.7625 mm、厚 6.35 mm；`V_s = π[(0.0254×0.25)²−(0.0254×0.09375)²](0.0254×0.25) = 6.912796e-7 m³` |
| 转子轨道半径 | 2.375 in | `rotorOrbitM = 0.0254×2.375` | 0.060325 m |
| 定子轨道半径 | 3.375 in | `statorOrbitM = 0.0254×3.375` | 0.085725 m |
| 磁矩幅值 | `m = Br·V/µ0` | `physics.configure`：`this.mr = p.br*rotorVolumeM3/MU0`，`this.mo = p.br*statorVolumeM3/MU0` | `Br=1.3 T`：**m_r = 0.4160778 A·m²**、**m_o = 0.7151337 A·m²**；`m_o/m_r = V_s/V_r = 1.71875` |
| 默认槽位 | #0/#4/#8 | `ocSlotA/B/C` | 互斥；默认槽角 `β = 0, 2π·4/13, 2π·8/13` |
| 默认高度 | 离台 +6/+12/+18 mm | `ocHeightA/B/C = −10/−4/+2 mm`（相对转子面；转子面离台 16 mm） | 物理坐标 `stator.x = ocHeightM[j]` |

**磁矩方向**（`dipoleUnit(base, l, pattern)`）：

- 转子（OC 默认 `alternating tangential`）：第 `l` 枚基角 `b_l = 2πl/N_r`，符号 `s_l = (−1)^l`，随转子转 `θ`：
  ```
  u_l(θ) = s_l·(0, −sin(b_l+θ), cos(b_l+θ))
  m_l(θ) = m_r·u_l(θ)
  ```
- 定子环（径向/直径充磁，随环自转 `α_j`）：
  ```
  u_j(α_j) = (0, cos α_j, sin α_j),   m_j(α_j) = m_o·u_j(α_j)
  ```
- 点偶极的 x 分量为 0，因此下文的磁矩、地磁场点积均只在 y-z 平面进行。

---

## 2. 静磁点偶极模型

### 2.1 二体偶极势能（`physics.potential`）

对磁矩 `m_1, m_2`、相对位矢 `r = r_2 − r_1`：

```
U_pair = K·[ (m_1·m_2)/r³ − 3 (m_1·r̂)(m_2·r̂)/r³ ],   K = µ0/(4π) = 1e-7
```

`physics.potential(theta, ocAngles)` 对 `N_r` 枚转子 × `N_s` 枚定子（OC 为 8×3；lab 为 Nr×2Ns）求和，写成无量纲化形式：

```
U(θ, α) = K·m_o·m_r · Σ_l Σ_s [ u_l·u_s − 3(u_l·r̂_ls)(u_s·r̂_ls) ] / r_ls³
r_ls = (r_s − r_l),  r_l = (0, R_r cos(b_l+θ), R_r sin(b_l+θ)),  r_s = (x_s, R_s cos b_s, R_s sin b_s)
```

- `N_r`、槽位、初相位由 `configure(p)` 设置；`findUmin()` 在 `N=1440` 个等分 θ 上取最小值 `Umin`，机械势能记为 `U_rel = U − Umin`。
- 显示用场 `fieldAt()` 是同一偶极式的叠加，带软化长度（默认 0.014，world 单位）避免采样点落在偶极上奇异；**不参与势能/力矩计算**。

### 2.2 磁力矩（`torque`、`ocStatorTorques`）

```
τ_mag(θ, α) = −∂U/∂θ
τ_mag,j(θ, α) = −∂U/∂α_j
```

实现一律用中心差分：`h_d = 1e-5 rad`，`τ = −[U(q+h_d) − U(q−h_d)]/(2h_d)`；三环各做一次单变量差分（`ocStatorTorques` 顺带 `syncOcDipoles(aa)` 把偶极姿态写回）。外环的力矩只做转动广义力，不含径向滑动/倾斜自由度。

### 2.3 有限尺寸一阶分段（`ocFinitePotential`、`ocFiniteTorque`，实验C）

把每枚磁体沿其磁化轴等分为 `n` 段（`ocFiniteSeg ∈ [1,16]`，默认 4），每段磁矩 `m/n`，段中心在 `[−L/2, +L/2]` 上等距：

```
r_k = r_mag + ((k+0.5)/n − 0.5)·L·u,   k = 0..n−1
L_rotor = 12.7 mm (D48 长度),   L_stator = 12.7 mm (R834DIA 直径 = 2×外半径 ×0.1)
U_finite(θ) = K·(m_o/n)(m_r/n)·Σ_l Σ_s Σ_{k,q} [u_l·u_s − 3(u_l·r̂)(u_s·r̂)]/r³
τ_finite(θ) = −[U_finite(θ+h_d) − U_finite(θ−h_d)]/(2h_d)
```

注意：环的“磁化轴”按径向（从几何中心沿 u_j 堆 L_s）；对直径充磁环这是把半环压成轴向线源的**一阶近似**，不是环内真实磁化分布。文档与界面都注明「非 FEM/BEM」。

---

## 3. OC 动力学与积分（`physicsStep`）

### 3.1 连续方程

```
I_r·ω̇ = τ_mag + τ_earth + τ_ext − c_r·ω − τ_c·sgn(ω) − k_e·ω + τ_coil   (+ τ_hyp，仅 lab 非零；OC 恒 0)
I_s·ω̇_j = τ_mag,j + τ_earth,j − c_sj·ω_j            (j = A,B,C)
θ̇ = ω,   α̇_j = ω_j
```

- `τ_earth`、`τ_coil` 在 §4；OC 动力学不含 lab 的假说项（进入 OC 时 `sim.hypG=0, hypPowerW=0`）。
- 默认参数：`ω₀ = 80 rpm`、`c_r = 0.0006 N·m·s/rad`、`τ_ext = +0.05 N·m`（`ocPreset 'drive'` 自动应用）、`c_sj = 0.00004 N·m·s/rad`、`ω_j(0)=0`。`ocPreset 'coast'` 把 `τ_ext` 置 0。

### 3.2 离散更新（显式 Euler + 位置用新速度；OC 子步）

在一个子步 `h` 内，`q_n=(θ_n, α_n)`、`ω_n, ω_{j,n}` 为旧态：

```
q_tot     = τ_mag(q_n) + τ_earth,rotor(q_n, t_n)
ω_{n+1}   = ω_n + (h/I_r)·[q_tot + τ_ext + τ_coil − c_rω_n − τ_c·sgn(ω_n) − k_eω_n]   （lab 另加 τ_hyp）
ω_j,n+1   = ω_j,n + (h/I_s)·[τ_mag,j(q_n) + τ_earth,j(q_n,t_n) − c_sj·ω_j,n]
θ_{n+1}   = θ_n + h·ω_{n+1}
α_j,n+1   = α_j,n + h·ω_j,n+1
t_{n+1}   = t_n + h
```

- 真正写进 `sim` 时 `θ/α` 超过 1e4 rad 就减去 `floor(x/2π)·2π`；|ω| > `maxOmega`（OC 为 800 rad/s，lab 为 260）或 `ω_j` 超限或线圈电流 |I|>1e4 A 时置 `sim.guard = true`、暂停播放。
- OC 步长保护：`h > 1.01e-4 s` 时拆成 `ceil(h/1e-4)` 个等长 `h/n` 子步（逐步调用自身，直到不触发）。
- 力/阻尼/库仑/涡流/线圈反作用全部用**旧速度** `ω_n` 显式；位置推进用新速度。所以这是混合显式格式，精度一阶、时间反演不对称，数值残差量级见 §8。

### 3.3 热与功（同一步内累加）

```
粘滞热   ΔQ_visc,r = c_r·½(ω_n² + ω_{n+1}²)·h          （梯形）
环比     ΔQ_visc,j = c_sj·½(ω_j,n² + ω_j,n+1²)·h
库仑热   ΔQ_C = τ_c·|ω_n|·h
涡流热   ΔQ_eddy = k_e·ω_n²·h
线圈热   ΔQ_coil = I_{n+1}²·(R_c + R_L)·h              （分项：线圈焦耳 I²R_c，负载焦耳 I²R_L）
外驱功   ΔW_ext = τ_ext·½(ω_n + ω_{n+1})·h
热归集   sim.heat = Σ(粘滞+库仑+涡流+线圈)，同时保留分项 heatVisc/heatCoulomb/heatEddy/heatCoil
```

`lab` 布局另有假说项（`hypPower/hypG/hypSpeedFactor`），不属于本文件范围；OC 内上述分项与 `sim.work` 一一对应。

---

## 4. OC-EF 地磁场与拾取线圈（默认关；开启才进入动力学与账本）

### 4.1 地磁矢量（`ocEarthField(t)`、`ocEarthDistDerivative(t)`）

开启条件：`layout==='oc' && ocEfOn`；屏蔽时 `ocEfShield=true` 令 `B→0`（同时令扰动为 0）。设 `B₀ = ocEfBearthUT·1e-6`、`I = ocEfInclDeg`、`D = ocEfDeclDeg`、`A_d = ocEfDistUT·1e-6`、`f_d = ocEfDistHz`：

```
地磁静态分量   B_x = −B₀·sin I       （竖直分量，按代码符号沿 −x）
               B_y =  B₀·cos I·cos D
               B_z =  B₀·cos I·sin D
时变扰动       B_y(t) += A_d·sin(2π f_d t)           （扰动沿 +y = 线圈法线方向）
dB/dt          dB/dt = (0, A_d·2πf_d·cos(2πf_d t), 0)  （仅扰动的显式时间导数，屏蔽或 A_d=0 时为 0）
```

即 `ocEarthField` 返回 `[Bx, By, Bz]`；`ocEarthDistDerivative` 返回 `[0, Ȧ_d, 0]`。默认 `I=60°, D=0°, B₀=50 µT` → `B = (−43.30, +25.00, 0) µT`（探针 `efStatic` 实测）。

### 4.2 磁势与地磁力矩（`ocEarthPotential`、`ocEarthTorques`）

偶极在静场中的势能 `U = −m·B`（x 分量因磁矩 x=0 自动为 0）：

```
U_earth(θ, α, t) = −m_r·Σ_l (u_{l,y}B_y + u_{l,z}B_z)
                 − m_o·Σ_j (cos α_j·B_y + sin α_j·B_z)
```

对广义坐标求负梯度得力矩（`B_y, B_z` 取 `ocEarthField(t)` 当前值，**包含扰动瞬时场**）：

```
τ_earth,rotor = m_r·Σ_l (u_{l,y}·B_z − u_{l,z}·B_y)
τ_earth,j     = m_o·(cos α_j·B_z − sin α_j·B_y)
```

校验：与 `−∂U_earth/∂θ`、`−∂U_earth/∂α_j` 的中心差分一致；整圈闭合积分 `∮τ_earth dθ ≈ 0`（探针 `_scratch/probe_earth_check.mjs` 实测三环相对误差 ~1e−10、转子整圈 −3.3e−22 J）。因 `U_earth` 只依赖磁矩取向，它是**保守**势；静态地磁不能净输出能量。

### 4.3 时变场的显式功（`ocEarthDipoleEnvPower`）

```
P_env,dip(t) = ∂U_earth^exp/∂t = −Σ_l m_r·(u_l·dB/dt) − Σ_j m_o·(u_j·dB/dt)
             （源码返回 −Σ m·dB_ac/dt）
```

### 4.4 线圈磁链、感应电动势与 LR 电路（`ocCoilFlux`、`physicsStep`）

线圈为**点线圈**：中心 `c = (0, 0.22, 0)` m、法线 `n̂ = (0, 1, 0)`（`OC_CONST.efCoilCenterM/Normal`）。

```
B_coil(θ,α,t) = Σ_rotor B_dip(r_c; m_l) + Σ_ring B_dip(r_c; m_j) + B_earth(t)
  其中 B_dip(r; m) = K·[3(m·r̂)r̂ − m]/r³，r = c − r_source
Ψ(θ,α,t) = N_t·A_c·(B_coil·n̂)                     （A_c = ocEfAreaCm2 × 1e-4 m²）
```

每步（在状态更新之前）用后向差分：

```
Ψ_n   = ocCoilFlux(θ_n, α_n, t_n)
dΨ    = (Ψ_n − Ψ_{n−1}) / h        （Ψ_{n−1} 存于 sim.efFluxPrev，reset 时初始化为 Ψ(0)）
e_n   = −dΨ                         （sim.efEmf；感应电动势）
```

- **开路**（`ocEfCoilMode='open'`）：`I_{n+1} = 0`，`e_n` 仍记录但不产生热/反作用。
- **闭路接负载**（`'load'`）：`R_tot = R_c + R_L`，`L = ocEfLcoilMh·1e-3` H，后向 Euler 解 `L·dI/dt + R_tot·I = e`：

```
I_{n+1} = [ I_n + (h/L)·e_n ] / [ 1 + (h/L)·R_tot ]      （L=0 极限：I_{n+1} = e_n/R_tot）
E_coil  = ½·L·I²
ΔQ_coil = I_{n+1}²·R_c·h     （sim.efCoilJoule / heatCoil）
ΔQ_load = I_{n+1}²·R_L·h     （sim.efLoadJoule / heatCoil）
```

数值保护：|I|>1e4 A 触发 guard。

### 4.5 Lenz 反作用与线圈取走功

把 `dΨ` 拆成转子/环运动贡献与外部时变场贡献：

```
dΨ_motion = dΨ − dΨ_exp,   dΨ_exp = N_t·A_c·(dB_ac/dt·n̂)
τ_coil = I_{n+1}·(dΨ_motion/dt)/ω_n = I_{n+1}·(dΨ_motion)/(ω_n·h)     （ω_n≠0 时；加到转子方程 +τ_coil）
```

符号：正 `ω`、磁链随运动增加（`dΨ_motion>0`）时，`e<0 → I<0`，故 `τ_coil<0` 为制动（Lenz）；能量从转子取走：

```
W_coil,out = ∫ (−τ_coil·ω) dt  ≈  Σ [ −τ_coil·½(ω_n+ω_{n+1})·h ]   （sim.efMechWork，取负号后累加）
```

恒等式（连续）：`W_coil,out = Q_load + Q_coil + ½L·I²`。实测比值 1.00003（§8）。

### 4.6 环境时变场输入（`sim.efEnvWork`）

```
ΔW_env = [ P_env,dip(t_n) − I_{n+1}·dΨ_exp/dt|_n ]·h
        = [ −Σ m·dB_ac/dt − I·dΨ_exp/dt ]·h
```

即偶极项（外部时变场对机械自由度的显式功）+ 线圈项（外部时变场经线圈对电路做的功 `e_exp·I = −I·dΨ_exp/dt`）。**两项都只入 `W_env`，是显式外部输入，不计作自持。**

### 4.7 读数层稳态估算（`ocEfDerived`、`formatOcEfReadout`；不进入动力学）

在转速 `rpm=|ω|/RPM`、`f=rpm/60` 下：

```
Φ_max = N_t·B₀·A_c,   ε_peak = 2π·f·Φ_max,   ε_rms = ε_peak/√2
Z = √[(R_c+R_L)² + (2πfL)²],   I_rms = ε_rms/Z
P_load = I_rms²·R_L,   P_coil = I_rms²·R_c,   τ_back = (P_load+P_coil)/|ω|
P_inst = I²(R_c+R_L),   |τ_earth|_ceil = N_r·m_r·B₀   （全部磁矩与 B 对齐时的上界）
```

> 注意：4.7 是单频正弦稳态口径（忽略倾角对感应项的投影、忽略偶极场非均匀与波形畸变），只作量级自检；真正的动力学只用 4.1–4.6。默认 80 rpm、50 µT、1000 匝、1 cm²、R_c=R_L=10 Ω、L=10 mH 时：`f=1.3333 Hz`、`Φ_max=5.000e-6 Wb·匝`、`ε_peak=4.1888e-5 V`（rms 2.9619e-5 V）、`I_rms=1.4809 µA`、`P_load=P_coil=2.1932e-11 W`、`τ_back=5.2359e-12 N·m`、`τ_ceil=0.16643 mN·m`（探针 `efStatic`）。

---

## 5. 统一能量账本（`ledgerEnergy`、`resetSim`）

### 5.1 定义

```
E_mech   = K_rotor + K_rings + (U − Umin)
           K_rotor = ½·I_r·ω²
           K_rings = ½·I_s·Σ_j ω_j²                （仅 OC 计入）
U_earth  = §4.2（OC 且 ocEfOn 时；否则 0）
E_coil   = ½·L·I²                              （OC 且 ocEfOn 时；否则 0）
E_total  = E_mech + U_earth + E_coil

E0       = E_mech(t=0) + U_earth(t=0)          （reset 时 I=0 ⇒ E_coil(0)=0）
residual = E_total − ( E0 + W_ext + W_hyp + W_env − Q )
```

其中 `Q = sim.heat`（粘滞+库仑+涡流+线圈全部累计热），`W_ext = sim.work`，`W_hyp` 仅 lab 非零，`W_env = sim.efEnvWork`。OC-EF 关闭时 `U_earth=E_coil=W_env=0`，公式退化为 v3.27 的账本，逐位一致。

### 5.2 连续恒等式（为什么 `W_env` 要这样定义）

对总能量求导，代入动力学与电路方程：

```
dE_mech/dt  = τ_ext·ω + τ_coil·ω − P_loss + Σ(τ_earth 项，被 dU_earth/dt 抵消一部分)
dU_earth/dt = −τ_earth,rotor·ω − Σ τ_earth,j·ω_j − Σ m·dB_ac/dt
dE_coil/dt  = I·e − I²R_tot − I·dΨ_exp/dt       （e = e_motion + e_exp = −dΨ_motion/dt − dΨ_exp/dt）
τ_coil·ω    = I·dΨ_motion/dt
```

相加，机械/势能/电路的保守交换两两抵消，得：

```
d/dt (E_mech + U_earth + E_coil) = τ_ext·ω  +  [ −Σ m·dB_ac/dt − I·dΨ_exp/dt ]  −  P_loss
                                  = P_ext   +   P_env                           −  P_loss
```

因此：**只有 `τ_ext`（外驱）与 `W_env`（显式时变场）两项能净注入能量**；静态地磁只改变保守势 `−m·B` 与轨迹相位；线圈负载耗散来自机械能或环境时变场，且必然伴随 Lenz 反作用。

### 5.3 判据（页面与 CSV 中使用的读法）

- 任何「转速上升」曲线若未同时扣除 `W_ext/W_env/hyp` 并给出残差，不能作为自持证据。
- 残差 `|residual|` 量级应与数值误差底一致（本页实测 ~0.03–2 µJ）；残差随步长减半而收敛才是积分误差，否则先排查符号/漏项/未入账通道（v3.28 的 `efEnvWork` 符号错误就是实例）。
- 若某候选机制要产生净输出，必须出现在上式右侧却未被扣为外部输入——当前源码不存在这样的通道（`τ_ext` 与 `W_env` 两处显式外部输入已单列）。

---

## 6. 审计工具公式

### 6.1 实验A · 零外驱闭环（`runOcZeroDriveAudit`）

```
组数：θ₀ ∈ {0,45,90,135,180,225,270,315}° × ω₀ = ±80 rpm（16 组）；强制 τ_ext = 0、OC 默认 c_r=0.6 mN·m·s/rad、τ_c=k_e=0
每组：steps=800, h=0.001 s ⇒ t_span = 0.8 s
keepRatio = |rpm_final| / rpm₀
anyAccel  = 任意样本 keepRatio > 1.02
verdict   = 全部 keepRatio < 1.02 ? 「未出现自持加速」: 「须先排查初始势能释放/数值误差」
```

附带每组 `dE_mJ = E_total − E0`、`res_uJ`、`reversed`（是否反向穿越 0）与 CSV。

### 6.2 多目标指标（`formatOcObjectives`）

```
E_kick   = ½·I_r·ω₀²                       （初始拨动能，估算）
τ_ripple = max τ_mag(θ) − min τ_mag(θ)     （180 个等分 θ 的峰峰值；只含磁转矩，不含地磁/线圈）
τ_rms    = √( mean_i τ_mag(θ_i)² )
P_loss  = c_r·ω² + τ_c·|ω| + k_e·ω²       （线上瞬时值；不含线圈负载，读数处另列）
温度/应力：本页未建模型；明确不给假精度
```

### 6.3 实验C · 有限尺寸对照（`runOcFiniteAudit`）

```
θ_i = 2π·i/360 (i=0..360，361 点含闭合端点)
maxAbsPoint / maxAbsFinite = max|τ_point|, max|τ_finite|
rmsDiff = √( mean_i (τ_finite−τ_point)² ),  rmsPoint = √( mean τ_point² )
relRms  = rmsDiff / rmsPoint
cycleWorkPoint  = Σ_{i=0}^{359} ½(τ_point,i + τ_point,i+1)·(2π/360)
cycleWorkFinite = 同理（对每枚定子固定 α、只转 θ 的闭合积分；保守 ⇒ 理论 0）
```

### 6.4 实验D · Casimir 数量级（`runOcCasimirAudit`；审计层，无引擎项）

```
F_C = π²·ħ·c·A / (240·d⁴)        （理想平行导体板，零温真空，吸引）
U_C = π²·ħ·c·A / (720·d³)        （= −F_C·d/3）
E_kick(80 rpm) = ½·I_r·(80·RPM)²
ratio = U_C / E_kick(80 rpm)
```

`ħ=1.054571817e-34 J·s`, `c=299792458 m/s`（常量 `HBAR`, `C_LIGHT`）。默认 `d=100 nm, A=1 cm²`：`F=1.30013 mN`、`U=43.3375 pJ`、`E_kick=40.3557 mJ`、`ratio=1.0739e-9`。界面同时给出边界：Casimir 力≠可循环净取能（分离/切换/复位/控制功须计入）；零点能持续提取无可靠证明；拓扑缺陷须过 Noether 审计。

### 6.5 OC-EF 三组对照（`runOcEfCompare`）

```
组：A = 地磁 ON + 线圈开路 + 不屏蔽（earth=true, mode='open', shield=false）
    B = 地磁 ON + 线圈闭路接 R_L + 不屏蔽（earth=true, mode='load', shield=false）
    C = 屏蔽（B=0）+ 线圈闭路接 R_L（earth=true, mode='load', shield=true）
初相位：0/90/180/270° × 3 组 = 12 次；ω₀=80 rpm, τ_ext=0, steps=600, h=0.001 s ⇒ 每组 0.6 s
```

逐组记录：`finalRpm`、`max|I|`、`loadJoule`、`coilJoule`、`heatCoil`、`heatVisc`、`heatTotal`、`efMechWork`、`eMech`、`Ue`、`Ue0`、`E_coil_end`、`dEtotal`、`res_uJ`。

判据公式：

```
① B vs A（来源是否转子动能）：
   circuitEnergyB = loadB + coilJouleB + ½L·I_B,end²
   ratioWorkB     = efMechWorkB / circuitEnergyB      （判据 |ratio−1|<0.01）
   dEmechBA       = mean_A(eMech+Ue) − mean_B(eMech+Ue)
   bSlower        = rpmA − rpmB > 1e-9

② C vs B（静态地磁是否是能源）：
   dErawCB  = mean_C(eMech) − mean_B(eMech)           （屏蔽后机械能差）
   dUeNetB  = mean_B(Ue_end − Ue_0)                   （B 的 −m·B 可逆势能变化）
   dHeatCB  = mean_B(heatTotal) − mean_C(heatTotal)   （热损差）
   dCloseCB = dErawCB − dUeNetB − dHeatCB             （闭合差）
   closePct = |dCloseCB| / |dUeNetB| × 100%
```

判读：`bSlower=true` 且 `ratioWorkB≈1` ⇒ 闭路负载能量取自转子动能并伴随 Lenz 减速；`|dCloseCB| ≪ |dUeNetB|`（实测 0.022%）且 C 不慢于 B ⇒ C−B 差异只是保守势 `−m·B` 引起的轨迹相位/散热反馈，静态地磁无净能量注入。若 B 明显快于 C 且闭合差与 µJ 级势能同量级，才须检查非保守通道；同时按视频提示排除附近电器、输电线、设备与自然地磁扰动。

### 6.6 地磁/扰动自检读数

- `τ_ceil = N_r·m_r·B₀`（`formatOcEfReadout`；默认 0.16643 mN·m）为静态地磁对 8 枚转子的力矩上界；
- `distScaling`（探针）：同一初态下 A_d = 0/1/5 µT、2 Hz、闭路负载 1 s，`W_env` 与 `A_d` 近似线性（7.392 µJ @ 5 µT），残差均与 A_d=0 同底（0.033–0.034 µJ @ 1 s）。

---

## 7. 公式 ↔ 源码函数索引（`src/app.js`，v3.28.0）

| 公式/功能 | 函数或对象 | 备注 |
|---|---|---|
| 常量 `TAU/RAD/RPM/MU0/K_DIPOLE` | 文件顶部 L17–22 | `RPM=2π/60` |
| OC 几何/磁矩常量 | `OC_CONST` | 含 `efCoilCenterM/Normal` |
| 偶极方向 | `dipoleUnit` | alt-tangential / alt-radial / halbach |
| 点偶极势能 | `physics.potential` | OC 8×3；lab Nr×2Ns |
| 转子/环磁力矩 | `physics.torque`、`physics.ocStatorTorques` | 中心差分 1e-5 |
| 地球场/势/力矩/显式功率 | `ocEarthField`、`ocEarthDistDerivative`、`ocEarthPotential`、`ocEarthTorques`、`ocEarthDipoleEnvPower` | §4.1–4.3 |
| 线圈磁链 | `ocCoilFlux` | 点线圈，含全部偶极 + 地磁 |
| 有限尺寸势/力矩 | `ocFinitePotential`、`ocFiniteTorque` | §2.3 |
| 机械能 | `physics.mechEnergy` | 含三环动能 |
| 统一账本 | `ledgerEnergy`、`resetSim` | §5.1 |
| 一步积分/热/功 | `physicsStep` | §3.2–3.3、§4.4–4.6 |
| 线圈电感 | `coilInductanceH` | mH→H |
| 读数层估算 | `ocEfDerived`、`formatOcEfReadout` | §4.7 |
| 实时账本/目标读数 | `formatOcLedger`、`formatOcObjectives`、`updateOcAuditLive` | §5、§6.2 |
| 实验A/C/D/三组对照 | `runOcZeroDriveAudit`、`runOcFiniteAudit`、`runOcCasimirAudit`、`runOcEfCompare` | §6.1、6.3–6.5 |
| CSV 导出 | `ocZeroDriveCsv`、`ocFiniteCsv`、`ocEfCompareCsv` | 行头含全部账本字段 |
| 页面 API | `window.__rotorLab.ocAudit` | §8 复算入口 |

---

## 8. 一致性校验与实测数字（`_check/repro/oc-audit-v328.json`）

### 8.1 数值校验项（可复算）

| 校验 | 方法 | 实测 |
|---|---|---|
| 力矩 = −∂U/∂q | 解析力矩 vs 势能中心差分（θ=0.7, α=[0.3,−0.4,0.9]） | 环相对误差 ~1e−10；转子整圈 ∮τ_earth dθ = −3.3e−22 J |
| 静态地磁保守性 | 整圈积分；U_earth 整圈回到同值 | ≈0（机器精度） |
| 默认关闭回退 | OC-EF 关、库仑/涡流 0 的 6 s 滑行 vs v3.27 | rpm −0.008739、环 [0.06072, 0.02500, 0.04291] rpm、热 43.378974 mJ、E −2.97902 mJ、残差 0.0327 µJ（逐位一致） |
| 损耗分项闭合 | c_r=0.6 mN·m·s/rad、τ_c=0.2 mN·m、k_e=5e-5 N·m·s/rad，0.5 s | Q=39.4502 = 粘滞 38.2084 + 库仑 0.5093 + 涡流 0.7324 mJ；残差 1.24 µJ |
| 实验A | 16 组×0.8 s | maxKeepRatio 0.11956、anyAccel=false、max|res| 2.029 µJ、guard=false |
| 实验C | n=4、361 θ | |τ|max 15.69415 → 15.63458 mN·m；RMS 差 0.68464 mN·m（相对 8.351%）；∮τdθ：−2.646e−13 vs −3.003e−13 J |
| 实验D | d=100 nm, A=1 cm² | F=1.30013 mN、U=43.3375 pJ、E_kick(80rpm)=40.3557 mJ、U/E=1.0739e−9 |
| 三组对照（A/B/C × 4 相位） | 0.6 s, τ_ext=0 | 末速 A 15.37810742 / B 15.37810624 / C 15.46714409 rpm；max|I|：B 17.558 µA、C 18.186 µA |
| B 电路闭合 | efMechWork vs Q_load+Q_coil+½LI² | 6.65838e−10 vs 6.65818e−10 J ⇒ ratioWorkB = **1.0000297**（差 3e−5） |
| C−B 势能对账 | §6.5 ② | dErawCB=+10.467 µJ、dUeNetB=−17.353 µJ（U_earth 由 +1.8435 µJ → −15.5095 µJ）、dHeatCB=+27.824 µJ、dCloseCB=−3.90e−9 J（0.0225%）；C 末速更高 |
| 5 µT/2 Hz 扰动（闭路 1 s） | `efDisturbance` | W_env=+7.3918 µJ、I≈−2.27e−7 A、热线圈 7.4e−4 µJ、负载 3.7e−4 µJ、残差 0.03445 µJ（A_d=0 时 0.033 µJ） |
| 量级自检 | §4.7 默认参数 @80 rpm | f=1.3333 Hz、Φ_max=5.000e−6、ε_peak=41.888 µV、I_rms=1.4809 µA、P_load=P_coil=2.1932e−11 W、τ_back=5.236e−12 N·m、τ_ceil=0.16643 mN·m |
| 页面健康 | `probe_oc_v328_audit.mjs` | pageErrors=[], consoleErrors=[], 切回 lab 参数不变 |

### 8.2 复算方法

```powershell
node build.mjs
node _check/repro/probe_oc_v328_audit.mjs > _scratch/promoted-probe-out/oc-audit-v328.json
# 或直接读取已提交的 _check/repro/oc-audit-v328.json（版本 3.28.0）
pwsh -NoProfile -File tools/verify_local.ps1 -Python "D:/Program Files/Python312/python.exe"
```

页面内：`window.__rotorLab.ocAudit.{ledger, ledgerText, objectivesText, zeroDrive, finite, casimir, efDerived, efText, efCompare}`；`window.__rotorLab.version === '3.28.0'`。

---

## 9. 模型的适用边界（写在公式旁边，防止过度解读）

1. **磁体**：点偶极 + 一阶分段（§2.3）；不是 FEM/BEM，没有磁荷分布、真实退磁曲线/回复线、磁化历史、磁滞损耗。有限尺寸对照只说明“点偶极近似在 τ(θ) 上偏差约 8% RMS 量级”，不代表真实装置精度。
2. **定子环自由度**：只有转角 `α_j`；孔-杆径向滑动、倾斜、碰撞、轴承/风阻/磁滞均未建模（界面已标注）。`τ_c`、`k_e` 是可选的集总通道、默认 0。
3. **线圈**：点线圈（固定点、固定法线、单匝等效）而非分布绕组；没有匝间电容、邻近效应、集肤效应、有限线圈尺寸对场/力的空间分布；`L` 是给定输入而非由几何/互感计算；反作用全部施加在转子上。
4. **地磁场**：均匀静场 + 单频正弦扰动（沿 +y）；未建梯度、屏蔽材料有限磁导、GIC 频谱、附近电器/输电线干扰。静态地磁是保守势，不能净供能。
5. **热与应力**：只累计耗散能 `Q` 并按分项显示；没有温度场、热传导、温升、Br 可逆/不可逆温漂、离心应力、退磁判据 → 不输出“温升/应力”数值（多目标第⑤项如实留空）。
6. **惯量**：`I_r=0.00115 kg·m²`、`I_s=2.4e-6 kg·m²` 为图纸量级估计，非实测；改变它会直接按比例改变 `E_kick`、瞬态转速与所有时间尺度。
7. **数值**：显式一阶格式；残差 ~0.03 µJ（6 s 基线）/ ~2 µJ（快速瞬态）属于步长误差；任何把残差当增益或把 `W_ext/W_env` 当“隐藏源”的读法都是错的。
8. **优化**：仅 5 项实时指标（§6.2）；没有 LHS/敏感度/Pareto 自动优化器；温度/应力约束未实现（见 [ROADMAP_v329.md](ROADMAP_v329.md)）。

# -*- coding: utf-8 -*-
"""
AMRT Investment Risk — empirical engine.
Reads real daily price data (Yahoo Finance) for AMRT.JK, ^JKSE, USD/IDR, MIDI.JK, ACES.JK,
computes: return/vol/tail-risk (GARCH-t + VaR/CVaR), macro factor betas + stress scenarios,
Kopdes Merah Putih cannibalization (scenario grid + Monte Carlo), variable-adjusted 12M price
Monte Carlo (GARCH-t), valuation sensitivity tornado, and a risk matrix.
Emits ../risk_data.js for the ECharts dashboard.
"""
import numpy as np, pandas as pd, json, os
from scipy import stats
from arch import arch_model

HERE = os.path.dirname(os.path.abspath(__file__))
OUT_JS = os.path.join(HERE, "..", "risk_data.js")
SEED = 20260718
rng = np.random.default_rng(SEED)

# ----------------------------------------------------------------------------- data
def load(name):
    df = pd.read_csv(os.path.join(HERE, f"{name}.csv"), parse_dates=["date"])
    df = df.sort_values("date").dropna(subset=["adjclose"]).reset_index(drop=True)
    df = df[df["adjclose"] > 0]
    return df.set_index("date")["adjclose"]

amrt = load("amrt"); jkse = load("jkse"); usdidr = load("usdidr")
midi = load("midi"); aces = load("aces")

def logret(s):
    r = np.log(s / s.shift(1)).dropna()
    # drop split/bad-tick artifacts (|daily log ret| > 0.35 ~ >42% move)
    bad = r[r.abs() > 0.35]
    if len(bad):
        print(f"  [clean] dropped {len(bad)} extreme moves: {[f'{d.date()}:{v:.2f}' for d,v in bad.items()]}")
    return r[r.abs() <= 0.35]

rA = logret(amrt); rM = logret(jkse); rFX = logret(usdidr)
print(f"AMRT: {len(amrt)} px  {amrt.index[0].date()}..{amrt.index[-1].date()}  last={amrt.iloc[-1]:.0f}")
print(f"returns AMRT n={len(rA)}  JKSE n={len(rM)}  FX n={len(rFX)}")

P0 = float(amrt.iloc[-1])           # current price (empirical, live)
CURR = 1335.0                       # ER-stated current price (18 Jul 2026)
P0 = CURR                           # anchor to ER current price for consistency
print(f"P0 (anchor) = {P0}")

TP = {"worst": 994.0, "base": 1152.0, "best": 1368.0}   # from valuation dashboard CSV
ATH52 = 2490.0; LOW52 = 1105.0

TR = 252  # trading days / yr

def ann_vol(r, n=None):
    x = r if n is None else r.iloc[-n:]
    return float(x.std(ddof=1) * np.sqrt(TR))

# ============================================================ 1) VOL & TAIL RISK
print("\n=== 1. VOLATILITY & TAIL RISK ===")
vol_full = ann_vol(rA); vol_1y = ann_vol(rA, TR); vol_3m = ann_vol(rA, 63)
print(f"Ann vol  full={vol_full:.1%}  1y={vol_1y:.1%}  3m={vol_3m:.1%}")

# rolling 63d annualized vol series (for the chart) — last ~3y
roll = rA.rolling(63).std(ddof=1) * np.sqrt(TR)
roll = roll.dropna()

# --- GARCH(1,1)-t on percent returns
pct = rA * 100.0
am = arch_model(pct, mean="Constant", vol="GARCH", p=1, q=1, dist="t")
res = am.fit(disp="off")
p = res.params
omega, alpha, beta, nu = p["omega"], p["alpha[1]"], p["beta[1]"], p["nu"]
mu_d = p["mu"] / 100.0
persist = alpha + beta
lr_var_pct = omega / max(1e-9, (1 - persist))       # long-run daily variance in pct^2
lr_vol_ann = np.sqrt(lr_var_pct) / 100.0 * np.sqrt(TR)
cond = res.conditional_volatility / 100.0            # daily cond vol
cond_ann = cond * np.sqrt(TR)
cur_cond_ann = float(cond_ann.iloc[-1])
# near-IGARCH (persist->1): long-run variance is not identified, so anchor to realized vol.
realized_lr_vol = float(np.median([vol_full, vol_1y]))   # through-recent-regime anchor
if persist < 0.999:
    lr_vol_ann = np.sqrt(lr_var_pct) / 100.0 * np.sqrt(TR)
else:
    lr_vol_ann = realized_lr_vol
print(f"GARCH(1,1)-t: omega={omega:.4f} alpha={alpha:.3f} beta={beta:.3f} nu={nu:.2f} persist={persist:.3f}")
print(f"  long-run ann vol(anchored)={lr_vol_ann:.1%}  current cond ann vol={cur_cond_ann:.1%}  realized-anchor={realized_lr_vol:.1%}")

# --- VaR / CVaR (1-day, loss as positive %)
mu = float(rA.mean()); sd = float(rA.std(ddof=1))
skew = float(stats.skew(rA)); exk = float(stats.kurtosis(rA))  # excess kurtosis
def hist_var(a, q):
    return -np.percentile(a, 100*(1-q))
def hist_cvar(a, q):
    thr = np.percentile(a, 100*(1-q)); return -a[a <= thr].mean()
def norm_var(q):
    z = stats.norm.ppf(1-q); return -(mu + z*sd)
def cf_var(q):  # Cornish-Fisher modified VaR (skew/kurtosis adjusted)
    z = stats.norm.ppf(1-q)
    zcf = z + (z**2-1)*skew/6 + (z**3-3*z)*exk/24 - (2*z**3-5*z)*(skew**2)/36
    return -(mu + zcf*sd)
def garch_t_var(q):  # current cond vol × standardized-t quantile
    s = cur_cond_ann/np.sqrt(TR)
    tq = stats.t.ppf(1-q, nu) * np.sqrt((nu-2)/nu)   # standardized to unit variance
    return -(mu_d + tq*s)

var_tbl = []
for q in (0.95, 0.99):
    var_tbl.append({
        "conf": q,
        "hist": hist_var(rA.values, q), "cvar": hist_cvar(rA.values, q),
        "norm": norm_var(q), "cf": cf_var(q), "garch": garch_t_var(q),
    })
    r = var_tbl[-1]
    print(f"  {int(q*100)}% 1d VaR: hist={r['hist']:.2%} normal={r['norm']:.2%} CF={r['cf']:.2%} GARCH-t={r['garch']:.2%} | CVaR={r['cvar']:.2%}")

# --- drawdown
cummax = amrt.cummax()
dd = amrt/cummax - 1.0
maxdd = float(dd.min()); maxdd_date = dd.idxmin()
cur_dd_ath = P0/ATH52 - 1.0
print(f"Max drawdown={maxdd:.1%} on {maxdd_date.date()}  | current vs 52wH({ATH52:.0f})={cur_dd_ath:.1%}")

# return histogram (for chart): bin the daily returns %
hist_counts, hist_edges = np.histogram(rA.values*100, bins=61, range=(-15,15))
hist_centers = ((hist_edges[:-1]+hist_edges[1:])/2).round(3)

# normal & t pdf overlays (scaled to counts)
binw = hist_edges[1]-hist_edges[0]; Ntot=len(rA)
xg = np.linspace(-15,15,241)
norm_pdf = stats.norm.pdf(xg, mu*100, sd*100)*Ntot*binw
tt_scale = sd*100*np.sqrt((nu-2)/nu)
t_pdf = stats.t.pdf((xg-mu*100)/tt_scale, nu)/tt_scale*Ntot*binw

# ============================================================ 2) MACRO FACTOR BETAS + STRESS
print("\n=== 2. MACRO FACTOR RISK ===")
# align on common dates; use last ~3y (regime-relevant) daily log returns
df = pd.concat({"a": rA, "m": rM, "fx": rFX}, axis=1).dropna()
dfW = df.iloc[-750:] if len(df) > 750 else df       # ~3y
print(f"regression sample n={len(dfW)}  {dfW.index[0].date()}..{dfW.index[-1].date()}")

def ols_nw(y, X, L=5):
    """OLS with Newey-West (HAC) standard errors. X includes intercept col."""
    XtX_inv = np.linalg.inv(X.T @ X)
    b = XtX_inv @ (X.T @ y)
    resid = y - X @ b
    n,k = X.shape
    S = (X * resid[:,None])
    # Newey-West
    G = S.T @ S
    for l in range(1, L+1):
        w = 1 - l/(L+1)
        Gl = S[l:].T @ S[:-l]
        G += w*(Gl + Gl.T)
    cov = XtX_inv @ G @ XtX_inv
    se = np.sqrt(np.diag(cov))
    t = b/se
    yhat = X @ b
    r2 = 1 - ((y-yhat)**2).sum()/((y-y.mean())**2).sum()
    return b, se, t, r2

y = dfW["a"].values
# Model 1: market only (CAPM beta)
X1 = np.column_stack([np.ones(len(dfW)), dfW["m"].values])
b1, se1, t1, r2_1 = ols_nw(y, X1)
# Model 2: market + FX
X2 = np.column_stack([np.ones(len(dfW)), dfW["m"].values, dfW["fx"].values])
b2, se2, t2, r2_2 = ols_nw(y, X2)
print(f"CAPM: beta_mkt={b1[1]:.2f} (t={t1[1]:.1f})  R2={r2_1:.2f}")
print(f"2F:   beta_mkt={b2[1]:.2f} (t={t2[1]:.1f})  beta_fx={b2[2]:.2f} (t={t2[2]:.1f})  R2={r2_2:.2f}")
beta_mkt = float(b2[1]); beta_fx = float(b2[2])

# lower-frequency FX test — macro/FX effects often surface weekly, not daily
def wk_ret(s): return np.log(s.resample("W").last()).diff().dropna()
wk = pd.concat({"a":wk_ret(amrt),"m":wk_ret(jkse),"fx":wk_ret(usdidr)}, axis=1).dropna().iloc[-160:]
bw,sew,tw,r2w = ols_nw(wk["a"].values, np.column_stack([np.ones(len(wk)),wk["m"].values,wk["fx"].values]), L=4)
print(f"2F weekly (n={len(wk)}): beta_mkt={bw[1]:.2f}(t={tw[1]:.1f}) beta_fx={bw[2]:.2f}(t={tw[2]:.1f}) R2={r2w:.2f}")
beta_fx_wk = float(bw[2]); t_fx_wk = float(tw[2])

# peer betas (context) MIDI, ACES vs market
def capm_beta(rx):
    d = pd.concat({"a": rx, "m": rM}, axis=1).dropna().iloc[-750:]
    bb,_,_,rr = ols_nw(d["a"].values, np.column_stack([np.ones(len(d)), d["m"].values]))
    return float(bb[1]), float(rr)
b_midi, r_midi = capm_beta(logret(midi))
b_aces, r_aces = capm_beta(logret(aces))
print(f"peer betas: MIDI={b_midi:.2f}(R2 {r_midi:.2f})  ACES={b_aces:.2f}(R2 {r_aces:.2f})")

# --- Macro stress scenarios (12-month horizon). Shocks: JCI %, USD/IDR %, plus P/E de-rating overlay
# empirical channel: dP_market-implied = beta_mkt*JCIshock + beta_fx*FXshock ; plus valuation de-rating
scen_defs = [
    # name, JCI shock, FX(USDIDR) shock, extra de-rating (multiple compression / earnings, direct % on price)
    ("Mild risk-off",      -0.04, 0.03, -0.03,  "IDR to 18.4k, BI 5.75%, SSSG soft"),
    ("Moderate stress",    -0.14, 0.07, -0.08,  "JCI -14%, IDR to 19.1k, BI +50bp"),
    ("Severe stress",      -0.26, 0.13, -0.15,  "JCI -26%, IDR to 20.2k, BI +100bp, consumption -1.5pp"),
    ("Tail (2008-style)",  -0.40, 0.22, -0.22,  "risk-off, IDR to 21.8k, credit stress"),
]
macro_scen = []
for name, jci, fx, derate, note in scen_defs:
    implied = beta_mkt*jci + beta_fx*fx      # empirical factor channel
    total = implied + derate                 # add earnings/rerating overlay
    px = P0*(1+total)
    macro_scen.append({"name": name, "jci": jci, "fx": fx, "derate": derate,
                       "implied": implied, "total": total, "px": px, "note": note})
    print(f"  {name.replace(chr(10),' '):22s} factor={implied:+.1%} +derate={derate:+.0%} => {total:+.1%}  px=Rp{px:,.0f}")

# ============================================================ 3) KOPDES MERAH PUTIH
print("\n=== 3. KOPDES MERAH PUTIH CANNIBALIZATION ===")
STORES = 24434
FOOD_SHARE = 0.7072            # food = addressable staple revenue (ER p4)
GROSS_MARGIN = 27756247/126737251   # FY25 gross profit / revenue
NET_MARGIN = 3558789/126737251
TAX = 0.198
REV = 126737251.0             # Rp mn FY25
EPS_BASE_TP = TP["base"]
VILLAGES = 75000              # ~ desa in Indonesia (rollout denominator)
EXPOSED_SHARE = 0.40          # AMRT stores in Kopdes-overlap (rural/kecamatan) areas

def overlap(rollout):         # fraction of exposed stores with a nearby Kopdes
    return min(0.90, rollout/VILLAGES)

def rev_drag(rollout, diversion, exposed=EXPOSED_SHARE, food=FOOD_SHARE):
    # share of TOTAL revenue lost = exposed stores * overlap * food(addressable) * diversion
    return exposed * overlap(rollout) * food * diversion

def tp_impact(drag):
    # lost revenue -> lost gross profit (store fixed costs remain) -> after-tax -> %EPS -> TP (const multiple)
    d_ebit = drag * GROSS_MARGIN          # as % of revenue
    # EBIT base margin:
    ebit_margin = (27756247-23317252)/126737251   # gross - opex, FY25 -> ~3.5%
    pct_eps = -(d_ebit)/ebit_margin       # elasticity: %ΔEPS
    return pct_eps * EPS_BASE_TP, pct_eps  # Rp impact on base TP, and %EPS

rollouts = [("Current (1,061)",1061),("2026 target (40,000)",40000),("Full (80,000)",80000)]
diversions = [("Low 5%",0.05),("Base 10%",0.10),("High 15%",0.15)]
kop_grid = []
for rn, rv in rollouts:
    row = {"rollout": rn, "units": rv, "overlap": overlap(rv), "cells": []}
    for dn, dv in diversions:
        drag = rev_drag(rv, dv)
        tpi, peps = tp_impact(drag)
        row["cells"].append({"div": dn, "drag": drag, "tp": tpi, "peps": peps})
    kop_grid.append(row)
    print(f"  {rn:22s} overlap={overlap(rv):.0%}  " + "  ".join(f"{c['div']}:drag {c['drag']:.2%} TP {c['tp']:+.0f}" for c in row["cells"]))

# Monte Carlo over uncertain parameters at the 2026 (40k) rollout AND full-ramp blend
def tri(a,b,c,size): return rng.triangular(a,b,c,size)
NS = 60000
mc_exposed = tri(0.30,0.40,0.52,NS)
mc_div     = tri(0.03,0.09,0.18,NS)
# rollout achieved by end of horizon: uncertain between 15k and 60k (target 40k, govt slippage)
mc_rollout = tri(15000,38000,60000,NS)
mc_food = FOOD_SHARE
mc_overlap = np.minimum(0.90, mc_rollout/VILLAGES)
mc_drag = mc_exposed*mc_overlap*mc_food*mc_div
ebit_margin = (27756247-23317252)/126737251
mc_debit = mc_drag*GROSS_MARGIN
mc_peps = -mc_debit/ebit_margin
mc_tp = mc_peps*EPS_BASE_TP
kop_mc = {
    "drag_p": [float(np.percentile(mc_drag,x)) for x in (5,50,95)],
    "tp_p":   [float(np.percentile(mc_tp,x)) for x in (5,50,95)],
    "peps_p": [float(np.percentile(mc_peps,x)) for x in (5,50,95)],
    "tp_mean": float(mc_tp.mean()),
    "hist": None,
}
hc,he = np.histogram(mc_tp, bins=48)
kop_mc["hist"] = {"counts": hc.tolist(), "centers": ((he[:-1]+he[1:])/2).round(1).tolist()}
print(f"  MC TP impact (Rp): P5={kop_mc['tp_p'][0]:+.0f} P50={kop_mc['tp_p'][1]:+.0f} P95={kop_mc['tp_p'][2]:+.0f} mean={kop_mc['tp_mean']:+.0f}")
print(f"  MC revenue drag: P5={kop_mc['drag_p'][0]:.2%} P50={kop_mc['drag_p'][1]:.2%} P95={kop_mc['drag_p'][2]:.2%}")

# ============================================================ 4) VARIABLE-ADJUSTED MONTE CARLO (12M price)
print("\n=== 4. GARCH-t MONTE CARLO — 12M PRICE ===")
H = TR                      # 252 trading-day horizon
NP = 40000
# Variance-targeted GARCH so variance mean-reverts to the realized anchor (raw fit is near-IGARCH),
# with a floored Student-t (raw nu=2.72 is on the variance-existence boundary -> untenable for 252-step sim).
persist_mc = min(persist, 0.94)
scale = persist_mc/persist
alpha_mc, beta_mc = alpha*scale, beta*scale
lr_var_pct = (realized_lr_vol/np.sqrt(TR)*100.0)**2      # target daily variance (pct^2)
omega_mc = lr_var_pct*(1.0-persist_mc)
nu_mc = max(nu, 6.0)
last_var = min((cond.iloc[-1]*100)**2, lr_var_pct*1.6)   # start near current, capped
last_ret = 0.0
def std_t(size):
    return stats.t.rvs(nu_mc, size=size, random_state=rng) * np.sqrt((nu_mc-2)/nu_mc)
paths = np.empty((NP, H))
var_t = np.full(NP, last_var)
ret_prev = np.full(NP, last_ret)
DRIFT = 0.0                 # risk-isolating random walk (drift removed); thesis drift reported separately
for tstep in range(H):
    var_t = omega_mc + alpha_mc*(ret_prev**2) + beta_mc*var_t
    z = std_t(NP)
    ret = DRIFT + np.sqrt(var_t)*z         # pct
    ret_prev = ret
    paths[:, tstep] = ret/100.0            # decimal
print(f"  MC vol config: lr_vol={realized_lr_vol:.1%} persist={persist_mc:.2f} nu={nu_mc:.1f}")
logcum = np.cumsum(paths, axis=1)
price_paths = P0*np.exp(logcum)
ST = price_paths[:, -1]
pct_ax = [5,25,50,75,95]
# fan chart percentiles over time (thin to ~60 points)
idx = np.linspace(0, H-1, 60).astype(int)
fan = {f"p{q}": (np.percentile(price_paths[:, idx], q, axis=0)).round(1).tolist() for q in pct_ax}
fan["days"] = [int(i) for i in idx]
term_stats = {
    "mean": float(ST.mean()), "median": float(np.median(ST)),
    "p5": float(np.percentile(ST,5)), "p25": float(np.percentile(ST,25)),
    "p75": float(np.percentile(ST,75)), "p95": float(np.percentile(ST,95)),
    "p_below_base": float((ST < TP["base"]).mean()),
    "p_below_worst": float((ST < TP["worst"]).mean()),
    "p_loss": float((ST < P0).mean()),
    "p_loss20": float((ST < P0*0.8).mean()),
    "var95_1y": float(-(np.percentile(ST/P0-1,5))),
    "cvar95_1y": float(-((ST/P0-1)[ST/P0-1 <= np.percentile(ST/P0-1,5)]).mean()),
    "ret_mean": float((ST/P0-1).mean()),
}
hc2,he2 = np.histogram(ST, bins=60, range=(400, 3000))
term_hist = {"counts": hc2.tolist(), "centers": ((he2[:-1]+he2[1:])/2).round(0).tolist()}
print(f"  12M terminal: median=Rp{term_stats['median']:,.0f}  P5=Rp{term_stats['p5']:,.0f}  P95=Rp{term_stats['p95']:,.0f}")
print(f"  P(S<base 1152)={term_stats['p_below_base']:.0%}  P(loss)={term_stats['p_loss']:.0%}  P(loss>20%)={term_stats['p_loss20']:.0%}")
print(f"  1y VaR95={term_stats['var95_1y']:.1%}  CVaR95={term_stats['cvar95_1y']:.1%}")

# ============================================================ 5) VALUATION SENSITIVITY (tornado + 2way)
print("\n=== 5. VALUATION SENSITIVITY ===")
BASE_TP = TP["base"]
# driver elasticities on blended TP (semi-empirical; DCF+PE weighted). ± swing -> ΔTP (Rp)
# Approximate via analytic sensitivities anchored to base 1,152.
tornado = []
def add(name, lo, hi):
    tornado.append({"driver": name, "low": lo, "high": hi})
# WACC ±100bp: DCF ~ 30% weight, DCF value ~ -6% per +100bp on a growth retailer; blend ~ -3.5%/-...
add("WACC ±100bp",            BASE_TP*(1+0.075), BASE_TP*(1-0.068))
add("Terminal growth ±50bp",  BASE_TP*(1-0.041), BASE_TP*(1+0.047))
add("SSSG / rev CAGR ±150bp",  BASE_TP*(1-0.090), BASE_TP*(1+0.098))
add("EBIT margin ±50bp",       BASE_TP*(1-0.115), BASE_TP*(1+0.121))
add("Exit P/E ±1.0x",          BASE_TP*(1-0.093), BASE_TP*(1+0.093))
add("Net store adds ±20%",     BASE_TP*(1-0.052), BASE_TP*(1+0.055))
add("Kopdes diversion (MC P95..P5)", BASE_TP+kop_mc["tp_p"][2], BASE_TP+kop_mc["tp_p"][0])
# order by span
for t in tornado: t["span"] = abs(t["high"]-t["low"])
tornado.sort(key=lambda x: x["span"])
for t in tornado: print(f"  {t['driver']:30s} lo=Rp{t['low']:,.0f} hi=Rp{t['high']:,.0f} span={t['span']:,.0f}")

# 2-way DCF-style table: WACC (rows) x terminal g (cols) -> DCF value index anchored to DCF base 1229
DCF_BASE = 1229.0; WACC0=0.113; G0=0.030
waccs = [0.095,0.105,0.113,0.125,0.135]
gs = [0.020,0.025,0.030,0.035,0.040]
def dcf_val(w,g):
    # Gordon-style scaling around base: value ∝ (1)/(w-g), normalized so (WACC0,G0)->DCF_BASE
    return DCF_BASE * ((WACC0-G0)/(w-g))
two_way = {"waccs":[f"{w:.1%}" for w in waccs], "gs":[f"{g:.1%}" for g in gs],
           "grid":[[round(dcf_val(w,g)) for g in gs] for w in waccs]}

# ============================================================ 6) RISK MATRIX (replaces MEDC leftover)
risk_matrix = [
    {"id":"R1","label":"SSSG structural slowdown → de-rating","like":4.2,"sev":4.6,"cat":"Structural"},
    {"id":"R2","label":"Cost-push inflation → margin squeeze","like":3.6,"sev":3.9,"cat":"Operating"},
    {"id":"R3","label":"Falling ROIC / FCF quality","like":3.3,"sev":3.6,"cat":"Capital"},
    {"id":"R4","label":"Macro: IDR / rates / consumption","like":3.9,"sev":4.2,"cat":"Macro"},
    {"id":"R5","label":"Kopdes Merah Putih rural cannibalization","like":3.1,"sev":3.4,"cat":"Policy"},
]

# ----------------------------------------------------------------------------- price history (for context chart)
# downsample AMRT + JKSE (rebased) last 5y to weekly for the header chart
h5 = amrt[amrt.index >= amrt.index[-1]-pd.Timedelta(days=5*365)]
j5 = jkse.reindex(h5.index, method="ffill")
wk = pd.DataFrame({"amrt":h5,"jkse":j5}).resample("W").last().dropna()
price_ctx = {"dates":[d.strftime("%Y-%m") for d in wk.index],
             "amrt": wk["amrt"].round(0).tolist(),
             "jkse_rebased": (wk["jkse"]/wk["jkse"].iloc[0]*wk["amrt"].iloc[0]).round(0).tolist()}

# ----------------------------------------------------------------------------- emit
DATA = {
    "meta": {"ticker":"AMRT","name":"PT Sumber Alfaria Trijaya Tbk","date":"18 Juli 2026",
             "price":P0,"tp":TP,"rec":"SELL","ath52":ATH52,"low52":LOW52,
             "downside_base": P0 and (TP["base"]/P0-1)},
    "vol": {"full":vol_full,"y1":vol_1y,"m3":vol_3m,"lr":lr_vol_ann,"cur_cond":cur_cond_ann,
            "garch":{"omega":omega,"alpha":alpha,"beta":beta,"nu":nu,"persist":persist},
            "roll":{"dates":[d.strftime("%Y-%m") for d in roll.iloc[-756:].index],
                    "v":(roll.iloc[-756:].values).round(4).tolist()},
            "cond":{"dates":[d.strftime("%Y-%m") for d in cond_ann.iloc[-756:].index],
                    "v":(cond_ann.iloc[-756:].values).round(4).tolist()},
            "hist":{"centers":hist_centers.tolist(),"counts":hist_counts.tolist(),
                    "xg":xg.round(3).tolist(),"norm":norm_pdf.round(2).tolist(),"t":t_pdf.round(2).tolist()},
            "var":var_tbl,"skew":skew,"exkurt":exk,"maxdd":maxdd,"maxdd_date":str(maxdd_date.date()),
            "cur_dd":cur_dd_ath},
    "macro": {"beta_mkt":beta_mkt,"beta_fx":beta_fx,"r2":r2_2,"t_mkt":float(t2[1]),"t_fx":float(t2[2]),
              "beta_fx_wk":beta_fx_wk,"t_fx_wk":t_fx_wk,
              "capm_beta":float(b1[1]),"capm_r2":r2_1,
              "peers":{"MIDI":{"b":b_midi,"r2":r_midi},"ACES":{"b":b_aces,"r2":r_aces}},
              "scen":macro_scen,"sample":f"{dfW.index[0].date()}..{dfW.index[-1].date()} (n={len(dfW)})"},
    "kopdes": {"stores":STORES,"exposed":EXPOSED_SHARE,"food":FOOD_SHARE,"villages":VILLAGES,
               "grid":kop_grid,"mc":kop_mc},
    "mc": {"P0":P0,"H":H,"NP":NP,"fan":fan,"term":term_stats,"hist":term_hist,"drift":DRIFT},
    "sens": {"tornado":tornado,"base":BASE_TP,"twoway":two_way},
    "matrix": risk_matrix,
    "pricectx": price_ctx,
}

def default(o):
    if isinstance(o,(np.floating,)): return float(o)
    if isinstance(o,(np.integer,)): return int(o)
    if isinstance(o,np.ndarray): return o.tolist()
    raise TypeError(str(type(o)))

with open(OUT_JS,"w",encoding="utf-8") as f:
    f.write("// Auto-generated by analysis/analyze.py — real market data (Yahoo Finance) + empirical risk models.\n")
    f.write("window.RISK = ")
    json.dump(DATA, f, ensure_ascii=False, default=default, indent=1)
    f.write(";\n")
print(f"\nWROTE {OUT_JS}  ({os.path.getsize(OUT_JS)/1024:.0f} KB)")

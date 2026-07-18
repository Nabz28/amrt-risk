# AMRT · Investment Risk (Renaissance Whales)

Empirical risk-modelling dashboard for **PT Sumber Alfaria Trijaya Tbk (IDX:AMRT)**, filling the
Investment Risk section of the equity-research report. Built on 10 years of real daily market data
(Yahoo Finance): AMRT.JK, IHSG, USD/IDR, MIDI, ACES.

## Figures
1. Volatility & tail risk — GARCH(1,1)-t conditional vol, VaR/CVaR (historical, Normal, Cornish-Fisher, GARCH-t)
2. Macro factor risk & stress scenarios — OLS Newey-White betas + market-implied stress prices (fills IR-7)
3. Kopdes Merah Putih cannibalization — scenario grid + Monte Carlo
4. Variable-adjusted Monte Carlo — 12-month price fan chart (GARCH-t, 40k paths)
5. Valuation sensitivity — tornado + 2-way DCF table
6. Risk matrix — R1-R5 likelihood x severity

Charts use ECharts with drag-resize + size presets + PNG export (LBC Chart Studio technique).
Palette sampled exactly from the report PDF (navy #102038 / blue #043efd).

## Regenerate data
```
cd analysis && python analyze.py   # -> ../risk_data.js
```
Not investment advice. Academic research (Equity Research Competition).

/* AMRT Risk — APP. Mounts resizable ECharts cards (drag-resize + size presets + PNG),
 * fills stat tiles and the DCF sensitivity table. Chart tech mirrors the LBC Chart Studio. */
(function () {
  const T = window.T, C = T.C, R = window.RISK, CH = window.CHARTS;
  const PRESETS = { "16:9": [640, 360], "4:3": [560, 420], "Wide": [900, 380], "Tall": [560, 500] };
  const insts = [];

  // ---------- resizable chart cards ----------
  function mountCharts() {
    document.querySelectorAll("[data-chart]").forEach((wrap) => {
      const name = wrap.dataset.chart;
      const chartEl = wrap.querySelector(".chart");
      if (!CH[name]) { console.warn("no builder", name); return; }
      const inst = echarts.init(chartEl, null, { renderer: "canvas" });
      const draw = () => { try { inst.setOption(CH[name](), true); } catch (e) { console.error(name, e); } };
      draw();
      insts.push(inst);

      // toolbar (built dynamically so HTML stays clean)
      const tools = document.createElement("div");
      tools.className = "chart-tools";
      tools.innerHTML =
        Object.keys(PRESETS).map(p => `<button class="pchip" data-p="${p}">${p}</button>`).join("") +
        `<span class="tsep"></span><span class="tlab">W</span><input class="wIn" type="number"/>` +
        `<span class="tlab">H</span><input class="hIn" type="number"/>` +
        `<button class="pchip" data-reset>reset</button><span class="tsep"></span>` +
        `<button class="pchip png" data-png>PNG</button>`;
      wrap.parentNode.insertBefore(tools, wrap.nextSibling);

      const wIn = tools.querySelector(".wIn"), hIn = tools.querySelector(".hIn");
      const setSize = (w, h) => { wrap.style.width = w + "px"; wrap.style.height = h + "px";
        wIn.value = Math.round(w); hIn.value = Math.round(h); inst.resize(); };
      tools.querySelectorAll(".pchip").forEach(b => b.addEventListener("click", () => {
        if (b.hasAttribute("data-reset")) return setSize(...PRESETS["16:9"]);
        if (b.hasAttribute("data-png")) return exportPNG(inst, name);
        setSize(...PRESETS[b.dataset.p]);
      }));
      wIn.addEventListener("change", () => setSize(+wIn.value, +hIn.value));
      hIn.addEventListener("change", () => setSize(+wIn.value, +hIn.value));

      new ResizeObserver(() => { inst.resize();
        wIn.value = Math.round(wrap.clientWidth); hIn.value = Math.round(wrap.clientHeight);
      }).observe(wrap);
      wIn.value = Math.round(wrap.clientWidth); hIn.value = Math.round(wrap.clientHeight);
    });
    window.addEventListener("resize", () => insts.forEach(i => i.resize()));
  }
  function exportPNG(inst, name) {
    const url = inst.getDataURL({ type: "png", pixelRatio: 3, backgroundColor: "#ffffff" });
    const a = document.createElement("a"); a.href = url; a.download = `AMRT_${name}.png`;
    document.body.appendChild(a); a.click(); a.remove();
  }

  // ---------- stat tiles ----------
  function fillStats() {
    const m = R.meta, v = R.vol, mc = R.mc, mk = R.macro, kp = R.kopdes;
    const var95 = v.var.find(x => x.conf === 0.95), var99 = v.var.find(x => x.conf === 0.99);
    const downside = m.tp.base / m.price - 1;
    const P = (x, d = 2) => (x * 100).toFixed(d).replace(".", ",") + "%";
    const S = {
      price: T.idr(m.price), rec: m.rec, tpbase: T.idr(m.tp.base),
      downside: T.pct(downside), dd52: T.pct(v.cur_dd), maxdd: T.pct(v.maxdd),
      vol1y: T.pct(v.y1), vol3m: T.pct(v.m3), condvol: T.pct(v.cur_cond), lrvol: T.pct(v.lr),
      var95h: P(var95.hist), var99h: P(var99.hist),
      cvar95: P(var95.cvar), cvar99: P(var99.cvar),
      var95cf: P(var95.cf), var95g: P(var95.garch),
      skew: v.skew.toFixed(2), kurt: v.exkurt.toFixed(1),
      betamkt: mk.beta_mkt.toFixed(2), tmkt: mk.t_mkt.toFixed(1),
      betafx: mk.beta_fx_wk.toFixed(2), tfx: mk.t_fx_wk.toFixed(1), r2: (mk.r2 * 100).toFixed(0) + "%",
      mcmed: T.idr(mc.term.median), mcp5: T.idr(mc.term.p5), mcp95: T.idr(mc.term.p95),
      pbelow: T.pct(mc.term.p_below_base, 0), ploss: T.pct(mc.term.p_loss, 0), ploss20: T.pct(mc.term.p_loss20, 0),
      var1y: T.pct(mc.term.var95_1y), cvar1y: T.pct(mc.term.cvar95_1y),
      kdrag: T.pct(kp.mc.drag_p[1]), ktp: T.idr(kp.mc.tp_p[1]), ktp5: T.idr(kp.mc.tp_p[0]),
    };
    document.querySelectorAll("[data-stat]").forEach(el => {
      const k = el.dataset.stat; if (S[k] != null) el.textContent = S[k];
    });
  }

  // ---------- 2-way DCF sensitivity table ----------
  function fillTwoWay() {
    const el = document.querySelector("[data-table='twoway']"); if (!el) return;
    const tw = R.sens.twoway, all = tw.grid.flat();
    const lo = Math.min(...all), hi = Math.max(...all);
    const ramp = T.interp(["#c9161d", "#f4f7fd", "#043efd"], 21);   // low -> pale -> high
    const col = (v) => ramp[Math.round(Math.max(0, Math.min(1, (v - lo) / (hi - lo))) * 20)];
    let h = "<table class='twt'><thead><tr><th>WACC \\ g</th>" +
      tw.gs.map(g => `<th>${g}</th>`).join("") + "</tr></thead><tbody>";
    tw.grid.forEach((row, i) => {
      h += `<tr><th>${tw.waccs[i]}</th>` + row.map(v => {
        const c = col(v), light = (v - lo) / (hi - lo) > 0.55 || (v - lo) / (hi - lo) < 0.12;
        return `<td style="background:${c};color:${light ? "#fff" : "#0b1626"}">${T.idr(v)}</td>`;
      }).join("") + "</tr>";
    });
    h += "</tbody></table>";
    el.innerHTML = h;
  }

  // ---------- VaR / CVaR method table (1-day loss) ----------
  function fillVarTable() {
    const el = document.querySelector("[data-table='var']"); if (!el) return;
    const V = R.vol.var, f = (x) => (x * 100).toFixed(2).replace(".", ",") + "%";
    const g95 = V.find(x => x.conf === 0.95), g99 = V.find(x => x.conf === 0.99);
    const rows = [
      ["Historical (empiris)", g95.hist, g99.hist],
      ["Parametrik Normal", g95.norm, g99.norm],
      ["Cornish-Fisher (skew/kurtosis)", g95.cf, g99.cf],
      ["GARCH-t (conditional)", g95.garch, g99.garch],
      ["CVaR / Expected Shortfall", g95.cvar, g99.cvar],
    ];
    let h = "<table class='dtable'><thead><tr><th>Metode VaR harian</th><th>95%</th><th>99%</th></tr></thead><tbody>";
    rows.forEach((r, i) => {
      const es = i === 4;
      h += `<tr class="${es ? "es" : ""}"><th>${r[0]}</th><td>${f(r[1])}</td><td>${f(r[2])}</td></tr>`;
    });
    h += "</tbody></table>";
    el.innerHTML = h;
  }

  // ---------- risk register ----------
  function fillRiskReg() {
    const el = document.querySelector("[data-table='riskreg']"); if (!el) return;
    const dot = (v) => `<span class="sdot" style="--f:${(v - 1) / 4}"></span>${v.toFixed(1)}`;
    let h = "<table class='dtable riskreg'><thead><tr><th>ID</th><th>Risiko</th><th>Kategori</th><th>Likelihood</th><th>Severity</th></tr></thead><tbody>";
    R.matrix.forEach(r => {
      h += `<tr><th>${r.id}</th><td>${r.label}</td><td><span class="pill">${r.cat}</span></td><td>${dot(r.like)}</td><td>${dot(r.sev)}</td></tr>`;
    });
    h += "</tbody></table>";
    el.innerHTML = h;
  }

  function boot() { fillStats(); fillVarTable(); fillTwoWay(); fillRiskReg(); mountCharts(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();

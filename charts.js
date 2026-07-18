/* AMRT Risk — CHART BUILDERS (ECharts). Each fn returns an option object from window.RISK. */
(function (w) {
  const T = w.T, C = T.C, R = w.RISK;
  const pctA = (v) => ((v * 100).toFixed(1) + "%").replace(".", ",");   // decimal -> % (id)
  const rp = (v) => "Rp" + Math.round(v).toLocaleString("id-ID");
  const nm = (v) => Number(v).toLocaleString("id-ID");                  // plain number (id)

  // ---- 0. price context: AMRT vs IHSG (rebased) 5y ----
  function priceCtx() {
    const p = R.pricectx;
    return Object.assign(T.base("Harga AMRT vs IHSG (rebased)", "5 tahun, mingguan · Sumber: Yahoo Finance"), {
      grid: T.grid({ top: 64 }),
      legend: { top: 6, right: 0, data: ["AMRT (Rp)", "IHSG (rebased)"], textStyle:{fontSize:11,color:C.GRAY_DK} },
      xAxis: T.catAxis(p.dates),
      yAxis: T.valAxis("", (v) => nm(v)),
      series: [
        { name:"AMRT (Rp)", type:"line", data:p.amrt, showSymbol:false, smooth:true,
          lineStyle:{width:2.4,color:C.NAVY}, areaStyle:{color:T.alpha(C.NAVY,0.10)} },
        { name:"IHSG (rebased)", type:"line", data:p.jkse_rebased, showSymbol:false, smooth:true,
          lineStyle:{width:1.8,color:C.BLUE_BRIGHT,type:"dashed"} },
      ],
    });
  }

  // ---- 1a. GARCH conditional volatility + realized rolling ----
  function condVol() {
    const v = R.vol;
    const lr = v.lr;
    return Object.assign(T.base("Volatilitas AMRT (annualized)", "GARCH(1,1)-t conditional vs realized 63-hari · 3 tahun"), {
      grid: T.grid({ top: 64 }),
      legend:{ top:44, right:0, data:["GARCH conditional","Realized 63d","Long-run anchor"], textStyle:{fontSize:11,color:C.GRAY_DK} },
      xAxis: T.catAxis(v.cond.dates),
      yAxis: T.valAxis("", (x)=> (x*100).toFixed(0)+"%"),
      tooltip:{ trigger:"axis", backgroundColor:C.NAVY, textStyle:{color:"#fff",fontSize:12},
        valueFormatter:(x)=> x==null?"":(x*100).toFixed(1)+"%" },
      series:[
        { name:"GARCH conditional", type:"line", data:v.cond.v, showSymbol:false, smooth:true,
          lineStyle:{width:2.4,color:C.NAVY}, areaStyle:{color:T.alpha(C.NAVY,0.10)} },
        { name:"Realized 63d", type:"line", data:v.roll.v, showSymbol:false, smooth:true,
          lineStyle:{width:1.6,color:C.BLUE_BRIGHT} },
        { name:"Long-run anchor", type:"line", data:v.cond.v.map(()=>lr), showSymbol:false,
          lineStyle:{width:1.4,color:C.RED,type:"dashed"},
          markPoint:{silent:true,symbol:"rect",symbolSize:0} },
      ],
    });
  }

  // ---- 1b. return distribution + normal / t overlays + VaR markers ----
  function retHist(o) {
    const v = R.vol, h = v.hist;
    const var95 = v.var.find(x=>x.conf===0.95), var99 = v.var.find(x=>x.conf===0.99);
    const barData = h.centers.map((c,i)=>[c, h.counts[i]]);
    return Object.assign(T.base("Distribusi return harian AMRT", "10 tahun · Normal vs Student-t(fat tail) · penanda VaR"), {
      grid: T.grid({ top: 64 }),
      legend:{ top:44, right:0, data:["Frekuensi","Normal","Student-t"], textStyle:{fontSize:11,color:C.GRAY_DK} },
      xAxis:{ type:"value", min:-15, max:15, name:"return harian (%)", nameLocation:"middle", nameGap:24,
        nameTextStyle:{color:C.GRAY,fontSize:11}, axisLabel:T.axisText(), splitLine:{show:false},
        axisLine:{lineStyle:{color:C.HAIR}} },
      yAxis: T.valAxis("frekuensi"),
      tooltip:{ trigger:"axis", backgroundColor:C.NAVY, textStyle:{color:"#fff",fontSize:12} },
      series:[
        { name:"Frekuensi", type:"bar", data:barData, barWidth:"90%",
          itemStyle:{ color:(pm)=> pm.value[0] < -var95.hist*100 ? T.alpha(C.RED,0.72) : T.alpha(C.BLUE,0.55) } },
        { name:"Normal", type:"line", data:h.xg.map((x,i)=>[x,h.norm[i]]), showSymbol:false, smooth:true,
          lineStyle:{width:2,color:C.NAVY} },
        { name:"Student-t", type:"line", data:h.xg.map((x,i)=>[x,h.t[i]]), showSymbol:false, smooth:true,
          lineStyle:{width:2,color:C.BLUE_BRIGHT,type:"dashed"},
          markLine:{ silent:true, symbol:"none", label:{formatter:(d)=>d.name, color:C.RED, fontSize:10, fontWeight:700},
            lineStyle:{color:C.RED}, data:[
              { xAxis:-var95.hist*100, name:"VaR95", lineStyle:{type:"dashed",color:C.RED} },
              { xAxis:-var99.hist*100, name:"VaR99", lineStyle:{type:"solid",color:C.RED_DK} },
            ]}},
      ],
    });
  }

  // ---- 2a. factor betas ----
  function betaBar() {
    const m = R.macro;
    const rows = [
      { n:"AMRT · β market\n(daily)", v:m.beta_mkt, t:m.t_mkt, c:C.NAVY },
      { n:"AMRT · β USD/IDR\n(weekly)", v:m.beta_fx_wk, t:m.t_fx_wk, c:C.RED },
      { n:"MIDI · β market", v:m.peers.MIDI.b, t:null, c:C.BLUE_LT },
      { n:"ACES · β market", v:m.peers.ACES.b, t:null, c:C.BLUE_LT },
    ];
    return Object.assign(T.base("Faktor beta empiris", "OLS + Newey-West HAC · "+m.sample), {
      grid: T.grid({ top: 64, bottom: 54 }),
      xAxis: T.catAxis(rows.map(r=>r.n)),
      yAxis: T.valAxis("beta"),
      tooltip:{ trigger:"item", backgroundColor:C.NAVY, textStyle:{color:"#fff",fontSize:12},
        formatter:(d)=>{ const r=rows[d.dataIndex]; return `${r.n.replace("\n"," ")}<br/>β = <b>${r.v.toFixed(2)}</b>${r.t!=null?`<br/>t = ${r.t.toFixed(1)}`:""}`; } },
      series:[{ type:"bar", barWidth:"52%", data:rows.map(r=>({value:r.v,itemStyle:{color:r.c,borderRadius:[3,3,0,0]}})),
        label:{ show:true, position:"top", formatter:(d)=> d.value.toFixed(2)+(rows[d.dataIndex].t!=null?` (t ${rows[d.dataIndex].t.toFixed(1)})`:""),
          color:C.NAVY, fontSize:10.5, fontWeight:700 },
        markLine:{ silent:true, symbol:"none", lineStyle:{color:C.HAIR}, data:[{yAxis:0}] } }],
    });
  }

  // ---- 2b. macro stress scenarios ----
  function macroStress(o) {
    const s = R.macro.scen, P0 = R.meta.price, base = R.meta.tp.base;
    const ramp = [C.BLUE, C.BLUE_MID, C.RED_LT, C.RED];
    return Object.assign(T.base("Skenario stres makro AMRT", "Harga market-implied (β pasar + de-rating) · 12 bulan"), {
      grid: T.grid({ top: 64, bottom: 34 }),
      xAxis: T.catAxis(s.map(x=>x.name.replace("\n"," "))),
      yAxis: T.valAxis("harga (Rp)", (v)=>nm(v)),
      tooltip:{ trigger:"item", backgroundColor:C.NAVY, textStyle:{color:"#fff",fontSize:12},
        formatter:(d)=>{ const x=s[d.dataIndex]; return `<b>${x.name.replace("\n"," ")}</b><br/>${x.note}<br/>Δ harga: ${pctA(x.total)}<br/>Harga: <b>${rp(x.px)}</b>`; } },
      series:[{ type:"bar", barWidth:"56%",
        data:s.map((x,i)=>({ value:Math.round(x.px), itemStyle:{color:ramp[i],borderRadius:[4,4,0,0]} })),
        label:{ show:true, position:"top", formatter:(d)=> rp(d.value)+"\n"+pctA(s[d.dataIndex].total),
          color:C.NAVY, fontSize:10.5, fontWeight:700, lineHeight:13 },
        markLine:{ silent:true, symbol:"none", label:{color:C.NAVY,fontSize:10,fontWeight:700,position:"insideEndTop",formatter:(p)=>p.name},
          data:[ {yAxis:P0,name:"Harga kini "+rp(P0),lineStyle:{color:C.NAVY,type:"dashed"}},
                 {yAxis:base,name:"TP base "+rp(base),lineStyle:{color:C.BLUE_BRIGHT,type:"dashed"}} ] } }],
    });
  }

  // ---- 3a. Kopdes scenario grid (heatmap rollout x diversion -> revenue drag) ----
  function kopdesGrid() {
    const g = R.kopdes.grid;
    const cols = g[0].cells.map(c=>c.div);
    const rows = g.map(r=>r.rollout);
    const data = [];
    g.forEach((r,ri)=> r.cells.forEach((c,ci)=> data.push([ci, ri, +(c.drag*100).toFixed(2), c.tp])));
    const maxD = Math.max(...data.map(d=>d[2]));
    return Object.assign(T.base("Kopdes Merah Putih · grid kanibalisasi", "Rollout unit × diversi trafik → % pendapatan hilang"), {
      grid: { left:120, right:24, top:64, bottom:52, containLabel:true },
      xAxis:{ type:"category", data:cols, name:"diversi per gerai overlap", nameLocation:"middle", nameGap:30,
        nameTextStyle:{color:C.GRAY,fontSize:11}, axisLabel:T.axisText(), splitArea:{show:true}, axisLine:{lineStyle:{color:C.HAIR}} },
      yAxis:{ type:"category", data:rows, axisLabel:T.axisText(), splitArea:{show:true}, axisLine:{lineStyle:{color:C.HAIR}} },
      visualMap:{ min:0, max:maxD, calculable:true, orient:"horizontal", left:"center", bottom:2, dimension:2,
        itemWidth:14, itemHeight:120, inRange:{ color:[C.GROUND2, C.BLUE_LT, C.BLUE, C.RED] }, textStyle:{color:C.GRAY,fontSize:10} },
      tooltip:{ backgroundColor:C.NAVY, textStyle:{color:"#fff",fontSize:12},
        formatter:(d)=> `${rows[d.value[1]]} · ${cols[d.value[0]]}<br/>Pendapatan hilang: <b>${d.value[2]}%</b><br/>Dampak TP: <b>${rp(d.data[3])}</b>` },
      series:[{ type:"heatmap", data,
        label:{ show:true, formatter:(d)=> d.value[2]+"%\n"+Math.round(d.data[3]), color:C.NAVY, fontSize:11, fontWeight:700, lineHeight:13 },
        itemStyle:{ borderColor:C.WHITE, borderWidth:2 } }],
    });
  }

  // ---- 3b. Kopdes Monte Carlo TP-impact distribution ----
  function kopdesMC() {
    const mc = R.kopdes.mc, h = mc.hist;
    const bar = h.centers.map((c,i)=>[c,h.counts[i]]);
    return Object.assign(T.base("Kopdes · Monte Carlo dampak TP", "60k simulasi · parameter tak pasti (exposure, overlap, diversi)"), {
      grid: T.grid({ top: 64 }),
      xAxis:{ type:"value", name:"dampak TP (Rp/lembar)", nameLocation:"middle", nameGap:24,
        nameTextStyle:{color:C.GRAY,fontSize:11}, axisLabel:T.axisText(), splitLine:{show:false}, axisLine:{lineStyle:{color:C.HAIR}} },
      yAxis: T.valAxis("frekuensi"),
      tooltip:{ trigger:"axis", backgroundColor:C.NAVY, textStyle:{color:"#fff",fontSize:12} },
      series:[{ type:"bar", data:bar, barWidth:"92%", itemStyle:{color:T.alpha(C.RED,0.6)},
        markLine:{ silent:true, symbol:"none", label:{color:C.NAVY,fontSize:10,fontWeight:700,formatter:(p)=>p.name},
          data:[ {xAxis:mc.tp_p[0],name:"P5 "+nm(Math.round(mc.tp_p[0])),lineStyle:{color:C.RED_DK}},
                 {xAxis:mc.tp_p[1],name:"P50 "+nm(Math.round(mc.tp_p[1])),lineStyle:{color:C.NAVY,type:"dashed"}},
                 {xAxis:mc.tp_p[2],name:"P95 "+nm(Math.round(mc.tp_p[2])),lineStyle:{color:C.BLUE}} ] } }],
    });
  }

  // ---- 4a. variable-adjusted Monte Carlo fan chart ----
  function priceFan() {
    const mc = R.mc, f = mc.fan, P0 = mc.P0, tp = R.meta.tp;
    const x = f.days.map(d=> Math.round(d/21));  // trading days -> months
    const diff = (a,b)=> a.map((v,i)=> +(v-b[i]).toFixed(1));
    return Object.assign(T.base("Monte Carlo harga AMRT · 12 bulan", "GARCH-t (variance-targeted), "+ (mc.NP/1000)+"k lintasan · drift dinolkan (isolasi risiko)"), {
      grid: T.grid({ top: 64 }),
      legend:{ top:44, right:0, data:["Median","5–95%","25–75%"], textStyle:{fontSize:11,color:C.GRAY_DK} },
      xAxis:{ type:"category", data:x, name:"bulan", nameLocation:"middle", nameGap:24,
        nameTextStyle:{color:C.GRAY,fontSize:11}, axisLabel:Object.assign(T.axisText(),{interval:9}), axisLine:{lineStyle:{color:C.HAIR}} },
      yAxis: T.valAxis("harga (Rp)", (v)=>nm(v)),
      tooltip:{ trigger:"axis", backgroundColor:C.NAVY, textStyle:{color:"#fff",fontSize:12},
        valueFormatter:(v)=> v==null?"":rp(v) },
      series:[
        { name:"p5base", type:"line", data:f.p5, stack:"conf", showSymbol:false, lineStyle:{opacity:0}, silent:true, legendHoverLink:false, tooltip:{show:false} },
        { name:"5–95%", type:"line", data:diff(f.p25,f.p5), stack:"conf", showSymbol:false, lineStyle:{opacity:0}, areaStyle:{color:T.alpha(C.BLUE_LT,0.22)} },
        { name:"25–75%", type:"line", data:diff(f.p75,f.p25), stack:"conf", showSymbol:false, lineStyle:{opacity:0}, areaStyle:{color:T.alpha(C.BLUE,0.30)} },
        { name:"b7595", type:"line", data:diff(f.p95,f.p75), stack:"conf", showSymbol:false, lineStyle:{opacity:0}, areaStyle:{color:T.alpha(C.BLUE_LT,0.22)}, tooltip:{show:false} },
        { name:"Median", type:"line", data:f.p50, showSymbol:false, smooth:true, lineStyle:{width:2.6,color:C.NAVY},
          markLine:{ silent:true, symbol:"none", label:{fontSize:10,fontWeight:700,position:"insideStartTop",formatter:(p)=>p.name},
            data:[ {yAxis:P0,name:"Kini "+rp(P0),lineStyle:{color:C.NAVY,type:"dashed"}},
                   {yAxis:tp.best,name:"Best "+rp(tp.best),lineStyle:{color:C.GREEN,type:"dotted"}},
                   {yAxis:tp.base,name:"Base "+rp(tp.base),lineStyle:{color:C.BLUE_BRIGHT,type:"dashed"}},
                   {yAxis:tp.worst,name:"Worst "+rp(tp.worst),lineStyle:{color:C.RED,type:"dashed"}} ] } },
      ],
    });
  }

  // ---- 4b. terminal price distribution ----
  function termHist() {
    const mc = R.mc, h = mc.hist, tp = R.meta.tp, P0 = mc.P0;
    const bar = h.centers.map((c,i)=>({ value:[c,h.counts[i]],
      itemStyle:{ color: c<tp.worst? T.alpha(C.RED,0.75) : c<tp.base? T.alpha(C.RED_LT,0.6) :
        c<P0? T.alpha(C.BLUE_PALE,0.85) : T.alpha(C.BLUE,0.6) } }));
    return Object.assign(T.base("Distribusi harga 12 bulan (terminal)", "Prob. di bawah TP base = "+(mc.term.p_below_base*100).toFixed(0)+"% · prob. rugi = "+(mc.term.p_loss*100).toFixed(0)+"%"), {
      grid: T.grid({ top: 64 }),
      xAxis:{ type:"value", name:"harga terminal (Rp)", nameLocation:"middle", nameGap:24, min:400, max:3000,
        nameTextStyle:{color:C.GRAY,fontSize:11}, axisLabel:Object.assign(T.axisText(),{formatter:(v)=>nm(v)}),
        splitLine:{show:false}, axisLine:{lineStyle:{color:C.HAIR}} },
      yAxis: T.valAxis("frekuensi"),
      tooltip:{ trigger:"axis", backgroundColor:C.NAVY, textStyle:{color:"#fff",fontSize:12} },
      series:[{ type:"bar", data:bar, barWidth:"92%",
        markLine:{ silent:true, symbol:"none", label:{fontSize:10,fontWeight:700,formatter:(p)=>p.name},
          data:[ {xAxis:tp.worst,name:"Worst",lineStyle:{color:C.RED}},
                 {xAxis:tp.base,name:"Base",lineStyle:{color:C.BLUE_BRIGHT,type:"dashed"}},
                 {xAxis:P0,name:"Kini",lineStyle:{color:C.NAVY,type:"dashed"}},
                 {xAxis:tp.best,name:"Best",lineStyle:{color:C.GREEN,type:"dotted"}} ] } }],
    });
  }

  // ---- 5a. sensitivity tornado ----
  function tornado() {
    const s = R.sens, base = s.base;
    const drivers = s.tornado.map(t=>t.driver);
    const down = s.tornado.map(t=> +(Math.min(t.low,t.high)-base).toFixed(0));
    const up   = s.tornado.map(t=> +(Math.max(t.low,t.high)-base).toFixed(0));
    return Object.assign(T.base("Sensitivitas valuasi · tornado", "ΔTarget price (Rp) dari base "+rp(base)+" per pergerakan driver"), {
      grid:{ left:8, right:24, top:64, bottom:34, containLabel:true },
      xAxis:{ type:"value", name:"Δ TP (Rp)", nameLocation:"middle", nameGap:24, nameTextStyle:{color:C.GRAY,fontSize:11},
        axisLabel:Object.assign(T.axisText(),{formatter:(v)=> (v>0?"+":"")+v}), splitLine:{lineStyle:{color:C.GRID,type:"dashed"}}, axisLine:{show:false} },
      yAxis:{ type:"category", data:drivers, axisLabel:T.axisText(), axisLine:{lineStyle:{color:C.HAIR}}, axisTick:{show:false} },
      tooltip:{ trigger:"axis", backgroundColor:C.NAVY, textStyle:{color:"#fff",fontSize:12},
        formatter:(ps)=>{ const i=ps[0].dataIndex; const t=s.tornado[i];
          return `${t.driver}<br/>rendah: <b>${rp(t.low)}</b><br/>tinggi: <b>${rp(t.high)}</b>`; } },
      series:[
        { name:"downside", type:"bar", stack:"t", data:down, itemStyle:{color:C.RED} },
        { name:"upside", type:"bar", stack:"t", data:up, itemStyle:{color:C.BLUE_BRIGHT} },
      ],
    });
  }

  // ---- 6. risk matrix (likelihood x severity) ----
  function riskMatrix() {
    const m = R.matrix;
    const catColor = { Structural:C.RED, Operating:C.BLUE, Capital:C.BLUE_LT, Macro:C.NAVY, Policy:C.BLUE_MID };
    return Object.assign(T.base("Matriks risiko AMRT (R1–R5)", "Likelihood × Severity · ukuran = materialitas"), {
      grid:{ left:52, right:26, top:64, bottom:44, containLabel:true },
      xAxis:{ type:"value", name:"Likelihood", min:1, max:5, nameLocation:"middle", nameGap:26,
        nameTextStyle:{color:C.GRAY,fontSize:11}, axisLabel:T.axisText(), splitLine:{lineStyle:{color:C.GRID}}, axisLine:{lineStyle:{color:C.HAIR}} },
      yAxis:{ type:"value", name:"Severity", min:1, max:5, nameLocation:"middle", nameGap:30,
        nameTextStyle:{color:C.GRAY,fontSize:11}, axisLabel:T.axisText(), splitLine:{lineStyle:{color:C.GRID}}, axisLine:{lineStyle:{color:C.HAIR}} },
      tooltip:{ backgroundColor:C.NAVY, textStyle:{color:"#fff",fontSize:12},
        formatter:(d)=> `<b>${d.data.id}</b> · ${d.data.label}<br/>likelihood ${d.value[0]} · severity ${d.value[1]}` },
      series:[{
        type:"scatter",
        data:m.map(r=>({ value:[r.like,r.sev], id:r.id, label:r.label,
          symbolSize: 26 + (r.like*r.sev)*2.4,
          itemStyle:{ color:T.alpha(catColor[r.cat]||C.BLUE,0.82), borderColor:C.WHITE, borderWidth:2 } })),
        label:{ show:true, formatter:(d)=>d.data.id, color:"#fff", fontWeight:700, fontSize:12 },
        markArea:{ silent:true, itemStyle:{color:T.alpha(C.RED,0.06)},
          data:[[{xAxis:3.5,yAxis:3.5},{xAxis:5,yAxis:5}]] },
      }],
    });
  }

  w.CHARTS = { priceCtx, condVol, retHist, betaBar, macroStress, kopdesGrid, kopdesMC, priceFan, termHist, tornado, riskMatrix };
})(window);

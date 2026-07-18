/* AMRT Risk — THEME
 * Exact palette sampled from the Renaissance Whales AMRT report PDF:
 *   navy #102038 (primary banner), deep navy #0e2841/#0e1d3a, bright blue #043efd,
 *   blue #1c65fb, light-blue grounds #f6faff/#e6ecff/#e1eeff, Alfamart red #c00000.
 */
(function (w) {
  const C = {
    NAVY: "#102038", NAVY2: "#0e2841", NAVY3: "#0e1d3a", INK: "#0b1626",
    BLUE_BRIGHT: "#043efd", BLUE: "#1c65fb", BLUE_MID: "#2f6df6",
    BLUE_LT: "#6f9bff", BLUE_PALE: "#a9c4ff", BLUE_MIST: "#d7e3ff",
    GROUND: "#f6faff", GROUND2: "#e6ecff", GROUND3: "#e1eeff",
    RED: "#c00000", RED_LT: "#e04a4a", RED_DK: "#7a1414",
    GREEN: "#1f8a5b", GREEN_LT: "#4caf7d",
    GRID: "#dde5f4", HAIR: "#c9d6ee", PANEL: "#f4f7fd", WHITE: "#ffffff",
    GRAY_DK: "#31405c", GRAY: "#5b6b86", GRAY_LT: "#8a9ab5",
  };
  // navy -> bright-blue sequence for series & sequential ramps
  C.SERIES = [C.NAVY, C.BLUE_BRIGHT, C.BLUE_LT, C.BLUE, C.BLUE_PALE, C.GRAY];
  C.SEQ = [C.NAVY, "#173a6b", "#1c65fb", "#4f86ff", C.BLUE_LT, C.BLUE_PALE, C.BLUE_MIST];
  const FONT = "'Inter','Segoe UI',Arial,sans-serif";

  function hexToRgb(h){h=h.replace("#","");return [0,2,4].map(i=>parseInt(h.slice(i,i+2),16));}
  function rgbToHex(r){return "#"+r.map(v=>Math.round(Math.max(0,Math.min(255,v))).toString(16).padStart(2,"0")).join("");}
  function interp(stops,n){
    if(n<=1) return [stops[0]];
    const rgb=stops.map(hexToRgb), xs=stops.map((_,i)=>i/(stops.length-1)), out=[];
    for(let k=0;k<n;k++){const t=k/(n-1);let lo=0;while(lo<xs.length-2&&xs[lo+1]<t)lo++;
      const span=xs[lo+1]-xs[lo]||1,f=(t-xs[lo])/span;
      out.push(rgbToHex([0,1,2].map(c=>rgb[lo][c]+(rgb[lo+1][c]-rgb[lo][c])*f)));}
    return out;
  }
  function seq(n){ return n<=1?[C.NAVY]:interp(C.SEQ,n); }
  function alpha(hex,a){const[r,g,b]=hexToRgb(hex);return `rgba(${r},${g},${b},${a})`;}

  function compact(f,d){const a=Math.abs(f),dd=d==null?1:d;
    if(a>=1e12)return (f/1e12).toFixed(dd)+"T"; if(a>=1e9)return (f/1e9).toFixed(dd)+"B";
    if(a>=1e6)return (f/1e6).toFixed(dd)+"M"; if(a>=1e3)return (f/1e3).toFixed(dd)+"K";
    return f.toFixed(d==null?0:d);}
  function idr(v,d){ return "Rp"+Number(v).toLocaleString("id-ID",{maximumFractionDigits:d==null?0:d}); }
  function pct(v,d){ return ((v*100).toFixed(d==null?1:d)+"%").replace(".",","); }
  function num(v,d){ return Number(v).toLocaleString("id-ID",{maximumFractionDigits:d==null?0:d,minimumFractionDigits:d==null?0:d}); }

  // shared ECharts base fragments
  function grid(o){ return Object.assign({left:56,right:22,top:64,bottom:40,containLabel:true},o||{}); }
  function axisText(){ return {color:C.GRAY_DK,fontFamily:FONT,fontSize:11.5}; }
  function base(title, sub){
    return {
      backgroundColor:"transparent",
      textStyle:{fontFamily:FONT,color:C.INK},
      title: title ? {text:title, subtext:sub||"", left:0, top:4,
        textStyle:{color:C.NAVY,fontSize:14,fontWeight:700,fontFamily:FONT},
        subtextStyle:{color:C.GRAY,fontSize:11,fontFamily:FONT}} : undefined,
      tooltip:{ backgroundColor:C.NAVY, borderColor:C.NAVY, textStyle:{color:"#fff",fontFamily:FONT,fontSize:12},
        confine:true, axisPointer:{lineStyle:{color:C.BLUE_LT}, crossStyle:{color:C.BLUE_LT}} },
      legend:{ top:44, right:0, itemWidth:12, itemHeight:9, textStyle:{color:C.GRAY_DK,fontSize:11,fontFamily:FONT} },
    };
  }
  function catAxis(data,name){ return {type:"category",data,name:name||"",nameLocation:"middle",nameGap:26,
    nameTextStyle:{color:C.GRAY,fontSize:11},axisLabel:axisText(),
    axisLine:{lineStyle:{color:C.HAIR}},axisTick:{show:false}}; }
  function valAxis(name,fmt){ return {type:"value",name:name||"",nameTextStyle:{color:C.GRAY,fontSize:11},
    axisLabel:Object.assign(axisText(),fmt?{formatter:fmt}:{}),splitLine:{lineStyle:{color:C.GRID,type:"dashed"}},
    axisLine:{show:false},axisTick:{show:false}}; }

  w.T = { C, FONT, interp, seq, alpha, compact, idr, pct, num, grid, base, catAxis, valAxis, axisText };
})(window);

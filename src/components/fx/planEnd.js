// ── The Plan my trip ending: the drawing ─────────────────────────────────
// Six short endings, one canvas over the app, played when Plan my trip
// finishes. What they say is lib/planEnd/words.ts; the wiring PlanEndFx.tsx.
//
// Drawn in a 390-wide space on a phone and a 1440-wide space on a computer,
// scaled to the screen, and every frame is a pure function of the time `t`,
// so any moment can be drawn on its own (planEnd.test.ts draws them all).
//
// Plain JS on purpose: generated from the approved mock
// (https://claude.ai/artifact/SKPegpMchVTZyCmc78SxWM); edit here from now on.
/* eslint-disable */

// Brennan, 20 Dec 2026: the trip's name left too soon. Every ending is built
// by about 2.7s; this holds it, finished, for about four seconds more before
// the fade (a tap still ends it at once).
export const PLAN_END_LENGTH = 7.5;
/** How long the finished ending stays fully on screen before it fades. */
export const PLAN_END_HOLD = PLAN_END_LENGTH - 0.9 - 2.7;

/**
 * @param {HTMLCanvasElement} cv
 * @param {{ width: number, height: number, dpr?: number }} size the viewport, in CSS pixels
 */
export function createPlanEnd(cv, size) {
  var W = 390, H = 780, u = 1, K = 1, view = 'phone';
  var ctx = cv.getContext('2d');
  var mode = null, WD = null, TTL = '', DTS = '', RTE = '', t0 = 0, raf = 0, skipAt = -1, onDone = null;
  var T = PLAN_END_LENGTH, FADE = 0.9;
  function fitTo(s) {
    view = s.width < 768 ? 'phone' : 'computer';
    W = view === 'phone' ? 390 : 1440; u = view === 'phone' ? 1 : 1.4;
    var scale = s.width / W, dpr = Math.min(s.dpr || 1, 2);
    H = s.height / scale; K = scale * dpr;
    cv.width = Math.round(s.width * dpr); cv.height = Math.round(s.height * dpr);
  }
  fitTo(size);
  function words(w) { WD = w; TTL = w.title; DTS = w.dates; RTE = w.route; }
  var ph = function () { return view === 'phone'; };
  var MONO = "ui-monospace,Consolas,'Courier New',monospace", TEAL = '#0D9488';
  var R = function (i, j) { var x = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return x - Math.floor(x); };
  var clamp = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };
  var ease = function (v) { v = clamp(v); return v * v * (3 - 2 * v); };
  var lerp = function (a, b, p) { return a + (b - a) * p; };
  var back = function (v) { v = clamp(v); var c = 1.5; return 1 + (c + 1) * Math.pow(v - 1, 3) + c * Math.pow(v - 1, 2); };
  var outc = function (v) { return 1 - Math.pow(1 - clamp(v), 3); };
  function rr(x,y,w,h,r){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath()}
  function fontAbs(px,wt,fam){ctx.font=(wt||600)+' '+px+'px '+(fam||"'DM Sans', system-ui, sans-serif")}
  function veil(a){ctx.fillStyle='rgba(20,20,36,'+a+')';ctx.fillRect(0,0,W,H)}
  function txt(s,x,y,c,al){ctx.fillStyle=c;ctx.textAlign=al||'left';ctx.textBaseline='middle';ctx.fillText(s,x,y);ctx.textAlign='left'}
const DRUM=" ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789·'-";
function FACE(x,y,w,h,s,fs,bg,fg,r){rr(x,y,w,h,r*u);ctx.fillStyle=bg;ctx.fill();if(s&&s!==' '){let f=fs;fontAbs(f,700,MONO);while(ctx.measureText(s).width>w-6*u&&f>7){f-=.5;fontAbs(f,700,MONO)}txt(s,x+w/2,y+h/2+1,fg,'center')}ctx.fillStyle='rgba(0,0,0,.55)';ctx.fillRect(x,y+h/2-.5,w,1)}
function FLAP(x,y,w,h,o,n,p,fs,bg,fg,r){if(o===n||p>=1){FACE(x,y,w,h,n,fs,bg,fg,r);return}const hy=y+h/2;ctx.save();ctx.beginPath();ctx.rect(x,y,w,h/2);ctx.clip();FACE(x,y,w,h,n,fs,bg,fg,r);ctx.restore();ctx.save();ctx.beginPath();ctx.rect(x,hy,w,h/2);ctx.clip();FACE(x,y,w,h,p<.5?o:n,fs,bg,fg,r);ctx.restore();
  const sc=p<.5?1-2*p:2*p-1;ctx.save();ctx.translate(0,hy);ctx.scale(1,Math.max(.01,sc));ctx.translate(0,-hy);ctx.beginPath();p<.5?ctx.rect(x,y,w,h/2):ctx.rect(x,hy,w,h/2);ctx.clip();FACE(x,y,w,h,p<.5?o:n,fs,bg,fg,r);ctx.fillStyle='rgba(0,0,0,'+(.45*(1-sc))+')';ctx.fillRect(x,y,w,h);ctx.restore()}
function fitT(s,maxw,fs,wt=700,fam){let f=fs;fontAbs(f,wt,fam);while(ctx.measureText(s).width>maxw&&f>6){f-=.5;fontAbs(f,wt,fam)}return f}

  var FX = {
receipt(t){veil(.62);const P=ph(),pw=P?W*.78:Math.min(W*.3,420),x=(W-pw)/2,sy=P?120*u:110*u,fs=(P?14:13)*u,lh=fs*1.75;
  const L=[[TTL,'',2],[DTS,'',0],['','',3]].concat(WD.places.map(p=>[p,'',1]),WD.places.length?[['','',3]]:[]),hc=L.length*lh+40*u;
  rr(x-16*u,sy-30*u,pw+32*u,34*u,12*u);ctx.fillStyle='#2B2B3F';ctx.fill();ctx.fillStyle='#0B0B12';ctx.fillRect(x-4*u,sy-5*u,pw+8*u,5*u);
  const len=outc((t-.2)/1.5)*hc,tear=t>2.1?ease((t-2.1)/.6):0;
  ctx.save();ctx.translate(0,tear*46*u);ctx.rotate(tear*.015);ctx.beginPath();ctx.rect(x-30,sy,pw+60,H);ctx.clip();ctx.fillStyle='#FBF8F1';ctx.shadowColor='rgba(0,0,0,.4)';ctx.shadowBlur=18;ctx.shadowOffsetY=6;ctx.beginPath();ctx.moveTo(x,sy-2);ctx.lineTo(x+pw,sy-2);ctx.lineTo(x+pw,sy+len);for(let i=0;i<=18;i++)ctx.lineTo(x+pw-i*pw/18,sy+len+(i%2?6*u:0));ctx.closePath();ctx.fill();ctx.shadowColor='transparent';ctx.shadowOffsetY=0;
  L.forEach((l,i)=>{const Y=sy+len-hc+28*u+i*lh;if(Y<sy+8*u)return;if(l[2]===3){ctx.strokeStyle='#999';ctx.setLineDash([4*u,4*u]);ctx.lineWidth=1.2*u;ctx.beginPath();ctx.moveTo(x+18*u,Y);ctx.lineTo(x+pw-18*u,Y);ctx.stroke();ctx.setLineDash([]);return}
    if(l[2]===2){fitT(l[0],pw-36*u,fs*1.9,800,MONO);txt(l[0],x+pw/2,Y,'#111','center');return}if(l[2]===0){fontAbs(fs*.9,500,MONO);txt(l[0],x+pw/2,Y,'#555','center');return}
    fitT(l[0],pw-36*u,fs,700,MONO);txt(l[0],l[1]?x+18*u:x+pw/2,Y,'#111',l[1]?'left':'center');fontAbs(fs*.85,500,MONO);txt(l[1],x+pw-18*u,Y,'#444','right')});ctx.restore()},
board(t){ctx.fillStyle='rgba(14,14,22,.95)';ctx.fillRect(0,0,W,H);const P=ph(),MAXC=P?18:26,wrap=str=>{if(str.length<=MAXC)return[str];const out=[];let line='';for(const w of str.split(' ')){const nx=line?line+' '+w:w;if(nx.length>MAXC&&line){out.push(line);line=w}else line=nx}if(line)out.push(line);return out.length>2?[out[0],out.slice(1).join(' ')]:out},head=TTL?wrap(TTL):[],nt=head.length,rows=head.concat([WD.shortDates],WD.places.slice(0,2)).filter(Boolean),cols=Math.min(MAXC,Math.max(P?13:20,...rows.map(r=>r.length))),cw=P?(W-30)/cols:Math.min(56*u,(W-200)/cols),gx=cw*.08,ch=cw*1.45,rg=ch*.4,tot=rows.length*ch+(rows.length-1)*rg+(rows.length>nt+1?ch*.4:0),x0=(W-cols*cw)/2,y0=(H-tot)/2,CH='ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  rows.forEach((s0,r)=>{const pad=Math.floor((cols-s0.length)/2),s=(' '.repeat(Math.max(0,pad))+s0+' '.repeat(cols)).slice(0,cols),y=y0+r*(ch+rg)+(r>nt?ch*.4:0),fg=r<nt?'#F6C453':'#F3EEDB';
    for(let c=0;c<cols;c++){const x=x0+c*cw,st=.15+r*.28+c*.025,n=5+Math.floor(R(r*37+c,4)*5),k=(t-st)*17,seq=i=>i<=0?' ':i>=n?s[c]:CH[Math.floor(R(r*37+c,i)*CH.length)];
      if(k<=0||(s[c]===' '&&k>=n))FACE(x,y,cw-gx,ch,' ',ch*.7,'#24243A',fg,3);else if(k>=n)FACE(x,y,cw-gx,ch,s[c],ch*.7,'#24243A',fg,3);else{const i=Math.floor(k);FLAP(x,y,cw-gx,ch,seq(i),seq(i+1),k-i,ch*.7,'#24243A',fg,3)}}})},
flipclock(t){veil(.76);const S=ph()?1:1.5,g=10*S*u,dw=96*S*u,mw=124*S*u,h=132*S*u,tot=dw*2+mw+2*g,x0=(W-tot)/2,y0=H*.38-h/2;
  const seq=(WD.flips.length?WD.flips:[['','']]).map(d=>[d[0].padStart(2,' ')[0],d[0].padStart(2,' ')[1],d[1]]),N=seq.length-1;
  const tl=tt=>{const p=clamp((tt-.25)/2.1);return(p<.5?2*p*p:1-Math.pow(-2*p+2,2)/2)*N};
  const f=tl(t),i=Math.max(0,Math.min(N-1,Math.floor(f))),pr=f>=N?1:f-Math.floor(f),cur=seq[Math.min(N,i+1)],old=seq[i];
  const units=[[x0,dw,0,h*.78],[x0+dw+g,dw,1,h*.78],[x0+2*dw+2*g,mw,2,h*.44]];
  units.forEach(([x,w,k,fs])=>FLAP(x,y0,w,h,f>=N?cur[k]:old[k],cur[k],f>=N?1:clamp(pr*1.25-k*.08),fs,'#20202F','#F3EEDB',8));
  const ly=y0+h+g*1.6,lh2=62*S*u,lp=clamp((t-2.35)/.35);FLAP(x0,ly,tot,lh2,' ',TTL,lp<=0?0:lp,30*S*u,'#20202F','#F6C453',8);},
tag(t){veil(.66);const P=ph(),w=P?W*.76:540,h=w*.58,ax=W/2,ay=H*.04,Ls=P?H*.2:H*.16,drop=back((t-.1)/.55),yo=(1-drop)*-H*.7,tt=t-.45,th=tt<0?.3:.3*Math.exp(-tt*1.7)*Math.cos(tt*6.2);
  ctx.save();ctx.translate(ax,ay+yo);ctx.rotate(th);ctx.strokeStyle='#E8E0CC';ctx.lineWidth=2*u;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(0,Ls);ctx.stroke();ctx.translate(0,Ls);
  const top=-h*.12,c=20*u;ctx.beginPath();ctx.moveTo(-w/2+c,top);ctx.lineTo(w/2-c,top);ctx.lineTo(w/2,top+c);ctx.lineTo(w/2,top+h);ctx.lineTo(-w/2,top+h);ctx.lineTo(-w/2,top+c);ctx.closePath();
  const g=ctx.createLinearGradient(0,top,0,top+h);g.addColorStop(0,'#EDD9AC');g.addColorStop(1,'#D6B77C');ctx.fillStyle=g;ctx.shadowColor='rgba(0,0,0,.45)';ctx.shadowBlur=24;ctx.shadowOffsetY=10;ctx.fill();ctx.shadowColor='transparent';ctx.shadowOffsetY=0;
  ctx.fillStyle='#B91C1C';ctx.fillRect(-w/2,top+h*.2,w,6*u);ctx.fillStyle='#C9A86A';ctx.beginPath();ctx.arc(0,0,13*u,0,7);ctx.fill();ctx.fillStyle='#1E1D2B';ctx.beginPath();ctx.arc(0,0,5.5*u,0,7);ctx.fill();
  ctx.strokeStyle='rgba(60,40,20,.25)';ctx.setLineDash([4*u,4*u]);ctx.lineWidth=1*u;ctx.strokeRect(-w/2+10*u,top+h*.28,w-20*u,h*.64);ctx.setLineDash([]);
  fitT(TTL,w*.8,w*.15,800);txt(TTL,0,top+h*.45,'#2A1E10','center');fitT(DTS,w*.8,w*.055,600,MONO);txt(DTS,0,top+h*.65,'#4A3520','center');fitT(RTE,w*.8,w*.055,700,MONO);txt(RTE,0,top+h*.8,'#4A3520','center');ctx.restore()},
ticket(t){veil(.66);const P=ph(),w=P?W*.82:600,h=w*.5,x=(W-w)/2,slot=P?H*.22:H*.2,out=outc((t-.2)/.9),pt=t-1.9,sh=pt>0&&pt<.15?Math.sin(pt*90)*3*u*(1-pt/.15):0,y=slot-h+out*(h+18*u)+sh;
  ctx.save();ctx.beginPath();ctx.rect(0,slot,W,H);ctx.clip();ctx.save();rr(x,y,w,h,10*u);ctx.fillStyle='#F3C7A6';ctx.shadowColor='rgba(0,0,0,.4)';ctx.shadowBlur=18;ctx.shadowOffsetY=8;ctx.fill();ctx.shadowColor='transparent';ctx.shadowOffsetY=0;ctx.clip();
  ctx.strokeStyle='rgba(154,52,18,.13)';ctx.lineWidth=1;for(let k=0;k<26;k++){ctx.beginPath();for(let q=0;q<=40;q++){const xx=x+q*w/40,yy=y+k*h/25+Math.sin(q*.5+k*.7)*4*u;q?ctx.lineTo(xx,yy):ctx.moveTo(xx,yy)}ctx.stroke()}
  ctx.strokeStyle='rgba(154,52,18,.55)';ctx.lineWidth=1.5*u;rr(x+10*u,y+10*u,w-20*u,h-20*u,6*u);ctx.stroke();
  fitT(TTL,w*.66,w*.12,800);txt(TTL,x+28*u,y+h*.36,'#7C2D12');fitT(RTE,w*.66,w*.048,700,MONO);txt(RTE,x+28*u,y+h*.6,'#7C2D12');fitT(DTS,w*.66,w*.045,500,MONO);txt(DTS,x+28*u,y+h*.76,'#9A3412');
  if(pt>0){ctx.globalCompositeOperation='destination-out';ctx.beginPath();ctx.arc(x+w*.85,y+h*.32,10*u,0,7);ctx.fill();ctx.globalCompositeOperation='source-over'}ctx.restore();
  if(pt>0&&pt<1.2){ctx.fillStyle='#F3C7A6';ctx.beginPath();ctx.arc(x+w*.85+pt*20*u,y+h*.32+pt*pt*500*u,10*u,0,7);ctx.fill()}ctx.restore();
  rr(x-30*u,slot-60*u,w+60*u,64*u,14*u);ctx.fillStyle='#2B2B3F';ctx.fill();ctx.fillStyle='#0B0B12';ctx.fillRect(x-6*u,slot-4*u,w+12*u,5*u);ctx.fillStyle=t<1.2&&(t*6%1)<.5?'#34D399':'#065F46';ctx.beginPath();ctx.arc(x+w+10*u,slot-30*u,4*u,0,7);ctx.fill()},
neon(t){ctx.fillStyle='rgba(18,14,22,.94)';ctx.fillRect(0,0,W,H);ctx.fillStyle='rgba(255,255,255,.025)';for(let y=0;y<H;y+=22*u){ctx.fillRect(0,y,W,1.5);for(let x=((y/(22*u))%2)*30*u;x<W;x+=60*u)ctx.fillRect(x,y,1.5,22*u)}
  const P=ph(),lines=[[TTL,P?W*.84:W*.5,P?72:96,'255,70,140'],[DTS,P?W*.8:W*.4,P?22:26,'80,220,255'],[RTE,P?W*.8:W*.4,P?22:26,'255,196,80']],y0=H*.4;
  const on0=clamp((t-.5)/.4);if(on0>0){const g=ctx.createRadialGradient(W/2,y0,0,W/2,y0,W*.5);g.addColorStop(0,'rgba(255,70,140,'+(.18*on0)+')');g.addColorStop(1,'rgba(255,70,140,0)');ctx.fillStyle=g;ctx.fillRect(0,0,W,H)}
  lines.forEach(([s,mw,fs,col],li)=>{const f=fitT(s,mw,fs*u,800);const tw=ctx.measureText(s).width,y=y0+(li===0?0:li===1?f*1.4+fs*u*.2:f*1.4+52*u*(P?1:1.2));let cx=W/2-tw/2;ctx.lineJoin='round';
    for(let c=0;c<s.length;c++){const ch=s[c],cw=ctx.measureText(ch).width,st=.3+li*.6+c*.045+R(li*50+c,3)*.15,a=t-st,on=a>.35||(a>0&&R(li*50+c,Math.floor(t*24))>.45);
      if(ch!==' '){ctx.textBaseline='middle';if(on){ctx.shadowColor='rgba('+col+',1)';ctx.shadowBlur=22*u;ctx.strokeStyle='rgba('+col+',1)';ctx.lineWidth=(li?2.2:3.6)*u;ctx.strokeText(ch,cx,y);ctx.shadowBlur=0;ctx.strokeStyle='rgba(255,255,255,.85)';ctx.lineWidth=(li?.8:1.2)*u;ctx.strokeText(ch,cx,y)}else{ctx.shadowBlur=0;ctx.strokeStyle='rgba(255,255,255,.1)';ctx.lineWidth=(li?2:3)*u;ctx.strokeText(ch,cx,y)}}cx+=cw}ctx.shadowColor='transparent';ctx.shadowBlur=0})},

  };
  function env(t) { var fs = skipAt >= 0 ? skipAt : T - FADE, fl = skipAt >= 0 ? 0.3 : FADE; return clamp(t / 0.3) * (t < fs ? 1 : clamp(1 - (t - fs) / fl)); }
  function draw(t) {
    ctx.setTransform(K, 0, 0, K, 0, 0); ctx.clearRect(0, 0, W, H);
    ctx.globalAlpha = env(t); FX[mode](t); ctx.globalAlpha = 1;
  }
  function frame(now) {
    var t = (now - t0) / 1000, end = skipAt >= 0 ? skipAt + 0.3 : T;
    if (t >= end) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); raf = 0; mode = null; var d = onDone; onDone = null; if (d) d(); return; }
    draw(t); raf = requestAnimationFrame(frame);
  }
  return {
    /** Play `kind` once with these words; `done` runs when it has faded out. */
    play: function (kind, w, done) { if (!FX[kind]) { if (done) done(); return; } words(w); mode = kind; skipAt = -1; onDone = done || null; t0 = performance.now(); if (!raf) raf = requestAnimationFrame(frame); },
    /** Draw one moment and hold it (tests, previews). */
    still: function (kind, w, t) { if (!FX[kind]) return; words(w); mode = kind; skipAt = -1; draw(t); },
    /** A touch: fade out now. */
    skip: function () { if (mode && skipAt < 0) { var t = (performance.now() - t0) / 1000; if (t < T - FADE) skipAt = t; } },
    stop: function () { if (raf) cancelAnimationFrame(raf); raf = 0; mode = null; onDone = null; },
    resize: function (s) { fitTo(s); },
    kinds: Object.keys(FX),
  };
}

// Live log-log chart: signal against distance. Drawn from what the page already shows (probe values and the measurement log).
const log=document.querySelector('#logbody'),res=document.querySelector('#result'),tbl=log?.closest('table');
if(log&&res&&tbl){
  const st=document.createElement('style');st.textContent=`.sig-chart{margin:14px 0;padding:12px 12px 8px;border:1px solid #cddbed;border-radius:12px;background:#fff}.sig-chart figcaption{font-size:12px;color:#546579;line-height:1.5;margin-bottom:6px}.sig-chart figcaption b{color:#182536}.sig-chart svg{display:block;width:100%;height:auto}.sig-chart .ax{stroke:#d9e1ec;stroke-width:1}.sig-chart .tk{font:10px system-ui,sans-serif;fill:#6b7c90}.sig-chart .cv{fill:none;stroke:#2554c7;stroke-width:2.2}.sig-chart .cv.old{stroke:#9db4de;stroke-width:1.2;stroke-dasharray:4 3}.sig-chart .pt{fill:#fff;stroke:#2554c7;stroke-width:2}.sig-chart .live{fill:#d97706;stroke:#fff;stroke-width:2}.sig-chart .lg{display:flex;gap:14px;flex-wrap:wrap;font-size:11px;color:#546579;margin-top:4px}.sig-chart .lg i{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:5px;vertical-align:-1px}`;document.head.append(st);
  const fig=document.createElement('figure');fig.className='sig-chart';fig.setAttribute('aria-label','Chart of signal against distance, both on logarithmic scales');
  tbl.before(fig);
  const W=320,H=190,L=34,R=10,T=8,Bm=26,X0=1,X1=10,Y0=0.005,Y1=30;
  const lx=d=>L+(Math.log(d)-Math.log(X0))/(Math.log(X1)-Math.log(X0))*(W-L-R);
  const ly=s=>T+(1-(Math.log(s)-Math.log(Y0))/(Math.log(Y1)-Math.log(Y0)))*(H-T-Bm);
  const LM=()=>window.LAB_MODEL||{pa:1,pb:-2,aShort:'Mass',bShort:'Dist.',readingName:'Relative signal',bench:'Gravity well'};
  const curve=m=>{const l=LM();let p='';for(let i=0;i<=40;i++){const d=X0*Math.pow(X1/X0,i/40);p+=(i?'L':'M')+lx(d).toFixed(1)+' '+ly(Math.pow(m,l.pa)*Math.pow(d,l.pb)).toFixed(1)}return p};
  const interp=document.querySelector('#interpretation');
  const PAL=['#2554c7','#0f8a6a','#b4237a','#8a5a00','#5b3fc4','#a43b1c'];
  function draw(){
    const l0=LM(),m=parseFloat(document.querySelector('#massValue')?.textContent)||5,d=parseFloat(document.querySelector('#distanceValue')?.textContent)||4,s=Math.pow(m,l0.pa)*Math.pow(d,l0.pb);
    const open=!!interp&&!interp.hidden;
    const rows=[...log.querySelectorAll('tr')].map(r=>{const c=[...r.children];return {bench:c[1]?.textContent,vals:[parseFloat(c[0]?.textContent),parseFloat(c[2]?.textContent),parseFloat(c[3]?.textContent),parseFloat(c[4]?.textContent)]};}).filter(r=>r.bench===l0.bench&&r.vals[1]>0&&r.vals[2]>0).map(r=>r.vals);
    const ms=[...new Set([...rows.map(r=>r[1]),m])].sort((x,y)=>x-y);const col=v=>PAL[ms.indexOf(v)%PAL.length];
    let g='';[0.01,0.1,1,10].forEach(v=>{g+=`<line class="ax" x1="${L}" x2="${W-R}" y1="${ly(v)}" y2="${ly(v)}"/><text class="tk" x="${L-4}" y="${ly(v)+3}" text-anchor="end">${v}</text>`});
    [1,2,4,10].forEach(v=>{g+=`<line class="ax" y1="${T}" y2="${H-Bm}" x1="${lx(v)}" x2="${lx(v)}"/><text class="tk" x="${lx(v)}" y="${H-Bm+12}" text-anchor="middle">${v}</text>`});
    g+=`<text class="tk" x="${L+2}" y="${T+9}">${l0.readingName.toLowerCase()}</text><text class="tk" x="${(L+W-R)/2}" y="${H-3}" text-anchor="middle">${l0.bShort.toLowerCase()}</text>`;
    if(open)ms.forEach(mm=>g+=`<path class="cv${mm===m?'':' old'}" style="stroke:${col(mm)}" d="${curve(mm)}"/>`);
    rows.forEach(r=>{const y=ly(r[3]>0?r[3]:Math.pow(r[1],l0.pa)*Math.pow(r[2],l0.pb));g+=`<circle class="pt" style="stroke:${col(r[1])}" cx="${lx(r[2])}" cy="${y}" r="4.2"/><text class="tk" x="${lx(r[2])+7}" y="${y-5}" style="fill:${col(r[1])}">${l0.aShort.toLowerCase()}${r[1]}</text>`});
    g+=`<circle class="live" cx="${lx(d)}" cy="${ly(s)}" r="5.5"/>`;
    const cap=open?`<b>The law curve for each ${l0.aShort.toLowerCase()} value you used.</b> Lines are the law, dots are your measurements. Both axes are logarithmic.`:`<b>Your measurements so far.</b> Each dot is one recorded row, labeled with its ${l0.aShort.toLowerCase()} value. Lock a prediction to see how the law line compares.`;
    const lg=ms.map(v=>`<span><i style="background:${col(v)}"></i>${l0.aShort.toLowerCase()} ${v}${v===m?' (now)':''}</span>`).join('');
    fig.innerHTML=`<figcaption>${cap}</figcaption><svg viewBox="0 0 ${W} ${H}" role="img" aria-hidden="true">${g}</svg><div class="lg"><span><i style="background:#d97706"></i>live probe</span>${lg}</div>`;
  }
  new MutationObserver(draw).observe(res,{childList:true,characterData:true,subtree:true});
  if(interp)new MutationObserver(draw).observe(interp,{attributes:true,attributeFilter:['hidden']});
  new MutationObserver(draw).observe(log,{childList:true,subtree:true});
  draw();
}

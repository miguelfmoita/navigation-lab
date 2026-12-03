'use strict';
(function(){
const note=$('navNote'),bar=$('navBar');
let lastFix=null,route=null,last=null,projection=null,stale=true;
const enabled=$('navEnable'),body=$('navBody');
try{enabled.checked=localStorage.getItem('nav-lab-progress-visible')==='1'}catch(e){}body.hidden=!enabled.checked;
enabled.onchange=()=>{body.hidden=!enabled.checked;try{localStorage.setItem('nav-lab-progress-visible',enabled.checked?'1':'0')}catch(e){}};
const distanceText=k=>k<1?fmt(Math.max(0,k)*1000,0)+' m':fmt(k)+' km';
const elevationText=(m,sign)=>Math.round(m)===0?'0 m':sign+fmt(m,0)+' m';
function offText(m,warning=false){$('navOff').textContent=Number.isFinite(m)?fmt(m,0)+' m':'—';$('navOff').parentElement.dataset.state=warning?'warn':''}
function calculate(d,c,previous){
 const cos=Math.cos(c.latitude*rad), candidates=[];let up=0,down=0;
 for(const s of d.segments)for(let i=1;i<s.length;i++){
  const a=s[i-1],b=s[i],x=(a.lon-c.longitude)*cos,y=a.lat-c.latitude,dx=(b.lon-a.lon)*cos,dy=b.lat-a.lat,den=dx*dx+dy*dy;
  const t=den?Math.max(0,Math.min(1,-(x*dx+y*dy)/den)):0;
  const dz=a.z===null||b.z===null?0:b.z-a.z,du=Math.max(0,dz),dd=Math.max(0,-dz);
  if(den)candidates.push({k:a.k+t*(b.k-a.k),z:a.z===null||b.z===null?null:a.z+t*dz,off:Math.hypot(x+t*dx,y+t*dy)*111195,up:up+t*du,down:down+t*dd});
  up+=du;down+=dd;
 }
 if(!candidates.length)return null;
 const best=candidates.reduce((a,b)=>a.off<=b.off?a:b);
 const tolerance=Math.min(25,Math.max(5,c.accuracy));
 const near=candidates.filter(p=>p.off<=best.off+tolerance);
 // Avoid biasing the very first fix toward the start except at a closed loop's common endpoint.
 let chosen=best;
 if(previous){const score=p=>p.off+Math.min(100,Math.abs(p.k-previous.k)*1000)*.35;chosen=near.reduce((a,b)=>score(a)<=score(b)?a:b)}
 if(!previous&&dist(d.pts[0],d.pts.at(-1))<.025&&best.off<35){
 const start=near.filter(p=>p.k<.06),end=near.filter(p=>p.k>d.k-.06);
 if(start.length&&end.length)chosen=start.reduce((a,b)=>a.off<=b.off?a:b);
 }
 const ambiguous=near.some(p=>Math.abs(p.k-chosen.k)>.12&&Math.abs(p.off-chosen.off)<=tolerance);
 return {...chosen,nearestOff:best.off,ambiguous};
}
function clear(msg,off=null){offText(off,Number.isFinite(off));projection=null;bar.style.width='0%';$('navPct').textContent='—';for(const id of ['navDone','navLeft','navUp','navDown','navUpLeft','navDownLeft'])$(id).textContent='—';note.textContent=msg;drawProfile()}
function update(){
 if(route!==current){route=current;last=null;projection=null}
 if(!current||!lastFix||stale){clear(!current?'Seleciona um percurso.':stale&&lastFix?'Sem posição GPS recente.':'Ativa o GPS para calcular a progressão.');return}
 if(lastFix.accuracy>50){clear('Precisão GPS insuficiente (> 50 m).');return}
 const p=calculate(current,lastFix,last);
 if(!p){clear('Não foi possível projetar a posição.');return}
 if(p.nearestOff>Math.max(75,2*lastFix.accuracy)){clear('Longe do percurso · '+fmt(p.nearestOff,0)+' m. Progressão suspensa.',p.nearestOff);return}
 projection=p;last=p;offText(p.nearestOff,p.nearestOff>Math.max(15,lastFix.accuracy));const k=Math.max(0,Math.min(current.k,p.k)),pct=100*k/current.k;
 $('navPct').textContent=fmt(pct,1)+'%';bar.style.width=pct+'%';
 $('navDone').textContent=distanceText(k);$('navLeft').textContent=distanceText(current.k-k);
 $('navUp').textContent=current.complete?elevationText(p.up,'+'):'—';$('navDown').textContent=current.complete?elevationText(p.down,'−'):'—';
 $('navUpLeft').textContent=current.complete?elevationText(Math.max(0,current.up-p.up),'+'):'—';$('navDownLeft').textContent=current.complete?elevationText(Math.max(0,current.down-p.down),'−'):'—';
 note.textContent='Projeção no GPX · '+fmt(p.off,0)+' m até ao segmento'+(p.ambiguous?' · cruzamento/retorno: posição aproximada':'')+(p.off>Math.max(15,lastFix.accuracy)?' · fora do traçado':'')+'. Valores teóricos, não atividade registada.';
 drawProfile();
}
window.navFix=function(c,isStale=false){lastFix=c;stale=isStale||!c;if(!c)last=null;update()};
window.navRouteChanged=update;
window.navProfile=function(ctx,x,y,h){if(!projection||route!==current)return;const xx=x(projection.k);ctx.save();ctx.strokeStyle='#1769ee';ctx.lineWidth=2;ctx.setLineDash([4,3]);ctx.beginPath();ctx.moveTo(xx,12);ctx.lineTo(xx,h-26);ctx.stroke();ctx.setLineDash([]);if(projection.z!==null){ctx.fillStyle='#1769ee';ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.beginPath();ctx.arc(xx,y(projection.z),6,0,Math.PI*2);ctx.fill();ctx.stroke()}ctx.restore()};
$('navReset').onclick=()=>{last=null;update()};
})();
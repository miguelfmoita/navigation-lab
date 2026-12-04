'use strict';
(function(){
const note=$('navNote'),bar=$('navBar');
let lastFix=null,route=null,last=null,projection=null,stale=true,motion=null,anchor=null,lastTime=0,routeKey='';
const MAX_MEMORY_AGE=12*3600*1000;
function keyFor(d){if(!d)return '';let h=2166136261;for(const c of d.xml){h=Math.imul(h^c.charCodeAt(0),16777619)}return 'nav-lab-projection-v1:'+ (h>>>0).toString(16)}
function restore(){try{const m=JSON.parse(localStorage.getItem(routeKey)||'null');if(m&&Number.isFinite(m.k)&&m.k>=0&&m.k<=current.k&&Date.now()-m.time>=0&&Date.now()-m.time<MAX_MEMORY_AGE)return {k:m.k,time:m.time,restored:true}}catch(e){}return null}
function save(p){try{localStorage.setItem(routeKey,JSON.stringify({k:p.k,time:Date.now()}))}catch(e){}}
function movement(c,time){if(!anchor||time<=anchor.time||time-anchor.time>60000){anchor={c,time};return null}const dx=(c.longitude-anchor.c.longitude)*Math.cos(c.latitude*rad)*111195,dy=(c.latitude-anchor.c.latitude)*111195,d=Math.hypot(dx,dy),threshold=Math.max(8,Math.hypot(c.accuracy,anchor.c.accuracy));if(d<threshold)return motion&&time-motion.time<15000?motion:null;const dt=(time-anchor.time)/1000;anchor={c,time};if(d/dt>5)return null;return {x:dx/d,y:dy/d,time,meters:d}}

const enabled=$('navEnable'),body=$('navBody');
try{enabled.checked=localStorage.getItem('nav-lab-progress-visible')==='1'}catch(e){}body.hidden=!enabled.checked;
enabled.onchange=()=>{body.hidden=!enabled.checked;try{localStorage.setItem('nav-lab-progress-visible',enabled.checked?'1':'0')}catch(e){}};
const distanceText=k=>k<1?fmt(Math.max(0,k)*1000,0)+' m':fmt(k)+' km';
const elevationText=(m,sign)=>Math.round(m)===0?'0 m':sign+fmt(m,0)+' m';
function offText(m,warning=false){$('navOff').textContent=Number.isFinite(m)?fmt(m,0)+' m':'—';$('navOff').parentElement.dataset.state=warning?'warn':''}
function calculate(d,c,previous,heading,time){
 const cos=Math.cos(c.latitude*rad), candidates=[];let up=0,down=0;
 for(const s of d.segments)for(let i=1;i<s.length;i++){
  const a=s[i-1],b=s[i],x=(a.lon-c.longitude)*cos,y=a.lat-c.latitude,dx=(b.lon-a.lon)*cos,dy=b.lat-a.lat,den=dx*dx+dy*dy;
  const t=den?Math.max(0,Math.min(1,-(x*dx+y*dy)/den)):0;
  const dz=a.z===null||b.z===null?0:b.z-a.z,du=Math.max(0,dz),dd=Math.max(0,-dz);
  if(den)candidates.push({k:a.k+t*(b.k-a.k),z:a.z===null||b.z===null?null:a.z+t*dz,off:Math.hypot(x+t*dx,y+t*dy)*111195,up:up+t*du,down:down+t*dd,tx:dx/Math.sqrt(den),ty:dy/Math.sqrt(den)});
  up+=du;down+=dd;
 }
 if(!candidates.length)return null;
 const best=candidates.reduce((a,b)=>a.off<=b.off?a:b);
 const tolerance=Math.min(25,Math.max(5,c.accuracy));
 const near=candidates.filter(p=>p.off<=best.off+tolerance);
 // Continuity is preferred for nearby fixes; direction only resolves competing branches.
 let chosen=best;
 const elapsed=previous?Math.max(0,(time-previous.time)/1000):0;
 const continuity=previous&&!previous.restored&&elapsed<60;
 const expected=heading?heading.meters:0;
 const competing=near.some(q=>Math.abs(q.k-best.k)>.12);
 const score=q=>{
   let cost=q.off;
   if(previous){const delta=Math.abs(q.k-previous.k)*1000;cost+=(continuity?0.35:0.12)*Math.min(100,Math.max(0,delta-(continuity?expected:0)))}
   if(heading&&competing){const alignment=q.tx*heading.x+q.ty*heading.y;cost+=(1-alignment)*12}
   return cost;
 };
 if(previous||heading)chosen=near.reduce((a,b)=>score(a)<=score(b)?a:b);
 if(!previous&&!heading&&dist(d.pts[0],d.pts.at(-1))<.025&&best.off<35){
 const start=near.filter(p=>p.k<.06),end=near.filter(p=>p.k>d.k-.06);
 if(start.length&&end.length)chosen=start.reduce((a,b)=>a.off<=b.off?a:b);
 }
 const ambiguous=near.some(p=>Math.abs(p.k-chosen.k)>.12&&Math.abs(p.off-chosen.off)<=tolerance);
 return {...chosen,nearestOff:best.off,ambiguous,time};
}
function clear(msg,off=null){offText(off,Number.isFinite(off));projection=null;bar.style.width='0%';$('navPct').textContent='—';for(const id of ['navDone','navLeft','navUp','navDown','navUpLeft','navDownLeft'])$(id).textContent='—';note.textContent=msg;window.wpNavPosition?.(null,null);drawProfile()}
function update(){
 if(route!==current){route=current;routeKey=keyFor(current);last=current?restore():null;projection=null}
 if(!current||!lastFix||stale){clear(!current?'Seleciona um percurso.':stale&&lastFix?'Sem posição GPS recente.':'Ativa o GPS para calcular a progressão.');return}
 if(lastFix.accuracy>50){clear('Precisão GPS insuficiente (> 50 m).');return}
 const p=calculate(current,lastFix,last,motion,lastTime);
 if(!p){clear('Não foi possível projetar a posição.');return}
 if(p.nearestOff>Math.max(75,2*lastFix.accuracy)){clear('Longe do percurso · '+fmt(p.nearestOff,0)+' m. Progressão suspensa.',p.nearestOff);return}
 projection=p;last=p;if(!p.ambiguous||motion)save(p);offText(p.nearestOff,p.nearestOff>Math.max(15,lastFix.accuracy));const k=Math.max(0,Math.min(current.k,p.k)),pct=100*k/current.k;
 $('navPct').textContent=fmt(pct,1)+'%';bar.style.width=pct+'%';
 $('navDone').textContent=distanceText(k);$('navLeft').textContent=distanceText(current.k-k);
 $('navUp').textContent=current.complete?elevationText(p.up,'+'):'—';$('navDown').textContent=current.complete?elevationText(p.down,'−'):'—';
 $('navUpLeft').textContent=current.complete?elevationText(Math.max(0,current.up-p.up),'+'):'—';$('navDownLeft').textContent=current.complete?elevationText(Math.max(0,current.down-p.down),'−'):'—';
 note.textContent='Projeção no GPX · '+fmt(p.off,0)+' m até ao segmento'+(p.ambiguous?' · cruzamento/retorno: posição aproximada':'')+(p.off>Math.max(15,lastFix.accuracy)?' · fora do traçado':'')+'. Valores teóricos, não atividade registada.';
 window.wpNavPosition?.(p,lastFix);drawProfile();
}
window.navFix=function(c,isStale=false,time=Date.now()){lastFix=c;stale=isStale||!c;if(!c){last=null;anchor=null;motion=null;route=null}else if(!isStale&&time>lastTime){motion=c.accuracy<=50?movement(c,time):null;lastTime=time}update()};
window.navRouteChanged=update;
window.navProfile=function(ctx,x,y,h){if(!projection||route!==current)return;const xx=x(projection.k);ctx.save();ctx.strokeStyle='#1769ee';ctx.lineWidth=2;ctx.setLineDash([4,3]);ctx.beginPath();ctx.moveTo(xx,12);ctx.lineTo(xx,h-26);ctx.stroke();ctx.setLineDash([]);if(projection.z!==null){ctx.fillStyle='#1769ee';ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.beginPath();ctx.arc(xx,y(projection.z),6,0,Math.PI*2);ctx.fill();ctx.stroke()}ctx.restore()};
$('navReset').onclick=()=>{last=null;anchor=null;motion=null;try{localStorage.removeItem(routeKey)}catch(e){}update()};
})();
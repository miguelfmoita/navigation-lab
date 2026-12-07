'use strict';
(function(){
const note=$('navNote'),bar=$('navBar');
let lastFix=null,route=null,last=null,projection=null,stale=true,motion=null,anchor=null,lastTime=0,routeKey='',choices=[],resolving=false,manual=null,debug={},previousFix=null;
const MAX_MEMORY_AGE=12*3600*1000;
function keyFor(d){if(!d)return '';let h=2166136261;for(const c of d.xml){h=Math.imul(h^c.charCodeAt(0),16777619)}return 'nav-lab-projection-v1:'+ (h>>>0).toString(16)}
function restore(){try{const m=JSON.parse(localStorage.getItem(routeKey)||'null');if(m&&Number.isFinite(m.k)&&m.k>=0&&m.k<=current.k&&Date.now()-m.time>=0&&Date.now()-m.time<MAX_MEMORY_AGE)return {k:m.k,time:m.time,restored:true}}catch(e){}return null}
function save(p){try{localStorage.setItem(routeKey,JSON.stringify({k:p.k,time:Date.now()}))}catch(e){}}
function movement(c,time){if(!anchor||time<=anchor.time||time-anchor.time>60000){anchor={c,time};return null}const dx=(c.longitude-anchor.c.longitude)*Math.cos(c.latitude*rad)*111195,dy=(c.latitude-anchor.c.latitude)*111195,d=Math.hypot(dx,dy),threshold=Math.max(8,Math.hypot(c.accuracy,anchor.c.accuracy));if(d<threshold)return motion&&time-motion.time<6000?motion:null;const dt=(time-anchor.time)/1000;anchor={c,time};if(d/dt>5)return null;return {x:dx/d,y:dy/d,time,meters:d}}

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
 // Group geometrically plausible projections into separate curvilinear passages.
 const sorted=near.slice().sort((a,b)=>a.k-b.k),groups=[];
 for(const q of sorted){const g=groups.at(-1);if(g&&q.k-g.at(-1).k<=.035)g.push(q);else groups.push([q])}
 const branches=groups.map(g=>g.reduce((a,b)=>a.off<=b.off?a:b));
 const elapsed=previous?Math.max(0,(time-previous.time)/1000):0;
 const limit=previous?Math.max(25,3*Math.min(elapsed,120)+2*c.accuracy):Infinity;
 const delta=q=>previous?Math.abs(q.k-previous.k)*1000:0;
 const align=q=>heading?q.tx*heading.x+q.ty*heading.y:null;
 const local=previous?near.filter(q=>delta(q)<=limit):near;
 const pool=local.length?local:near;
 // A distant branch cannot win merely through a noisy heading. At a turnaround,
 // the two passages become locally reachable and forward alignment can win.
 const cost=q=>q.off+(previous?Math.max(0,delta(q)-Math.max(8,3*elapsed))*.25:0)+(heading&&branches.length>1?(1-align(q))*18:0)+(previous&&heading&&q.k<previous.k-.004?4:0);
 let chosen=pool.reduce((a,b)=>cost(a)<=cost(b)?a:b);
 if(!previous&&dist(d.pts[0],d.pts.at(-1))<.025&&best.off<35){const initial=near.filter(q=>q.k<.06);if(initial.length)chosen=initial.reduce((a,b)=>a.off<=b.off?a:b)}
 if(manual!==null){chosen=near.reduce((a,b)=>Math.abs(a.k-manual)<=Math.abs(b.k-manual)?a:b);manual=null}
 const ambiguous=branches.length>1;
 choices=branches.map(q=>({...q,alignment:align(q),delta:delta(q),cost:cost(q),reachable:delta(q)<=limit}));
 debug={accuracy:c.accuracy,elapsed,heading:heading?(Math.atan2(heading.x,heading.y)*180/Math.PI+360)%360:null,limit,selected:chosen.k,restored:!!previous?.restored,local:!!local.length,choices};
 return {...chosen,nearestOff:best.off,ambiguous,time,credible:!!local.length||!previous&&!ambiguous};

}
function clear(msg,off=null){choices=[];resolving=false;renderResolve();$('navDebugText').textContent=msg;offText(off,Number.isFinite(off));projection=null;bar.style.width='0%';$('navPct').textContent='—';for(const id of ['navDone','navLeft','navUp','navDown','navUpLeft','navDownLeft'])$(id).textContent='—';note.textContent=msg;window.wpNavPosition?.(null,null);drawProfile()}
function update(){
 if(route!==current){route=current;routeKey=keyFor(current);last=current?restore():null;projection=null;choices=[];resolving=false;manual=null;anchor=null;motion=null}
 if(!current||!lastFix||stale){clear(!current?'Seleciona um percurso.':stale&&lastFix?'Sem posição GPS recente.':'Ativa o GPS para calcular a progressão.');return}
 if(lastFix.accuracy>50){clear('Precisão GPS insuficiente (> 50 m).');return}
 const p=calculate(current,lastFix,last,motion,lastTime);
 if(!p){clear('Não foi possível projetar a posição.');return}
 if(p.nearestOff>Math.max(75,2*lastFix.accuracy)){clear('Longe do percurso · '+fmt(p.nearestOff,0)+' m. Progressão suspensa.',p.nearestOff);return}
 projection=p;last=p;if(p.credible)save(p);offText(p.nearestOff,p.nearestOff>Math.max(15,lastFix.accuracy));const k=Math.max(0,Math.min(current.k,p.k)),pct=100*k/current.k;
 $('navPct').textContent=fmt(pct,1)+'%';bar.style.width=pct+'%';
 $('navDone').textContent=distanceText(k);$('navLeft').textContent=distanceText(current.k-k);
 $('navUp').textContent=current.complete?elevationText(p.up,'+'):'—';$('navDown').textContent=current.complete?elevationText(p.down,'−'):'—';
 $('navUpLeft').textContent=current.complete?elevationText(Math.max(0,current.up-p.up),'+'):'—';$('navDownLeft').textContent=current.complete?elevationText(Math.max(0,current.down-p.down),'−'):'—';
 note.textContent=p.off>Math.max(15,lastFix.accuracy)?'Fora do traçado':p.ambiguous?'Posição ambígua':'';renderResolve();renderDebug();
 window.wpNavPosition?.(p,lastFix);drawProfile();
}
window.navFix=function(c,isStale=false,time=Date.now()){lastFix=c;stale=isStale||!c;if(!c){last=null;anchor=null;motion=null;route=null;lastTime=0}else if(!isStale&&time>lastTime){motion=c.accuracy<=50?movement(c,time):null;lastTime=time}update()};
window.navRouteChanged=update;
window.navProfile=function(ctx,x,y,h){if(!projection||route!==current)return;if(resolving){ctx.save();choices.forEach((q,i)=>{const xx=x(q.k);ctx.strokeStyle='#855b16';ctx.setLineDash([3,3]);ctx.beginPath();ctx.moveTo(xx,12);ctx.lineTo(xx,h-26);ctx.stroke();ctx.fillStyle='#855b16';ctx.fillText(String(i+1),xx+3,23)});ctx.restore();}const xx=x(projection.k);ctx.save();ctx.strokeStyle='#1769ee';ctx.lineWidth=2;ctx.setLineDash([4,3]);ctx.beginPath();ctx.moveTo(xx,12);ctx.lineTo(xx,h-26);ctx.stroke();ctx.setLineDash([]);if(projection.z!==null){ctx.fillStyle='#1769ee';ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.beginPath();ctx.arc(xx,y(projection.z),6,0,Math.PI*2);ctx.fill();ctx.stroke()}ctx.restore()};
function renderResolve(){
 const ambiguous=choices.length>1;
 $('navReset').textContent=ambiguous?'Resolve':'Recalculate ↻';
 $('navReset').setAttribute('aria-label',ambiguous?'Resolver posição ambígua':'Recalcular posição');
 $('navResolve').hidden=!ambiguous||!resolving;
 if(!ambiguous){resolving=false;return}
 if(!resolving)return;
 const list=$('navCandidates'),old=list.querySelector('input:checked')?.dataset.k;
 const selectedK=old!==undefined?Number(old):projection?.k;
 let nearest=choices.reduce((a,b)=>Math.abs(a.k-selectedK)<=Math.abs(b.k-selectedK)?a:b);
 list.replaceChildren(...choices.map((q,i)=>{const label=el('label'),input=el('input');input.type='radio';input.name='navCandidate';input.dataset.k=q.k;input.checked=q===nearest;label.append(input,el('span',(i+1)+' · km '+fmt(q.k)+' — '+fmt(100*q.k/current.k,1)+'% · '+distanceText(current.k-q.k)+' restantes'));return label}));
}
function renderDebug(){const d=debug;$('navDebugText').textContent=['GPS accuracy: '+fmt(d.accuracy,0)+' m','GPS interval: '+fmt(d.elapsed,1)+' s','Heading: '+(d.heading===null?'—':fmt(d.heading,0)+'°'),'Continuity limit: '+(Number.isFinite(d.limit)?fmt(d.limit,0)+' m':'—'),'Selected: km '+fmt(d.selected),'Restored memory: '+(d.restored?'YES':'NO'),'Reachable branch: '+(d.local?'YES':'NO'),...d.choices.map((q,i)=>(i+1)+': km '+fmt(q.k)+' | off '+fmt(q.off,1)+' m | Δ '+fmt(q.delta,0)+' m | alignment '+fmt(q.alignment,2)+' | cost '+fmt(q.cost,1)+' | '+(q.reachable?'local':'distant'))].join('\n')}
$('navReset').onclick=()=>{if(choices.length>1){resolving=!resolving;renderResolve();drawProfile();return}last=null;anchor=null;motion=null;try{localStorage.removeItem(routeKey)}catch(e){}update()};
$('navConfirm').onclick=()=>{const input=$('navCandidates').querySelector('input:checked');if(!input||!lastFix||stale)return;manual=Number(input.dataset.k);resolving=false;update();if(projection)save(projection)};

})();
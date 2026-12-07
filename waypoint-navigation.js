'use strict';
(function(){
const select=$('wpNavSelect'),body=$('wpNavValues'),note=$('wpNavNote'),layer=L.layerGroup().addTo(map);
let route=null,target='',position=null,coords=null,interval=null,passages=[],pass='auto',passKey='';const passBox=$('wpNavPass'),passSelect=$('wpNavPassSelect');
function candidates(d,w){
 const cos=Math.cos(w.lat*rad),all=[];
 for(const seg of d.segments)for(let i=1;i<seg.length;i++){
  const a=seg[i-1],b=seg[i],x=(a.lon-w.lon)*cos,y=a.lat-w.lat,dx=(b.lon-a.lon)*cos,dy=b.lat-a.lat,den=dx*dx+dy*dy;
  if(!den)continue;
  const t=Math.max(0,Math.min(1,-(x*dx+y*dy)/den));
  all.push({k:a.k+t*(b.k-a.k),off:Math.hypot(x+t*dx,y+t*dy)*111195});
 }
 if(!all.length)return [];
 const min=Math.min(...all.map(x=>x.off)),near=all.filter(x=>x.off<=min+5).sort((a,b)=>a.k-b.k),groups=[];
 for(const c of near){const g=groups.at(-1);if(g&&c.k-g.at(-1).k<=.03)g.push(c);else groups.push([c])}
 return groups.map(g=>g.reduce((a,b)=>a.off<=b.off?a:b));
}
function syncRoute(){
 if(route===current)return;
 route=current;target='';pass='auto';passKey='';position=null;interval=null;layer.clearLayers();
 passages=current?current.wps.map(w=>candidates(current,w)):[];
 select.replaceChildren(el('option','Selecionar destino…'));
 select.firstElementChild.value='';
 if(current){for(const [v,label] of [['A','A · Início'],...current.wps.map((w,i)=>[String(i),(i+1)+' · '+w.name]),['B','B · Fim']]){const n=el('option',label);n.value=v;select.append(n)}}
 select.value='';body.hidden=true;select.disabled=!current;
}
const fmtD=k=>k<1?fmt(Math.max(0,k)*1000,0)+' m':fmt(k)+' km';
const fmtE=(v,sign)=>Math.round(v)===0?'0 m':sign+fmt(v,0)+' m';
function measure(d,from,to){
 const lo=Math.min(from,to),hi=Math.max(from,to),pieces=[];let up=0,down=0,valid=true;
 for(const seg of d.segments){let part=[];
  for(let i=1;i<seg.length;i++){const a=seg[i-1],b=seg[i],l=Math.max(lo,a.k),h=Math.min(hi,b.k);if(h<=l)continue;
   const u=interpolate(a,b,l),v=interpolate(a,b,h);if(!part.length)part.push(u);part.push(v);
   if(u.z===null||v.z===null)valid=false;else{up+=Math.max(0,v.z-u.z);down+=Math.max(0,u.z-v.z)}
  }if(part.length>1)pieces.push(part);
 }
 return {distance:hi-lo,up:to>=from?up:down,down:to>=from?down:up,valid,pieces};
}
function repaint(){
 syncRoute();layer.clearLayers();interval=null;body.hidden=!target;passBox.hidden=true;
 if(!target||!current){return}
 const endpoint=target==='A'||target==='B',w=endpoint?(target==='A'?current.pts[0]:current.pts.at(-1)):current.wps[Number(target)];
 if(!w)return;
 const cs=endpoint?[{k:target==='A'?0:current.k,off:0}]:passages[Number(target)];
 if(!cs?.length){note.textContent='Sem projeção válida do destino.';return}
 const tolerance=position&&coords?Math.min(.015,Math.max(.003,coords.accuracy/1000)):.003;
 // Keep the passage at the current position if within tolerance, otherwise prefer the next forward passage.
 const next=position?cs.find(c=>c.k>=position.k-tolerance):cs[0];
 const key=target+':'+cs.map(c=>c.k).join(',');
 if(key!==passKey){passKey=key;passSelect.replaceChildren(el('option','Auto'));passSelect.firstElementChild.value='auto';cs.forEach((c,i)=>{const n=el('option',(i+1)+' · '+fmt(c.k)+' km');n.value=String(i);passSelect.append(n)});passSelect.value=pass}
 passBox.hidden=cs.length<2;
 const dest=pass!=='auto'&&cs[Number(pass)]?cs[Number(pass)]:next||cs.at(-1);
 $('wpNavKm').textContent='km '+fmt(dest.k);
 for(const id of ['wpNavDistance','wpNavUp','wpNavDown','wpNavStraight'])$(id).textContent='—';
 const extra=dest.off>5?' · WP a '+fmt(dest.off,0)+' m do trilho (não incluídos)':'';
 const ambiguity='';
 if(!position||!coords){note.textContent='Ativa o GPS para calcular'+extra+ambiguity+'.';return}
 const m=measure(current,position.k,dest.k),straight=dist({lat:coords.latitude,lon:coords.longitude},w)*1000;
 $('wpNavStraight').textContent=fmtD(straight/1000);$('wpNavDistance').textContent=fmtD(m.distance);$('wpNavUp').textContent=m.valid?fmtE(m.up,'+'):'—';$('wpNavDown').textContent=m.valid?fmtE(m.down,'−'):'—';
 const arrived=straight<=Math.max(5,Math.min(15,coords.accuracy))&&m.distance<=tolerance;
 note.textContent=(arrived?'Chegada ao destino (aproximada)':dest.k<position.k-tolerance?'↓ Destino atrás':'↑ Destino à frente')+extra+ambiguity+(position.ambiguous?' · posição GPS ambígua':'')+(!m.valid?' · altitude incompleta':'')+(m.pieces.length>1?' · segmentos separados, ligações excluídas':'')+'.';
 interval={lo:Math.min(position.k,dest.k),hi:Math.max(position.k,dest.k),dest};
 if(!$('navEnable').checked)return;
 for(const part of m.pieces){L.polyline(part.map(xy),{color:'#fff',weight:8,interactive:false}).addTo(layer);L.polyline(part.map(xy),{color:'#1769ee',weight:4,dashArray:'8 5',interactive:false}).addTo(layer)}
 L.circleMarker(xy(w),{radius:10,color:'#1769ee',weight:3,fill:false,interactive:false}).addTo(layer);
}
window.wpNavPosition=(p,c)=>{syncRoute();position=p;coords=c;repaint()};
window.wpNavRoute=()=>{syncRoute();repaint()};
window.wpNavSelect=(v)=>{syncRoute();if(target!==String(v)){pass='auto';passKey=''}target=String(v);select.value=target;if(select.value!==target){target='';select.value=''}if(target){$('navEnable').checked=true;$('navEnable').dispatchEvent(new Event('change'))}repaint();drawProfile()};
select.onchange=()=>{const v=select.value;if(v!==''&&v!=='A'&&v!=='B'){selectWP(Number(v),false)}else{selected=-1;$('detail').textContent='';if(current)list();window.wpNavSelect(v)}};
$('navEnable').addEventListener('change',()=>{repaint();drawProfile()});
window.wpNavProfile=(ctx,x,y,h)=>{if(!interval||!$('navEnable').checked)return;ctx.save();ctx.fillStyle='#1769ee18';ctx.fillRect(x(interval.lo),12,x(interval.hi)-x(interval.lo),h-38);ctx.strokeStyle='#1769ee';ctx.setLineDash([6,3]);ctx.lineWidth=2;const xx=x(interval.dest.k);ctx.beginPath();ctx.moveTo(xx,12);ctx.lineTo(xx,h-26);ctx.stroke();ctx.restore()};
passSelect.onchange=()=>{pass=passSelect.value;repaint();drawProfile()};
window.wpPassages=(d,i)=>{syncRoute();return route===d?passages[i]:null};
syncRoute();
})();
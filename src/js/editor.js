

const $ = (s) => document.querySelector(s);
const canvas = $('#mapCanvas');
const ctx = canvas.getContext('2d');
const wrap = $('#canvasWrap');

const CATALOG = {
  road:['Дорога',200,200,'#777b72'], concrete_pad:['Бетонная площадка',240,240,'#92958e'],
  trench:['Траншея',220,48,'#806d50'], bridge:['Мост',240,130,'#8a806e'], tracks:['Гусеничный след',400,70,'#555b52'],
  mud:['Грязь',130,130,'#756247'], water:['Вода',220,140,'#4e91b5'], building:['Здание',160,160,'#a69b86'],
  bunker:['Бункер',110,110,'#85877f'], container:['Контейнер',130,64,'#647b8d'], wall:['Стена',60,60,'#99958a'],
  low_wall:['Низкая стена',110,32,'#a7a08e'], dragon_teeth:['Противотанковые ежи',36,36,'#686d68'],
  ruins:['Руины',90,50,'#8b8173'], sandbags:['Мешки с песком',80,34,'#a69b75'],
  barricade:['Баррикада',96,28,'#9b795a'], crate:['Ящик',44,44,'#a77b4c'], barrel:['Бочка',32,32,'#71808a'],
  tree:['Дерево',58,58,'#567b50'], bush:['Куст',76,76,'#668b56']
};
const state = {
  map:{name:'Новая карта',w:1200,h:900,ground:'#59634d',props:[],spawns:[],sections:[]},
  tool:'select',selected:null,placingType:'wall',spawnTeam:'player',
  zoom:1,offset:{x:0,y:0},grid:true,showProps:true,showSpawns:true,showSections:true,showLabels:false,
  drag:null,history:[],future:[],clickProps: true,
clickSpawns: true,
clickSections: true
};
const uid = () => Math.random().toString(36).slice(2,10);
const clone = v => JSON.parse(JSON.stringify(v));
const num = (v, d=0) => Number.isFinite(Number(v)) ? Number(v) : d;
const esc = s => String(s ?? '').replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');

function snapshot(){ state.history.push(clone(state.map)); if(state.history.length>80) state.history.shift(); state.future=[]; updateHistoryButtons(); }
function updateHistoryButtons(){ $('#undoBtn').disabled=!state.history.length; $('#redoBtn').disabled=!state.future.length; }
function undo(){ if(!state.history.length)return; state.future.push(clone(state.map)); state.map=state.history.pop(); state.selected=null; syncSettings(); render(); updateHistoryButtons(); }
function redo(){ if(!state.future.length)return; state.history.push(clone(state.map)); state.map=state.future.pop(); state.selected=null; syncSettings(); render(); updateHistoryButtons(); }
function setTool(t){state.tool=t;document.querySelectorAll('.tool').forEach(b=>b.classList.toggle('active',b.dataset.tool===t));canvas.style.cursor=t==='pan'?'grab':t==='select'?'default':'crosshair';}
function worldFromEvent(e){const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left-state.offset.x)/state.zoom,y:(e.clientY-r.top-state.offset.y)/state.zoom};}
function screenFromWorld(p){return {x:p.x*state.zoom+state.offset.x,y:p.y*state.zoom+state.offset.y};}
function fit(){const w=wrap.clientWidth,h=wrap.clientHeight;state.zoom=Math.min((w-80)/state.map.w,(h-80)/state.map.h,1.2);state.offset.x=(w-state.map.w*state.zoom)/2;state.offset.y=(h-state.map.h*state.zoom)/2;render();}
function resize(){const dpr=window.devicePixelRatio||1;canvas.width=Math.max(1,wrap.clientWidth*dpr);canvas.height=Math.max(1,wrap.clientHeight*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);render();}
function drawProp(p, selected=false){
  ctx.save();ctx.translate(p.x,p.y);ctx.rotate(num(p.angle)*Math.PI/180);
  const type=p.type||'wall', meta=CATALOG[type]||['Объект',num(p.w,60),num(p.h,60),'#a0a0a0'];
  const w=num(p.w,meta[1]),h=num(p.h,meta[2]),color=p.color||meta[3];
  ctx.fillStyle=color;ctx.strokeStyle=selected?'#2459d6':'rgba(34,42,52,.65)';ctx.lineWidth=(selected?2.5:1.1)/state.zoom;
  if(p.parts?.length){ctx.strokeStyle=selected?'#2459d6':'#343c46';for(const part of p.parts){ctx.save();ctx.translate(num(part.x),num(part.y));ctx.rotate(num(part.angle)*Math.PI/180);ctx.fillStyle=part.color||'#9b9b91';const pw=num(part.w,40),ph=num(part.h,40);if((part.shape||'rect')==='circle'){ctx.beginPath();ctx.arc(0,0,num(part.r,pw/2),0,Math.PI*2);ctx.fill();ctx.stroke();}else{ctx.fillRect(-pw/2,-ph/2,pw,ph);ctx.strokeRect(-pw/2,-ph/2,pw,ph);}ctx.restore();}ctx.beginPath();ctx.arc(0,0,5,0,Math.PI*2);ctx.fillStyle='#414b59';ctx.fill();ctx.restore();return;}
  if(['mud','barrel','tree','bush','dragon_teeth'].includes(type)){ctx.beginPath();ctx.arc(0,0,num(p.r,w/2),0,Math.PI*2);ctx.fill();ctx.stroke();}
  else{ctx.fillRect(-w/2,-h/2,w,h);ctx.strokeRect(-w/2,-h/2,w,h);}
  if(type==='water'){ctx.strokeStyle='#d9f3ff';ctx.lineWidth=1/state.zoom;for(let y=-h/2+12;y<h/2;y+=18){ctx.beginPath();ctx.moveTo(-w/2+8,y);ctx.quadraticCurveTo(0,y-5,w/2-8,y);ctx.stroke();}}
  if(state.showLabels){ctx.fillStyle='#17212f';ctx.font=`${10/state.zoom}px sans-serif`;ctx.textAlign='center';ctx.fillText(type,0,h/2+13/state.zoom);}
  ctx.restore();
}
function render(){
  const W=wrap.clientWidth,H=wrap.clientHeight;ctx.clearRect(0,0,W,H);
  ctx.save();ctx.translate(state.offset.x,state.offset.y);ctx.scale(state.zoom,state.zoom);
  const m=state.map;ctx.fillStyle=m.ground||'#59634d';ctx.fillRect(0,0,m.w,m.h);
  if(state.grid){ctx.save();ctx.strokeStyle='rgba(255,255,255,.13)';ctx.lineWidth=1/state.zoom;ctx.beginPath();for(let x=0;x<=m.w;x+=50){ctx.moveTo(x,0);ctx.lineTo(x,m.h);}for(let y=0;y<=m.h;y+=50){ctx.moveTo(0,y);ctx.lineTo(m.w,y);}ctx.stroke();ctx.restore();}
  if(state.showSections&&m.sections?.length){for(const s of m.sections){ctx.fillStyle='rgba(255,255,255,.035)';ctx.fillRect(s.x,s.y,s.w,s.h);ctx.strokeStyle='#e7e9ef';ctx.setLineDash([8/state.zoom,5/state.zoom]);ctx.lineWidth=2/state.zoom;ctx.strokeRect(s.x,s.y,s.w,s.h);ctx.setLineDash([]);if(state.showLabels){ctx.fillStyle='#fff';ctx.font=`${13/state.zoom}px sans-serif`;ctx.fillText(s.name||'Секция',s.x+8,s.y+18);}}}
  ctx.strokeStyle='#26313e';ctx.lineWidth=3/state.zoom;ctx.strokeRect(0,0,m.w,m.h);
  if(state.showProps)for(const p of m.props)drawProp(p,state.selected?.kind==='prop'&&state.selected.id===p._id);
  if(state.showSpawns)for(const s of m.spawns){ctx.save();ctx.translate(s.x,s.y);ctx.fillStyle=s.team==='player'?'#3276ef':s.team==='ally'?'#36a66a':'#d9534f';ctx.strokeStyle='#fff';ctx.lineWidth=2/state.zoom;ctx.beginPath();ctx.arc(0,0,12,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.beginPath();ctx.moveTo(-7,0);ctx.lineTo(7,0);ctx.moveTo(0,-7);ctx.lineTo(0,7);ctx.stroke();if(state.showLabels){ctx.fillStyle='#fff';ctx.font=`${11/state.zoom}px sans-serif`;ctx.textAlign='center';ctx.fillText(s.team,0,-18);}ctx.restore();}
  if(state.selected?.kind==='section'){const s=m.sections.find(x=>x._id===state.selected.id);if(s){ctx.strokeStyle='#2459d6';ctx.lineWidth=3/state.zoom;ctx.strokeRect(s.x,s.y,s.w,s.h);}}
  ctx.restore();
  $('#mapTitle').textContent=m.name||'Без названия';$('#mapDimensions').textContent=`${m.w} × ${m.h}`;$('#zoomLabel').textContent=`${Math.round(state.zoom*100)}%`;
  $('#emptyHint').style.display=m.props.length||m.spawns.length?'none':'block';
  updateInspector();
}
function allSelectable() {
  return [
    ...(state.clickProps
      ? state.map.props.map(p => ({
          kind: 'prop',
          id: p._id,
          x: p.x,
          y: p.y,
          w: num(p.w, 60),
          h: num(p.h, 60)
        }))
      : []),

    ...(state.clickSpawns
      ? state.map.spawns.map(s => ({
          kind: 'spawn',
          id: s._id,
          x: s.x,
          y: s.y,
          w: 24,
          h: 24
        }))
      : []),

    ...(state.clickSections
      ? state.map.sections.map(s => ({
          kind: 'section',
          id: s._id,
          x: s.x,
          y: s.y,
          w: s.w,
          h: s.h
        }))
      : [])
  ];
}
function hitTest(p) {
  const list = allSelectable().reverse();

  for (const o of list) {
    let inside;

    if (o.kind === 'section') {
      // Секция: координаты от левого верхнего угла
      inside =
        p.x >= o.x &&
        p.x <= o.x + o.w &&
        p.y >= o.y &&
        p.y <= o.y + o.h;
    } else {
      // Объекты и спавны: координаты от центра
      inside =
        p.x >= o.x - o.w / 2 &&
        p.x <= o.x + o.w / 2 &&
        p.y >= o.y - o.h / 2 &&
        p.y <= o.y + o.h / 2;
    }

    if (inside) return o;
  }

  return null;
}
function findSelected(){if(!state.selected)return null;return state.map[state.selected.kind==='prop'?'props':state.selected.kind==='spawn'?'spawns':'sections'].find(x=>x._id===state.selected.id)||null;}
function addProp(x,y,type=state.placingType){const meta=CATALOG[type]||CATALOG.wall;const p={_id:uid(),type,x,y,w:meta[1],h:meta[2],angle:0,color:meta[3]};if(['mud','barrel','tree','bush','dragon_teeth'].includes(type))p.r=meta[1]/2;state.map.props.push(p);state.selected={kind:'prop',id:p._id};}
function addSpawn(x,y,team=state.spawnTeam){const s={_id:uid(),team,x,y};state.map.spawns.push(s);state.selected={kind:'spawn',id:s._id};}
function addSection(x,y){const s={_id:uid(),name:`Секция ${state.map.sections.length+1}`,x:Math.round(x/10)*10,y:Math.round(y/10)*10,w:400,h:300};state.map.sections.push(s);state.selected={kind:'section',id:s._id};}
function onPointerDown(e){if(e.button!==0)return;const p=worldFromEvent(e);
 if(state.tool==='pan'||e.button===1){state.drag={mode:'pan',sx:e.clientX,sy:e.clientY,ox:state.offset.x,oy:state.offset.y};canvas.setPointerCapture(e.pointerId);return;}
 if(state.tool==='prop'){snapshot();addProp(p.x,p.y);render();return;}
 if(state.tool==='spawn'){snapshot();addSpawn(p.x,p.y);render();return;}
 if(state.tool==='section'){snapshot();addSection(p.x,p.y);render();return;}
 const hit=hitTest(p);if(hit){state.selected={kind:hit.kind,id:hit.id};snapshot();state.drag={mode:'move',last:p};}else{state.selected=null;state.drag={mode:'pan',sx:e.clientX,sy:e.clientY,ox:state.offset.x,oy:state.offset.y};}
 canvas.setPointerCapture(e.pointerId);render();
}
function onPointerMove(e){const p=worldFromEvent(e);$('#cursorCoords').textContent=`x: ${Math.round(p.x)}, y: ${Math.round(p.y)}`;if(!state.drag)return;
 if(state.drag.mode==='pan'){state.offset.x=state.drag.ox+(e.clientX-state.drag.sx);state.offset.y=state.drag.oy+(e.clientY-state.drag.sy);render();}
 else if(state.drag.mode==='move'){const obj=findSelected();if(!obj)return;const dx=p.x-state.drag.last.x,dy=p.y-state.drag.last.y;obj.x+=dx;obj.y+=dy;state.drag.last=p;render();}
}
function onPointerUp(){if(state.drag?.mode==='move')$('#statusText').textContent='Положение изменено';state.drag=null;}
function updateInspector(){
 const host=$('#inspector'),obj=findSelected();$('#deleteBtn').disabled=!obj;
 if(!obj){host.className='inspector-empty';host.textContent='Ничего не выбрано. Выбери объект, спавн или секцию на поле.';return;}
 const kind=state.selected.kind;host.className='';
 const field=(label,key,value,type='number',wide=false)=>`<label class="field ${wide?'wide':''}">${label}<input data-key="${key}" type="${type}" value="${esc(value)}" ${type==='number'?'step="1"':''}></label>`;
 let html='<div class="inspector-grid">';
 if(kind==='prop'){
   html+=`<label class="field wide">Тип<select data-key="type">${Object.entries(CATALOG).map(([k,v])=>`<option value="${k}" ${obj.type===k?'selected':''}>${v[0]}</option>`).join('')}</select></label>`;
   html+=field('X','x',Math.round(obj.x))+field('Y','y',Math.round(obj.y))+field('Ширина','w',obj.w)+field('Высота','h',obj.h)+field('Угол °','angle',obj.angle??0);
   html+=`<label class="field wide">Цвет<div class="color-field"><input data-key="color" type="color" value="${esc(obj.color||'#999999')}"></div></label>`;
   if(obj.parts?.length)html+=`<p class="mini-note wide">Составной объект: ${obj.parts.length} частей. Их локальные координаты и параметры сохраняются при экспорте.</p>`;
 }else if(kind==='spawn'){
   html+=`<label class="field wide">Команда<select data-key="team"><option value="player" ${obj.team==='player'?'selected':''}>Игрок</option><option value="ally" ${obj.team==='ally'?'selected':''}>Союзник</option><option value="bot" ${obj.team==='bot'?'selected':''}>Бот</option></select></label>`;
   html+=field('X','x',Math.round(obj.x))+field('Y','y',Math.round(obj.y));
 }else{
   html+=field('Название','name',obj.name,'text',true)+field('X','x',Math.round(obj.x))+field('Y','y',Math.round(obj.y))+field('Ширина','w',obj.w)+field('Высота','h',obj.h);
 }
 html+='</div>';host.innerHTML=html;
 host.querySelectorAll('[data-key]').forEach(input=>input.addEventListener('change',()=>{snapshot();let key=input.dataset.key,val=input.type==='number'?num(input.value):input.value;if(key==='type'){const m=CATALOG[val];obj.type=val;obj.w=m[1];obj.h=m[2];obj.color=m[3];}else obj[key]=val;render();}));
}
function syncSettings(){const m=state.map;$('#mapName').value=m.name||'';$('#mapWidth').value=m.w;$('#mapHeight').value=m.h;$('#groundColor').value=m.ground||'#59634d';$('#groundHex').textContent=m.ground||'#59634d';}
function download(text,name,type='application/xml'){const blob=new Blob([text],{type});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();URL.revokeObjectURL(url);}
function exportXML(){
 const m=state.map;const doc=document.implementation.createDocument('','map',null),root=doc.documentElement;
 root.setAttribute('name',m.name||'Без названия');root.setAttribute('width',m.w);root.setAttribute('height',m.h);root.setAttribute('ground',m.ground||'#59634d');
 if(m.sections.length){const ss=doc.createElement('sections');for(const s of m.sections){const el=doc.createElement('section');for(const k of ['name','x','y','w','h'])if(s[k]!==undefined)el.setAttribute(k,s[k]);ss.appendChild(el);}root.appendChild(ss);}
 const sp=doc.createElement('spawns');for(const s of m.spawns){const el=doc.createElement('spawn');el.setAttribute('team',s.team);el.setAttribute('x',Math.round(s.x));el.setAttribute('y',Math.round(s.y));sp.appendChild(el);}root.appendChild(sp);
 const ps=doc.createElement('props');for(const p of m.props){const el=doc.createElement('prop');el.setAttribute('type',p.type);for(const k of ['x','y','w','h','angle','color'])if(p[k]!==undefined)el.setAttribute(k,typeof p[k]==='number'?Number(p[k].toFixed(2)):p[k]);if(p.parts?.length){el.setAttribute('type','compound');for(const part of p.parts){const pe=doc.createElement('part');for(const k of ['type','shape','x','y','w','h','r','angle','color'])if(part[k]!==undefined)pe.setAttribute(k,part[k]);el.appendChild(pe);}}ps.appendChild(el);}root.appendChild(ps);
 const xml='<?xml version="1.0" encoding="UTF-8"?>\n'+new XMLSerializer().serializeToString(doc).replaceAll('><','>\n<');download(xml,(m.name||'map').replace(/[^\p{L}\p{N}_-]+/gu,'_')+'.xml');$('#statusText').textContent='XML экспортирован';
}
function parseXML(text){
 const doc=new DOMParser().parseFromString(text,'application/xml');if(doc.querySelector('parsererror'))throw new Error('Не удалось разобрать XML. Проверь синтаксис файла.');
 const root=doc.querySelector('map');if(!root)throw new Error('В XML не найден элемент <map>.');
 const m={name:root.getAttribute('name')||'Без названия',w:num(root.getAttribute('width'),1200),h:num(root.getAttribute('height'),900),ground:root.getAttribute('ground')||'#59634d',props:[],spawns:[],sections:[]};
 root.querySelectorAll(':scope > sections > section, :scope > section').forEach(s=>m.sections.push({_id:uid(),name:s.getAttribute('name')||`Секция ${m.sections.length+1}`,x:num(s.getAttribute('x')),y:num(s.getAttribute('y')),w:num(s.getAttribute('w'),400),h:num(s.getAttribute('h'),300)}));
 root.querySelectorAll(':scope > spawns > spawn').forEach(s=>m.spawns.push({_id:uid(),team:s.getAttribute('team')||'bot',x:num(s.getAttribute('x')),y:num(s.getAttribute('y'))}));
 root.querySelectorAll(':scope > props > prop').forEach(el=>{
  const p={_id:uid(),type:el.getAttribute('type')||'wall',x:num(el.getAttribute('x')),y:num(el.getAttribute('y')),w:num(el.getAttribute('w'),60),h:num(el.getAttribute('h'),60),angle:num(el.getAttribute('angle')),color:el.getAttribute('color')||undefined};
  const parts=[...el.children].filter(c=>c.tagName==='part');if(parts.length){p.type='compound';p.parts=parts.map(part=>{const o={};for(const k of ['type','shape','x','y','w','h','r','angle','color'])if(part.hasAttribute(k))o[k]=['x','y','w','h','r','angle'].includes(k)?num(part.getAttribute(k)):part.getAttribute(k);return o;});}
  if(!p.color)delete p.color;m.props.push(p);
 });
 if(!m.sections.length){m.w=num(root.getAttribute('width'),1200);m.h=num(root.getAttribute('height'),900);}
 else{const maxX=Math.max(...m.sections.map(s=>s.x+s.w)),maxY=Math.max(...m.sections.map(s=>s.y+s.h));m.w=Math.max(m.w,maxX);m.h=Math.max(m.h,maxY);}
 return m;
}
function importFile(file){const reader=new FileReader();reader.onload=()=>{try{snapshot();state.map=parseXML(reader.result);state.selected=null;syncSettings();fit();$('#statusText').textContent=`Загружена карта: ${file.name}`;}catch(e){alert(e.message);}};reader.readAsText(file);}
function newMap(){if(!confirm('Создать новую карту? Несохранённые изменения будут потеряны.'))return;snapshot();state.map={name:'Новая карта',w:1200,h:900,ground:'#59634d',props:[],spawns:[],sections:[]};state.selected=null;syncSettings();fit();}
function applyMapSettings(){snapshot();state.map.name=$('#mapName').value;state.map.w=Math.max(100,num($('#mapWidth').value,1200));state.map.h=Math.max(100,num($('#mapHeight').value,900));state.map.ground=$('#groundColor').value;fit();}
function deleteSelected(){if(!state.selected)return;snapshot();const key=state.selected.kind==='prop'?'props':state.selected.kind==='spawn'?'spawns':'sections';state.map[key]=state.map[key].filter(x=>x._id!==state.selected.id);state.selected=null;render();}
function palette(){
 const host=$('#palette'),q=$('#paletteSearch').value.toLowerCase();host.innerHTML='';
 for(const [type,meta] of Object.entries(CATALOG)){if(!`${type} ${meta[0]}`.toLowerCase().includes(q))continue;const b=document.createElement('button');b.className='palette-item'+(state.placingType===type?' selected':'');b.innerHTML=`<span class="palette-swatch" style="background:${meta[3]}"></span>${meta[0]}`;b.draggable=true;b.addEventListener('click',()=>{state.placingType=type;setTool('prop');palette();});b.addEventListener('dragstart',e=>{e.dataTransfer.setData('text/plain',type);});host.appendChild(b);}
}
canvas.addEventListener('pointerdown',onPointerDown);canvas.addEventListener('pointermove',onPointerMove);canvas.addEventListener('pointerup',onPointerUp);canvas.addEventListener('pointercancel',onPointerUp);
canvas.addEventListener('dblclick',e=>{const hit=hitTest(worldFromEvent(e));if(hit){state.selected={kind:hit.kind,id:hit.id};render();}});
canvas.addEventListener('wheel',e=>{e.preventDefault();const before=worldFromEvent(e);state.zoom=Math.max(.12,Math.min(3,state.zoom*(e.deltaY<0?1.1:.9)));const r=canvas.getBoundingClientRect();state.offset.x=e.clientX-r.left-before.x*state.zoom;state.offset.y=e.clientY-r.top-before.y*state.zoom;render();},{passive:false});
canvas.addEventListener('dragover',e=>e.preventDefault());canvas.addEventListener('drop',e=>{e.preventDefault();const type=e.dataTransfer.getData('text/plain');if(!CATALOG[type])return;snapshot();addProp(...Object.values(worldFromEvent(e)),type);render();});
document.querySelectorAll('.tool').forEach(b=>b.addEventListener('click',()=>setTool(b.dataset.tool)));
document.querySelectorAll('.spawn-choice').forEach(b=>b.addEventListener('click',()=>{state.spawnTeam=b.dataset.team;setTool('spawn');}));
$('#paletteSearch').addEventListener('input',palette);
$('#newMapBtn').addEventListener('click',newMap);$('#importBtn').addEventListener('click',()=>$('#fileInput').click());$('#fileInput').addEventListener('change',e=>{if(e.target.files[0])importFile(e.target.files[0]);e.target.value='';});
$('#exportBtn').addEventListener('click',exportXML);$('#undoBtn').addEventListener('click',undo);$('#redoBtn').addEventListener('click',redo);$('#deleteBtn').addEventListener('click',deleteSelected);$('#applyMapBtn').addEventListener('click',applyMapSettings);
$('#zoomInBtn').addEventListener('click',()=>{state.zoom=Math.min(3,state.zoom*1.15);render();});$('#zoomOutBtn').addEventListener('click',()=>{state.zoom=Math.max(.12,state.zoom/1.15);render();});$('#fitBtn').addEventListener('click',fit);
$('#groundColor').addEventListener('input',e=>$('#groundHex').textContent=e.target.value);
$('#gridToggle').addEventListener('change',e=>{state.grid=e.target.checked;render();});
for(const [id,key] of [
  ['showProps','showProps'],
  ['showSpawns','showSpawns'],
  ['showSections','showSections'],
  ['showLabels','showLabels'],
  ['clickProps','clickProps'],
  ['clickSpawns','clickSpawns'],
  ['clickSections','clickSections']
]) {
  $('#'+id).addEventListener('change', e => {
    state[key] = e.target.checked;
    render();
  });
}
window.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){
    e.preventDefault();
    undo();
  } else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){
    e.preventDefault();
    redo();
  } else if(e.key==='Delete'||e.key==='Backspace'){
    if(!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName))
      deleteSelected();
  } else if(e.key==='Escape'){
    state.selected=null;
    render();
  }
});

window.addEventListener('resize',resize);
palette();
syncSettings();
resize();
requestAnimationFrame(fit);
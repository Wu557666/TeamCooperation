const T=THREE,$=id=>document.getElementById(id),V=(...p)=>new T.Vector3(...p);
const scene=new T.Scene(),perspective=new T.PerspectiveCamera(34,1,.005,180),orthogonal=new T.OrthographicCamera(-1,1,1,-1,.002,200),ren=new T.WebGLRenderer({antialias:true,alpha:true});
let cam=perspective;document.body.prepend(ren.domElement);ren.setPixelRatio(Math.min(devicePixelRatio,1.65));

onresize=()=>{perspective.aspect=innerWidth/innerHeight;perspective.updateProjectionMatrix();ren.setSize(innerWidth,innerHeight)};onresize();
scene.add(new T.HemisphereLight(0xeeffff,0x95b5cd,1.76));
function light(col,pos,pow){let m=new T.DirectionalLight(col,pow);m.position.copy(pos);scene.add(m)}
light(0xfff7de,V(4,7,3),2.22);light(0xd6f1ff,V(-4,3,-1),1.45);light(0xfaf5eb,V(2,1,-5),.68);
const rig=new T.Group(),objects={};scene.add(rig);
function unpack(s){return Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer}

// The top plate and generator shroud are a single CAD solid. Separate their
// triangles for picking only. Both stay at the original coordinates.
function registerPart(name,d,position,indices){
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.BufferAttribute(position,3));
 g.setIndex(new T.BufferAttribute(indices,1));
 g.computeVertexNormals();g.computeBoundingSphere();
 const mat=new T.MeshStandardMaterial({color:'#'+d.color,metalness:.24,roughness:name==='float'?.68:d.sub==='C'?.58:.39,side:T.DoubleSide});
 const obj=new T.Mesh(g,mat);
 obj.name=name;obj.userData=d;objects[name]=obj;rig.add(obj);
}
for(const [k,d] of Object.entries(cad)){
 const xyz=Float32Array.from(new Int16Array(unpack(d.v)),v=>v*.0001);
 let indices=new (xyz.length/3>65535?Uint32Array:Uint16Array)(unpack(d.i));
 delete d.v;delete d.i;
 if(k==='deck'){
  const plate=[],shell=[];
  for(let j=0;j<indices.length;j+=3){
   const tri=indices.subarray(j,j+3);
   (tri.some(i=>xyz[3*i+1]<1.04)?shell:plate).push(...tri);
  }
  registerPart('shroud',{...d,sub:'C',color:'5c9eaa',title:'Generator shroud'},xyz,new Uint16Array(shell));
  indices=new Uint16Array(plate);
 }
 registerPart(k,d,xyz,indices)
}


let U={soften:{value:0},opacity:{value:.91},t:{value:0},h:{value:.11}};
let sky=new T.Mesh(new T.SphereGeometry(95,48,24),new T.ShaderMaterial({side:T.BackSide,vertexShader:'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:`varying vec3 d;void main(){vec3 v=normalize(d);float a=max(v.y,0.);vec3 c=mix(vec3(.84,.93,.97),vec3(.18,.48,.69),1.-exp(-a*5.));float s=max(0.,dot(v,normalize(vec3(.07,.12,-1.))));gl_FragColor=vec4(c+vec3(1.,.84,.57)*(.45*pow(s,70.)+pow(s,1700.)),1.);}`}));
scene.add(sky);
let wave=`uniform float t,h;float wave(vec2 p){return h*(.57*sin(3.3*p.x+1.7*p.y-2.4*t)+.29*sin(5.1*p.y-1.2*p.x-3.1*t)+.14*sin(8.*p.x+5.*p.y-4.*t));}`;
let sea=new T.Mesh(new T.PlaneGeometry(130,130,280,280),new T.ShaderMaterial({uniforms:U,side:T.DoubleSide,transparent:true,vertexShader:wave+`varying vec3 w;void main(){vec2 p=position.xy/65.;p*=.08+dot(p,p)*.92;p*=65.;w=vec3(p.x,wave(p),p.y);gl_Position=projectionMatrix*modelViewMatrix*vec4(w,1.);}`,fragmentShader:wave+`
uniform float opacity,soften;varying vec3 w;
float hash(vec2 p){return fract(sin(dot(p,vec2(41.31,289.1)))*43758.54);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float surface(vec2 p){return wave(p)+(.003+h*.055)*(noise(p*17.-t)+.4*noise(p*39.+t)+1.8*noise(p*6.+t*.6));}
void main(){vec2 p=w.xz;float y=surface(p);vec3 n=normalize(vec3(y-surface(p+vec2(.012,0)),.012,y-surface(p+vec2(0,.012))));
vec3 v=normalize(cameraPosition-w+vec3(0.,.153,0.)),r=reflect(-v,n);float f=pow(1.-max(0.,dot(n,v)),3.);
vec3 c=mix(vec3(.018,.16,.27),vec3(.02,.52,.58),clamp(.4+y*1.7+.25*n.x,0.,1.));
c*=.55+.45*smoothstep(.4,1.85,length(p));c=mix(c,vec3(.69,.87,.98),.72*f);
float g=max(dot(r,normalize(vec3(.07,.12,-1.))),0.);c+=vec3(1.,.89,.65)*(.32*pow(g,25.)+1.6*pow(g,220.));
c=mix(c,vec3(.045,.225,.301)+c*.34,soften*.68);c=mix(c,vec3(.78,.9,.96),smoothstep(6.,62.,length(p)));gl_FragColor=vec4(c,opacity);}`}));
sea.frustumCulled=false;scene.add(sea);



sea.position.y=-.153;
let mode='r',pick='all',stop=false,explode=false,ghost=false,wet=true,spread=0,time=0,theta=0,lowerTurn=0;
const axis=V(Math.sqrt(.75),0,.5),cross=V(-.5,0,Math.sqrt(.75)),up=V(0,1,0);
let yaw=-.37,pitch=.10,distance=5.45,focus=V(0,.77,0);
const photos={}; // INLINE_PHOTOS
const parts={
 A:{name:'垂直轴风机',tag:'A',color:'#009989',tint:'#9ae9d6',image:'turbine',
    desc:'风推动三片叶片绕竖轴旋转。主轴穿过顶板，带动发电机的上转子。调高风速，观察叶片转速的变化。',
    route:['叶片','主轴','上转子']},
 B:{name:'浮子与双连杆',tag:'B',color:'#e48116',tint:'#ffcf87',image:'buoy',
    desc:'调高波高，观察中心浮子相对平台的升降。双连杆推动摇臂往复摆动，经单向轴承和换向器带动下转子。',
    route:['浮子','连杆','换向器','下转子']},
 C:{name:'双转子发电机',tag:'C',color:'#1478bd',tint:'#aad9f4',image:'generator',
    desc:'风机和浮子分别带动上下转子。磁体相对定子绕组转动，产生感应电压。分解后可看到三层结构。',
    route:['上转子','定子绕组','下转子']},
 D:{name:'漂浮支撑平台',tag:'D',color:'#405e7b',tint:'#c6dae7',image:'frame',
    desc:'六边形框架支撑上方风机和中层传动机构。底部浮环留出中心孔，让浮子在孔内独立升降。',
    route:['中心孔约 846 mm','浮子约 500 mm']},
 gear:{name:'圆柱齿轮副',tag:'01',color:'#e48116',tint:'#ffd68d',image:'gears',
    desc:'两枚齿轮啮合时旋转方向相反。大齿轮有 76 齿，小齿轮有 38 齿，大齿轮每转一圈，小齿轮转两圈。',route:['76 齿','38 齿']},
 hxcase:{name:'螺旋锥齿轮转向箱',tag:'02',color:'#45698a',tint:'#bfd6ea',image:'bevel',
    desc:'箱内的锥齿轮让转动在相交的两根轴之间传递。转向箱的一端与大齿轮同轴，另一端改变传动方向。',route:['T2 系列','直角传动']},
 shaft:{name:'传动轴与轴承',tag:'03',color:'#41617c',tint:'#cbdde6',image:'shaft',
    desc:'传动轴连接小齿轮与电机。圆锥滚子轴承支承转轴，可同时承受径向载荷与单向轴向载荷。',route:['传动轴','圆锥滚子轴承']},
 motor:{name:'两相步进电机',tag:'04',color:'#008673',tint:'#9ce1d5',image:'motor',
    desc:'步进电机把电脉冲转换为转轴的角位移。这里展示的是 HX 总成中的驱动电机，平台的发电机可在风浪平台中查看。',route:['35 系列','两相混合式']}
};
const modes={r:['A','B','C','D'],h:['gear','hxcase','shaft','motor']};
function belongs(k){
 if(cad[k]?.mode==='h'){
  if(k.startsWith('gear'))return 'gear';
  return ['hxshaft','roller'].includes(k)?'shaft':k
 }
 return objects[k].userData.sub
}
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const mobile=()=>innerHeight>=innerWidth;
const family=k=>objects[k].userData.mode;
let activeMeshes=[],markers=[],hovered=null;
const tooltip=$('tooltip'),panel=$('info');
const modelTabs=$('modes').querySelectorAll('[data-m]'),team=$('team');
const isOpening=()=>document.body.classList.contains('opening');
$('start').onclick=()=>{
 if(!isOpening())return;
 document.body.classList.remove('opening');
 $('workbench').inert=false;
 $('welcome').inert=true;
 setTimeout(()=>{$('welcome').hidden=true},reduced.matches?0:520)
};
$('showTeam').onclick=()=>{
 clearHover();
 team.showModal();
 team.scrollTop=0
};
$('closeTeam').onclick=$('resume').onclick=()=>team.close();
team.onclick=e=>{
 if(e.target!==team)return;
 const r=team.getBoundingClientRect();
 if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)team.close()
};
function updateCard(){
 if(pick==='all'){
  panel.hidden=true;
  $('hint').textContent='点击模型部件，查看工作原理';
  return
 }
 const d=parts[pick],img=$('detail');
 $('hint').textContent='点击其他部件切换，点空白处还原';
 $('heading').textContent=d.name;
 $('tag').textContent=d.tag;
 $('tag').style.setProperty('--tint',d.tint);
 $('desc').textContent=d.desc;
 $('route').innerHTML=d.route.join(pick==='D'||pick==='C'||pick==='motor'||pick==='shaft'||pick==='hxcase'?' <span>·</span> ':' <span>→</span> ');
 $('schematic').hidden=pick!=='C';
 img.alt=d.name+(pick==='C'?'分层示意':'结构图');
 img.src=photos[d.image]||'images/'+d.image+'.webp';
 if(!panel.hidden&&!reduced.matches)panel.animate([{opacity:.65},{opacity:1}],{duration:160});
 panel.hidden=false;panel.scrollTop=0
}
function setButton(id,state,title){
 const b=$(id);
 b.setAttribute('aria-pressed',String(state));
 if(title)b.querySelector('span').textContent=title
}
function updateStyle(){
 const selected=pick!=='all';
 for(const b of modelTabs)b.setAttribute('aria-pressed',String(b.dataset.m===mode));
 for(const b of markers)b.setAttribute('aria-pressed',String(b.dataset.part===pick));
 setButton('split',explode,explode?'合拢':'分解');
 setButton('hide',ghost,selected?'整机':ghost?'实体':'透视');
 $('hide').title=selected?'关闭介绍，恢复整机':ghost?'恢复实体':'外壳透视';
 setButton('front',cam===orthogonal&&pitch===0);
 setButton('top',cam===orthogonal&&pitch>1.56);
 $('seaToggle').textContent=wet?'隐藏海面':'显示海面';
 $('credit').innerHTML=(mobile()?'拖动旋转　/　双指缩放':'拖动旋转　/　滚轮缩放')+(mode==='r'?'<br>运动示意　非仿真数据':'');
 document.querySelector('footer').hidden=mode==='h';
 document.body.classList.toggle('hx',mode==='h');
 document.body.classList.toggle('dry',!wet);
 sky.visible=sea.visible=wet;
 activeMeshes=[];
 for(const obj of rig.children){
  obj.visible=family(obj.name)===mode;
  if(!obj.visible)continue;
  const shell=['lid','rails','corners','deck','shell','shroud','hxcase','endplate'].includes(obj.name);
  const faded=selected?belongs(obj.name)!==pick:ghost&&shell;
  obj.userData.faded=faded;
  obj.layers.set(faded?1:2);
  activeMeshes.push(obj)
 }
}
function clearHover(){
 tooltip.hidden=true;hovered=null;ren.domElement.style.cursor='';
 for(const o of activeMeshes)o.material.emissive.setHex(0)
}
function select(id='all'){
 if(id!=='all'&&!modes[mode].includes(id))return;
 clearHover();
 if(pick===id&&!ghost)return;
 pick=id;ghost=false;updateStyle();updateCard()
}
function framer(){
 cam=perspective;
 if(mode==='h'){
  focus=V(0,0,0);distance=explode?1.23:.96;pitch=.32;yaw=-.99
 }else{
  focus=V(0,explode?1.045:.765,0);yaw=-.39;pitch=explode?.15:.105;distance=explode?7.35:5.40
 }
}
function change(m){
 clearHover();mode=m;pick='all';explode=ghost=false;spread=0;wet=m==='r';
 framer();makeMarkers();updateCard();updateStyle()
}
for(const b of modelTabs)b.onclick=()=>change(b.dataset.m);
$('close').onclick=()=>select();
addEventListener('keydown',e=>{
 if(isOpening()||team.open)return;
 if(e.key==='Escape'){select();document.activeElement?.blur()}
 if(/^[1-4]$/.test(e.key)&&!e.altKey&&!e.ctrlKey&&!e.metaKey)select(modes[mode][Number(e.key)-1])
});
$('pause').onclick=()=>{
 stop=!stop;
 $('pause').querySelector('use').setAttribute('href',stop?'#i-play':'#i-pause');
 $('pause').title=stop?'继续':'暂停';$('pause').setAttribute('aria-label',$('pause').title)
};
$('seaToggle').onclick=()=>{wet=!wet;if(wet)cam=perspective;updateStyle()};
$('split').onclick=()=>{explode=!explode;framer();updateStyle()};
$('hide').onclick=()=>{
 if(pick!=='all'){select();return}
 ghost=!ghost;updateStyle()
};
function project(az,el){
 framer();cam=orthogonal;wet=false;yaw=az;pitch=el;
 if(el>1&&mode==='r')distance=4.85;
 updateStyle()
}
$('front').onclick=()=>project(mode==='h'?0:-Math.PI/6,0);
$('top').onclick=()=>project(0,Math.PI*.5-.0001);
$('reset').onclick=()=>{
 $('wind').value=8;$('height').value=.22;time=theta=lowerTurn=last=0;
 if(stop)$('pause').click();change(mode)
};
// Keep all meshes of the active assembly pickable, including the translucent ones.
const c=ren.domElement,ray=new T.Raycaster(),pointers=new Map();
ray.layers.enableAll();
function hitAt(x,y,touch=false){
 function sample(dx,dy){
  ray.setFromCamera({x:(x+dx)/innerWidth*2-1,y:1-(y+dy)/innerHeight*2},cam);
  const hits=ray.intersectObjects(activeMeshes,false);
  // Match the compositor when an opaque part is visible through a faded one.
  const hit=hits.find(h=>!h.object.userData.faded)||hits[0];
  return hit?belongs(hit.object.name):null
 }
 let hit=sample(0,0);
 if(!hit&&touch)for(const [dx,dy] of [[-6,0],[6,0],[0,-6],[0,6]]){
  hit=sample(dx,dy);if(hit)break
 }
 return hit
}
function hover(id,x,y){
 if(!id||id===pick){if(hovered)clearHover();return}
 if(hovered!==id){
  clearHover();hovered=id;c.style.cursor='pointer';
  tooltip.textContent=parts[id].name;
  tooltip.hidden=false;
  for(const o of activeMeshes)if(belongs(o.name)===id)o.material.emissive.setHex(0x123137)
 }
 tooltip.style.left=Math.min(innerWidth-tooltip.offsetWidth-10,x+17)+'px';
 tooltip.style.top=Math.max(7,y-tooltip.offsetHeight-11)+'px'
}
function makeMarkers(){
 $('markers').replaceChildren();
 markers=modes[mode].map(id=>{
  const b=document.createElement('button');b.className='hotspot';b.dataset.part=id;
  b.setAttribute('aria-label','查看'+parts[id].name+'原理');b.style.setProperty('--dot',parts[id].color);
  b.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'&&!drag)hover(id,e.clientX,e.clientY)});
  b.addEventListener('pointerleave',clearHover);
  b.onfocus=()=>{if(b.matches(':focus-visible')){const r=b.getBoundingClientRect();hover(id,r.right,r.top)}};
  b.onblur=clearHover;
  b.onclick=e=>{if(!e.detail)select(id)};
  $('markers').append(b);return b
 })
}
// Project fixed CAD landmarks through the current camera and moving hierarchy.
const anchors={
 A:['windshaft',0,1.56,0],B:['tube',0,.07,0],C:['shroud',.095,.902,.395],D:['rails',-.845,.5,.494],
 gear:['gear76',-.034,-.06,-.092],hxcase:['hxcase',.002,-.042,-.18],shaft:['hxshaft',0,.067,-.022],motor:['motor',-.04,.061,.116]
};
const projected=V();
function updateMarkers(){
 const shown=[];
 for(const b of markers){
  const id=b.dataset.part,[k,x,y,z]=anchors[id];
  const p=projected.set(x,y,z).applyMatrix4(objects[k].matrixWorld).project(cam);
  const sx=(p.x+1)*.5*innerWidth,sy=(1-p.y)*.5*innerHeight;
  const overlaps=shown.some(pt=>Math.hypot(pt[0]-sx,pt[1]-sy)<32);
  const off=p.z>1||p.z< -1||sx<10||sx>innerWidth-10||sy<12||sy>innerHeight-13;
  b.style.visibility=off||overlaps?'hidden':'visible';
  if(!off&&!overlaps&&id!==pick)shown.push([sx,sy]);
  b.style.transform='translate3d('+sx.toFixed(1)+'px,'+sy.toFixed(1)+'px,0)'
 }
}
let drag=null,pinch=null,hoverTask=0;
function gap(){const [a,b]=pointers.values();return Math.hypot(a[0]-b[0],a[1]-b[1])}
function down(e){
 if(e.button!==0)return;
 clearHover();cancelAnimationFrame(hoverTask);
 c.setPointerCapture(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY]);
 if(pointers.size===1)drag={x:e.clientX,y:e.clientY,yaw,pitch,moved:false,id:e.target.dataset.part};
 else{drag=null;pinch=[gap(),distance]}
}
$('markers').onpointerdown=c.onpointerdown=down;
c.onpointermove=e=>{
 const x=e.clientX,y=e.clientY;
 if(!pointers.has(e.pointerId)){
  if(e.pointerType==='mouse'&&!pointers.size){
   cancelAnimationFrame(hoverTask);hoverTask=requestAnimationFrame(()=>hover(hitAt(x,y),x,y))
  }return
 }
 pointers.set(e.pointerId,[x,y]);
 if(pointers.size===2&&pinch){distance=T.MathUtils.clamp(pinch[1]*pinch[0]/Math.max(1,gap()),.12,13);return}
 if(!drag)return;
 const dx=x-drag.x,dy=y-drag.y;
 if(Math.hypot(dx,dy)>(e.pointerType==='touch'?9:5))drag.moved=true;
 if(!drag.moved)return;
 yaw=drag.yaw-dx*.008;pitch=T.MathUtils.clamp(drag.pitch+dy*.007,-1.48,1.57);
 setButton('front',false);setButton('top',false)
};
c.onpointerleave=()=>{cancelAnimationFrame(hoverTask);clearHover()};
c.onpointercancel=c.onlostpointercapture=e=>{if(pointers.delete(e.pointerId))drag=pinch=null};
c.onpointerup=e=>{
 if(!pointers.delete(e.pointerId))return;
 if(drag&&!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<10){
  let key=drag.id||hitAt(e.clientX,e.clientY,e.pointerType==='touch');
  select(key||'all')
 }
 drag=pinch=null
};
function zoom(e){e.preventDefault();clearHover();distance=T.MathUtils.clamp(distance*Math.exp(.001*e.deltaY),.12,13)}
c.onwheel=$('markers').onwheel=zoom;


// Solve the linkage in each arm plane. Upper rocker and rod keep their native lengths.
const mm=(x,y,z)=>V(x,y,z).multiplyScalar(.001);
const pivots=[
 [mm(89.6336,568.8153,51.75),mm(14.2116,457.4909,182.3848),mm(92.4235,89.3448,46.9178)],
 [mm(-89.6336,568.8153,-51.75),mm(-12.7636,460.8935,-184.8929),mm(-86.8438,89.3448,-56.5822)]
];
const angle=v=>Math.atan2(v.dot(cross),v.y),wrap=v=>Math.atan2(Math.sin(v),Math.cos(v));
function linkage(i,dy){
 let [p,a,b]=pivots[i],pa=a.clone().sub(p),pb=b.clone().sub(p),ba=a.clone().sub(b);
 let rp=pa.length(),rl=ba.length(),sign=Math.sign(wrap(angle(pa)-angle(pb)));
 pb.y+=dy;let len=pb.length(),swing=angle(pb)+sign*Math.acos(T.MathUtils.clamp((len*len+rp*rp-rl*rl)/(2*len*rp),-1,1))-angle(pa);
 let next=pa.clone().applyAxisAngle(axis,swing).add(p),bottom=b.clone().addScaledVector(up,dy);
 function place(o,center,to,rad){o.quaternion.setFromAxisAngle(axis,rad);o.position.copy(to).sub(center.clone().applyQuaternion(o.quaternion))}
 place(objects['lever'+i],p,p,swing);
 place(objects['rod'+i],b,bottom,angle(next.clone().sub(bottom))-angle(ba));
 objects['pin'+i].position.copy(next).sub(a);objects['peg'+i].position.y=dy
}

// Preserve one exploded layout across selections, so switching components
// never moves the assembly out from under the pointer.
function gapOffset(k,d){
 if(mode==='h')return V(0,0,({hxcase:-.10,gear76:-.01,gear38:-.01,hxshaft:.038,roller:.095,motor:.14})[k]);
 let dy=({A:.90,B:0,C:.30,D:0})[d.sub];
 if(k==='deck'||k==='shroud')dy=.73;
 if(k==='shell')dy=-.18;
 if(['discA','hubA','boltsA'].includes(k)||k.startsWith('pole1'))dy=.425;
 if(['discB','hubB','boltsB','coupler'].includes(k)||k.startsWith('pole0'))dy=.198;
 if(['endplate','coverbolts','bottomrace'].includes(k))dy=.108;
 return V(0,dy,0)
}
// Render the surrounding parts into one depth-tested layer. This keeps an
// assembly with many overlapping surfaces just as translucent as one housing.
ren.autoClear=false;
for(const light of scene.children)if(light.isLight)light.layers.enableAll();
const contextBuffer=new T.WebGLRenderTarget(1,1,{depthBuffer:true,minFilter:T.LinearFilter,magFilter:T.LinearFilter});
const overlay=new T.Scene(),flatCam=new T.OrthographicCamera(-1,1,1,-1,0,2);
const film=new T.ShaderMaterial({
 transparent:true,depthWrite:false,depthTest:false,
 uniforms:{surface:{value:contextBuffer.texture},pixel:{value:new T.Vector2()},strength:{value:.5}},
 vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
 fragmentShader:[
  'uniform sampler2D surface;uniform vec2 pixel;uniform float strength;varying vec2 v;',
  'void main(){',
  'vec2 u=pixel*1.25;vec4 a=texture2D(surface,v);vec4 s=4.*a;',
  's+=texture2D(surface,v+u)+texture2D(surface,v-u);',
  's+=texture2D(surface,v+vec2(u.x,-u.y))+texture2D(surface,v+vec2(-u.x,u.y));',
  's*=.125;if(s.a<.001)discard;',
  'vec3 c=s.rgb/max(s.a,.001);float lum=dot(c,vec3(.25,.62,.13));',
  'c=mix(c,vec3(.32,.58,.68)*lum+vec3(.10,.165,.21),.55);',
  'float edge=max(0.,a.a-s.a);c=mix(c,vec3(.83,.98,1.),edge);',
  'gl_FragColor=vec4(c,min(1.,strength*s.a+edge*.52));',
  '#include <colorspace_fragment>',
  '}'
 ].join('\n')
});
const quad=new T.Mesh(new T.PlaneGeometry(2,2),film);quad.frustumCulled=false;overlay.add(quad);
function renderView(){
 const context=pick!=='all'||ghost;
 if(context){
  const ratio=Math.min(1.25,ren.getPixelRatio());
  const w=Math.max(1,Math.round(innerWidth*ratio)),h=Math.max(1,Math.round(innerHeight*ratio));
  contextBuffer.setSize(w,h);film.uniforms.pixel.value.set(1/w,1/h);
  film.uniforms.strength.value=ghost?.31:wet?.52:.44;
  cam.layers.set(1);ren.setRenderTarget(contextBuffer);ren.clear();ren.render(scene,cam);
  ren.setRenderTarget(null)
 }
 ren.clear();
 cam.layers.set(0);
 if(context){
  ren.render(scene,cam);
  ren.render(overlay,flatCam);
  ren.clearDepth();cam.layers.set(2)
 }else cam.layers.enable(2);
 ren.render(scene,cam);cam.layers.enableAll();
 updateMarkers()
}
const timer=new T.Clock();let last=0;
function draw(){
 const dt=Math.min(timer.getDelta(),.075),wind=+$('wind').value,h=+$('height').value/2;
 const running=!stop&&mode==='r'&&!team.open;
 if(running){time+=dt;theta+=wind*dt*.24}
 const level=-h*(.57*Math.sin(2.4*time)+.29*Math.sin(3.1*time)+.14*Math.sin(4*time));
 const dy=level*.23;
 if(running)lowerTurn-=Math.abs(dy-last)*13;
 last=dy;
 const wLabel=wind.toFixed(1)+' m/s',hLabel=(2*h).toFixed(2)+' m';
 if($('wv').value!==wLabel)$('wv').value=wLabel;
 if($('hv').value!==hLabel)$('hv').value=hLabel;
 U.t.value=time;U.h.value=h;U.opacity.value=ghost?.30:.82;
 const ease=reduced.matches?1:1-Math.exp(-dt*10);
 U.soften.value+=((pick==='all'?0:1)-U.soften.value)*ease;
 spread+=((explode?1:0)-spread)*ease;
 rig.position.y=wet&&mode==='r'?level-dy:0;
 for(const o of activeMeshes){o.position.set(0,0,0);o.quaternion.identity()}
 if(mode==='r'){
  for(const k of ['wind','windshaft','spindle','discA','pole10','pole11','hubA','boltsA'])objects[k].rotation.y=theta;
  for(const k of ['coupler','discB','pole00','pole01','hubB','boltsB'])objects[k].rotation.y=lowerTurn;
  objects.float.position.y=objects.tube.position.y=dy;
  linkage(0,dy);linkage(1,dy)
 }
 if(spread>.0001)for(const o of activeMeshes)o.position.addScaledVector(gapOffset(o.name,o.userData),spread);
 const ratio=innerWidth/innerHeight;
 const phone=mobile(),narrow=innerWidth<=1090;
 const compact=mode==='r'?T.MathUtils.clamp((805-innerHeight)/210,0,1):0;
 const d=distance*(phone?Math.max(1.5+compact*.27,(mode==='h'?1.06:.92)/ratio):Math.max(1,1.31/ratio));
 if(cam===orthogonal){
  cam.clearViewOffset();cam.top=d*.30;cam.bottom=-cam.top;cam.right=cam.top*ratio;cam.left=-cam.right
 }
 cam.position.copy(focus).addScaledVector(V(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)),cam===orthogonal?10:d);
 cam.lookAt(focus);
 cam.setViewOffset(innerWidth,innerHeight,phone?0:-innerWidth*(narrow?.07:.027),innerHeight*(phone?.071+compact*.045:.035),innerWidth,innerHeight);
 sky.position.copy(cam.position);renderView();requestAnimationFrame(draw)
}
change('r');draw()


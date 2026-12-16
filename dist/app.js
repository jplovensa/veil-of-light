import * as THREE from 'three';
import {createCatalogueMaterials} from './catalogue-materials.js?v=soft-sofa-9-release';
import {createRenderSystem,defaultQuality,androidGraphics} from './render-quality.js?v=tablet-frame-1';
import {createBedsideLighting} from './bedside-lighting.js?v=soft-sofa-9-release';
import {createDoorSystem} from './doors.js?v=soft-sofa-9-release';
import {OrbitControls} from 'three/addons/OrbitControls.js';
import {RGBELoader} from './vendor/loaders/RGBELoader.js';
import {GLTFLoader} from 'three/addons/GLTFLoader.js';
import {loadNativeInterior,prepareShell,styleShell,addGarden} from './interior.js?v=soft-sofa-9-release';
import {MeshoptDecoder} from './vendor/meshopt_decoder.mjs';
import {installExterior,addPracticalLighting} from './exterior.js?v=soft-sofa-9-release';
import {exteriorPalettes,ambiancePresets} from './exterior-palettes.js?v=soft-sofa-9-release';
import {createFurnitureEditor} from './furniture-editor.js?v=soft-sofa-9-release';
import {createTouchNavigation, compactViewport} from './touch-navigation.js?v=mobile-joystick-10';
const $=s=>document.querySelector(s), host=$('#viewport');
const coarsePointer=matchMedia('(pointer: coarse)');
const usesTouchControls=()=>compactViewport.matches||coarsePointer.matches;
const scene=new THREE.Scene();scene.background=new THREE.Color('#dce0d2');scene.fog=new THREE.FogExp2('#dce0d2',.011);
const renderer=new THREE.WebGLRenderer({antialias:!androidGraphics||defaultQuality()==='refined',preserveDrawingBuffer:false,powerPreference:defaultQuality()==='refined'||androidGraphics?'high-performance':'low-power'});renderer.setPixelRatio(Math.min(devicePixelRatio,innerWidth<700?1:1.25));renderer.setSize(innerWidth,innerHeight);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.2;renderer.localClippingEnabled=true;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;host.appendChild(renderer.domElement);
const hemisphere=new THREE.HemisphereLight(0xe6edeb,0xb09a78,.65);scene.add(hemisphere);const sun=new THREE.DirectionalLight(0xffe6c2,3.6);sun.position.set(-25,8,-14);sun.target.position.set(-40,0,-6.5);sun.castShadow=true;sun.shadow.mapSize.set(defaultQuality()==='refined'?2048:1024,defaultQuality()==='refined'?2048:1024);Object.assign(sun.shadow.camera,{left:-10,right:10,top:10,bottom:-10,near:.5,far:65});sun.shadow.bias=-.00015;sun.shadow.normalBias=.012;sun.shadow.radius=3;scene.add(sun,sun.target);const fill=new THREE.DirectionalLight(0xdde9e7,.45);fill.position.set(-33.7,8,-17.3);fill.target.position.set(-41.7,0,-5.3);scene.add(fill,fill.target);
const camera=new THREE.PerspectiveCamera(48,innerWidth/innerHeight,.045,160);const planCamera=new THREE.OrthographicCamera(-10,10,10,-10,.01,2000);planCamera.up.set(0,0,-1);let activeCamera=camera;
let dirty=true,contextLost=false;renderer.info.autoReset=false;function renderView(){if(contextLost)return;suppressTextures();renderer.info.reset();renderSystem.render(activeCamera,{mode,cutaway:$('#cutaway').checked});renderer.domElement.dataset.room=$('#room-view').value;renderer.domElement.dataset.mode=mode;renderer.domElement.dataset.scheme=currentScheme;renderer.domElement.dataset.camera=camera.position.toArray().map(v=>v.toFixed(3)).join(',');dirty=false;}
let controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.09;controls.maxPolarAngle=Math.PI*.49;controls.addEventListener('change',()=>dirty=true);
const requestedScheme=new URLSearchParams(location.search).get('scheme'),desiredScheme=({tropical:'canopy',mediterranean:'earth',industrial:'chalk',canopy:'canopy',earth:'earth',chalk:'chalk'})[requestedScheme]||'canopy';
let exterior,practicals,furnitureEditor,garden,ambiance='day',currentScheme=desiredScheme,schemeBusy=false,tourTimer,tourIndex=0;
let interior,model,box,center,size,fitSize,extent,mode='orbit',meta,grid,meshes=[],materials=new Map(),heightBase=0,walkY=0;let ready=false;
const clip=new THREE.Plane(new THREE.Vector3(0,-1,0),1000),raycaster=new THREE.Raycaster(),keys=new Set(),pointer=new THREE.Vector2(),clock=new THREE.Clock();let yaw=0,pitch=0,locked=false,walkActive=false;renderer.domElement.tabIndex=0;
const materialKit=createCatalogueMaterials(renderer,()=>dirty=true),renderSystem=createRenderSystem(renderer,scene,camera,()=>{dirty=true;renderer.shadowMap.needsUpdate=true;}),bedside=createBedsideLighting(scene,{canvas:renderer.domElement,onChange:()=>{dirty=true;renderer.shadowMap.needsUpdate=true;},isWalk:()=>mode==='walk'?camera:null,refined:()=>renderSystem.quality==='refined'}),doors=createDoorSystem(scene,{canvas:renderer.domElement,onChange:()=>{dirty=true;renderer.shadowMap.needsUpdate=true;},getCamera:()=>camera,getMode:()=>mode});
const decoderLoader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder),downloads=new Map();
async function loadModel(url){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);try{const response=await fetch(url,{signal:controller.signal,cache:'no-cache'});if(!response.ok)throw new Error('Model download unavailable');const total=Number(response.headers.get('content-length'))||0;let data;if(response.body?.getReader){const reader=response.body.getReader(),chunks=[];let loaded=0;while(true){const part=await reader.read();if(part.done)break;chunks.push(part.value);loaded+=part.value.byteLength;downloads.set(url,loaded);window.villaBoot?.progress('Loading villa',Math.min(.78,.12+loaded/Math.max(total,loaded)*.6));}const bytes=new Uint8Array(loaded);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}data=bytes.buffer;}else{data=await response.arrayBuffer();downloads.set(url,data.byteLength);}return await decoderLoader.parseAsync(data,'./assets/optimized/');}finally{clearTimeout(timer);}}
const textureKeys=['map','normalMap','roughnessMap'];
function suppressTextures(){if($('#textures').checked)return;for(const[m,state]of materials){for(const key of textureKeys){if(m[key])state[key]=m[key];m[key]=null;}m.color.set('#d9d8cd');}}
function registerMaterials(){const old=new Map(materials);materials.clear();meshes=[];const remember=m=>{let state=old.get(m);if(!state||$('#textures').checked)state={...Object.fromEntries(textureKeys.map(k=>[k,m[k]])),color:m.color.clone()};else{for(const k of textureKeys)if(m[k])state[k]=m[k];if(m.color.getHexString()!=='d9d8cd')state.color.copy(m.color);}materials.set(m,state);};model.updateMatrixWorld(true);model.traverse(o=>{if(o.isMesh&&visibleInTree(o)){meshes.push(o);for(const mat of Array.isArray(o.material)?o.material:[o.material])if(!materials.has(mat))remember(mat);}});for(const mat of [...(exterior?.materials||[]),...(practicals?.materials||[])])if(!materials.has(mat))remember(mat);suppressTextures();}
function makeEditor(){furnitureEditor=createFurnitureEditor({scene,renderer,getCamera:()=>activeCamera,controls,interior,onEnable:()=>{changeMode('plan');$('#cutaway').checked=true;$('#height').value=2.6;applyCutaway();},onChange:()=>{renderer.shadowMap.needsUpdate=true;dirty=true;updateSection();},filterHit:validHit,onSelect:g=>{$('#height').value=(g.userData.room.startsWith('Loft')||g.userData.room==='Balcony')?5.8:2.6;applyCutaway();}});}
function visibleInTree(o){for(let a=o;a;a=a.parent)if(!a.visible)return false;return true;}
function framePortrait(target) {
 if (!compactViewport.matches || camera.aspect>=.85) return;
 const distanceScale=Math.min(1.8,.85/camera.aspect);
 camera.position.sub(target).multiplyScalar(distanceScale).add(target);
}
function orbitView(){activeCamera=camera;controls.object=camera;controls.enableRotate=true;controls.maxPolarAngle=Math.PI*.49;camera.up.set(0,1,0);camera.position.copy(center).add(new THREE.Vector3(fitSize.x*.95,extent*.8,fitSize.z*1.1));controls.target.copy(center);framePortrait(controls.target);camera.lookAt(controls.target);controls.update();}
function resize(){
 renderSystem.resize();
 dirty=true;
 const aspect=innerWidth/innerHeight;
 const offset=compactViewport.matches?0:-125;
 camera.setViewOffset(innerWidth,innerHeight,offset,0,innerWidth,innerHeight);
 if(size){
  const span=Math.max(fitSize.x/aspect,fitSize.z)*.85;
  planCamera.left=-span*aspect;
  planCamera.right=-planCamera.left;
  planCamera.top=span;
  planCamera.bottom=-span;
  planCamera.setViewOffset(innerWidth,innerHeight,offset,0,innerWidth,innerHeight);
 }
}
function changeMode(next){if(!ready)return;const previousMode=mode,selectedRoom=$('#room-view').value;if(furnitureEditor?.enabled)furnitureEditor.setEnabled(false);if(document.pointerLockElement)document.exitPointerLock();resetWalkInput();walkActive=false;mode=next;$('#status').textContent='Veil of Light · ready';controls.enabled=next!=='walk';document.querySelectorAll('[data-mode]').forEach(b=>{b.classList.toggle('active',b.dataset.mode===next);b.setAttribute('aria-pressed',String(b.dataset.mode===next));});
 if(next==='orbit'){$('#room-view').value='overview';camera.fov=48;resize();orbitView();$('#hint').innerHTML='Drag to orbit <b>·</b> Scroll to zoom <b>·</b> Double-click to focus';updateRoomUI('exterior');}
 if(next==='plan'){$('#room-view').value='overview';activeCamera=planCamera;controls.object=planCamera;controls.enableRotate=false;planCamera.position.set(center.x,box.max.y+extent*2,center.z);controls.target.copy(center);planCamera.zoom=1;resize();planCamera.lookAt(center);controls.update();$('#cutaway').checked=true;$('#height').value=box.min.y+Math.min(size.y*.35,2.6);applyCutaway();$('#hint').innerHTML='Drag to pan <b>·</b> Scroll to zoom <b>·</b> Double-click a floor to walk there';}
 if(next==='walk'){const room=interior.design.rooms.find(r=>r.id===selectedRoom)||interior.design.rooms[0];camera.fov=48;activeCamera=camera;controls.object=camera;resize();if(previousMode==='plan'||!interior.design.rooms.some(r=>r.id===selectedRoom)){camera.position.fromArray(room.eye);camera.lookAt(new THREE.Vector3().fromArray(room.target));}camera.up.set(0,1,0);$('#cutaway').checked=false;applyCutaway();const direction=new THREE.Vector3();camera.getWorldDirection(direction);yaw=Math.atan2(-direction.x,-direction.z);pitch=Math.asin(THREE.MathUtils.clamp(direction.y,-.95,.95));walkY=camera.position.y;$('#room-view').value=room.id;updateRoomUI(room.id);$('#hint').innerHTML='W A S D / arrows move · Shift faster · Q / E change level · F door';}
 syncWalkUI();
}
function applyCutaway(){const enabled=$('#cutaway').checked;$('#cut-controls').hidden=!enabled;clip.constant=Number($('#height').value);$('#height-label').value=`${(clip.constant-box.min.y).toFixed(2)} m`;for(const [m]of materials){m.clippingPlanes=enabled?[clip]:[];m.clipShadows=true;m.needsUpdate=true;}dirty=true;renderer.shadowMap.needsUpdate=true;updateSection();}
let sectionLines,sectionTimer;
function updateSection(){
 clearTimeout(sectionTimer);if(sectionLines)sectionLines.visible=$('#cutaway').checked;
 if(!$('#cutaway').checked)return;
 sectionTimer=setTimeout(()=>{
  const y=clip.constant,points=[],a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),bbox=new THREE.Box3();
  for(const mesh of meshes){
   bbox.setFromObject(mesh);if(bbox.min.y>y||bbox.max.y<y)continue;
   const p=mesh.geometry.attributes.position,index=mesh.geometry.index,count=index?index.count:p.count;
   for(let i=0;i<count;i+=3){
    a.fromBufferAttribute(p,index?index.getX(i):i).applyMatrix4(mesh.matrixWorld);
    b.fromBufferAttribute(p,index?index.getX(i+1):i+1).applyMatrix4(mesh.matrixWorld);
    c.fromBufferAttribute(p,index?index.getX(i+2):i+2).applyMatrix4(mesh.matrixWorld);
    if((a.y>y&&b.y>y&&c.y>y)||(a.y<y&&b.y<y&&c.y<y))continue;
    const hits=[];
    for(const[u,v]of [[a,b],[b,c],[c,a]])if((u.y<=y&&v.y>y)||(v.y<=y&&u.y>y)){const t=(y-u.y)/(v.y-u.y);hits.push(u.x+(v.x-u.x)*t,y+.006,u.z+(v.z-u.z)*t);}
    if(hits.length===6)points.push(...hits);
   }
  }
  if(sectionLines){scene.remove(sectionLines);sectionLines.geometry.dispose();sectionLines.material.dispose();}
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));sectionLines=new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({color:0x31443a,transparent:true,opacity:.85}));scene.add(sectionLines);dirty=true;
 },160);
}

async function load(){const start=performance.now();try{window.villaBoot?.progress('Preparing the villa',.08);await MeshoptDecoder.ready;
 const [shell,native]=await Promise.all([loadModel('./assets/optimized/villa-shell.glb'),loadNativeInterior(desiredScheme,loadModel,materialKit)]);interior=native;model=new THREE.Group();model.name='Veil of Light';model.add(shell.scene,interior.root);prepareShell(shell.scene,interior.palette,materialKit,desiredScheme);scene.add(model);model.updateMatrixWorld(true);box=new THREE.Box3().setFromObject(shell.scene,true);center=box.getCenter(new THREE.Vector3());size=box.getSize(new THREE.Vector3());fitSize=size.clone();extent=Math.max(size.x,size.z);heightBase=box.min.y;
 // A tiny generated environment replaces the blocking HDR download and post-processing chain.
 const envCanvas=document.createElement('canvas');envCanvas.width=128;envCanvas.height=64;const ec=envCanvas.getContext('2d'),gradient=ec.createLinearGradient(0,0,0,64);gradient.addColorStop(0,'#e6eeef');gradient.addColorStop(.5,'#f4e9d6');gradient.addColorStop(1,'#8c897c');ec.fillStyle=gradient;ec.fillRect(0,0,128,64);const env=new THREE.CanvasTexture(envCanvas);env.mapping=THREE.EquirectangularReflectionMapping;scene.environment=env;scene.environmentIntensity=.8;new RGBELoader().load('./assets/surfaces/studio-daylight.hdr',texture=>{const pmrem=new THREE.PMREMGenerator(renderer),environment=pmrem.fromEquirectangular(texture);scene.environment?.dispose();scene.environment=environment.texture;texture.dispose();pmrem.dispose();dirty=true;},undefined,()=>{});
 exterior=installExterior(model,interior.palette);garden=addGarden(scene,interior.palette);practicals=addPracticalLighting(scene);exterior.apply(desiredScheme);$('#exterior-theme').value=desiredScheme;await doors.load(loadModel,root=>prepareShell(root,interior.palette,materialKit,currentScheme));model.add(doors.root);doors.bindInterior(interior);bedside.bind(interior);updateSchemeUI(desiredScheme);registerMaterials();applyAmbiance('day');renderer.shadowMap.needsUpdate=true;
 buildRoomButtons();for(const room of interior.design.rooms){const option=document.createElement('option');option.value=room.id;option.textContent=room.name;$('#room-view').appendChild(option);}
 grid=new THREE.GridHelper(Math.ceil(extent*1.6),Math.ceil(extent*1.6),0xa4afa0,0xcbd2c5);grid.position.set(center.x,box.min.y-.035,center.z);grid.visible=false;scene.add(grid);$('#dimensions').textContent=`${size.x.toFixed(1)} × ${size.z.toFixed(1)} × ${size.y.toFixed(1)} m`;$('#model-detail').textContent=`${interior.design.items.length} rebuilt pieces · native SketchUp export`;
 $('#height').min=box.min.y+.1;$('#height').max=box.max.y+.1;$('#height').value=box.max.y+.1;ready=true;makeEditor();resize();goRoom('exterior');$('#status').textContent='Veil of Light · ready';window.villaBoot?.progress('Ready',1);renderView();window.villaBoot?.ready();window.villaExplorer={scene,model,camera,renderer,box,get interior(){return interior},get mode(){return mode},get activeCamera(){return activeCamera},changeMode};
 console.info('Villa ready',JSON.stringify({milliseconds:Math.round(performance.now()-start),downloadBytes:[...downloads.values()].reduce((a,b)=>a+b,0),drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles}));
 const enhance=()=>interior.enhance().then(()=>{styleShell(model,interior.palette);exterior.enhance(interior.palette);bedside.bind(interior);registerMaterials();dirty=true;}).catch(()=>{});if('requestIdleCallback'in window)requestIdleCallback(enhance,{timeout:2000});else setTimeout(enhance,500);
 }catch(error){console.error('Villa startup failed',error);$('#status').textContent='Preview available';window.villaBoot?.fail('The 3D model could not finish loading. Your preview and moodboards are still available.');}}

load();
function updateSchemeUI(id){const theme=exteriorPalettes.find(t=>t.id===id);$('#finish-caption').textContent=theme.subtitle;$('#exterior-name').textContent=theme.name;$('#model-detail').textContent=interior.design.items.length+' native furniture and finish groups';$('#board-thumbnail').src=theme.image;$('#board-card-label').innerHTML=theme.name+' <i>View moodboard ↗</i>';document.title='Veil of Light — '+theme.name;}
function buildRoomButtons(){const rooms=[{id:'exterior',name:'Whole villa'},...interior.design.rooms];$('#rooms').replaceChildren();rooms.forEach((room,i)=>{const b=document.createElement('button');b.dataset.room=room.id;b.innerHTML=String(i+1).padStart(2,'0')+' <span>'+room.name+'</span><i>↗</i>';b.onclick=()=>{goRoom(room.id);if(compactViewport.matches)closeMobilePanel()};$('#rooms').append(b);});}
function updateRoomUI(id){const room=interior?.design.rooms.find(r=>r.id===id),isExterior=id==='exterior'||id==='overview';document.querySelectorAll('[data-room]').forEach(b=>b.classList.toggle('selected',b.dataset.room===(isExterior?'exterior':id)));$('#view-kicker').textContent=isExterior?'01 / THE VILLA':id==='study'?'UPPER FLOOR / INDOOR STUDY':id==='balcony'?'UPPER FLOOR / OUTDOOR BALCONY':'VEIL OF LIGHT / THE INTERIORS';$('#view-title').textContent=isExterior?'Veil of Light':room?.name||'Veil of Light';$('#view-description').textContent=isExterior?'Curved roofs. Warm materials. A slower way to live.':id==='study'?'A quiet workspace inside the enclosed loft.':id==='balcony'?'Outdoor seating beyond the original loft glazing.':'Natural materials. Crafted furniture. Tropical light.';}
function stopTour(){clearInterval(tourTimer);tourTimer=null;$('#tour').setAttribute('aria-pressed','false');$('#tour').innerHTML='▷ <span>Guided tour</span>';}
function goRoom(id,fromTour=false){if(!ready)return;if(!fromTour)stopTour();if(id==='overview'){changeMode('orbit');updateRoomUI(id);return;}if(id==='exterior'){changeMode('orbit');camera.position.set(-26.5,5.8,13);controls.target.set(-41.5,2.7,-3.8);framePortrait(controls.target);camera.lookAt(controls.target);controls.update();$('#cutaway').checked=false;applyCutaway();$('#room-view').value='exterior';updateRoomUI(id);return;}const room=interior.design.rooms.find(r=>r.id===id);if(!room)return;changeMode('orbit');activeCamera=camera;camera.fov=room.fov||48;camera.updateProjectionMatrix();camera.position.fromArray(room.eye);controls.target.fromArray(room.target);camera.lookAt(controls.target);controls.update();$('#cutaway').checked=false;applyCutaway();$('#room-view').value=id;updateRoomUI(id);dirty=true;}
$('#tour').onclick=()=>{if(tourTimer){stopTour();return;}if(!ready)return;const route=['exterior','living','dining','guest','loft','study','balcony','terrace'];tourIndex=0;goRoom(route[tourIndex],true);$('#tour').setAttribute('aria-pressed','true');$('#tour').innerHTML='Ⅱ <span>Stop tour</span>';tourTimer=setInterval(()=>{tourIndex=(tourIndex+1)%route.length;goRoom(route[tourIndex],true);},6500);};
const inspector=$('#inspector'), panelToggle=$('#panel-toggle'), roomToggle=$('#room-toggle'), tools=$('.tools'), footer=$('footer');
let desktopPanelOpen=true, mobilePanel=null;
function syncPanel(){
 const compact=compactViewport.matches;
 const open=compact?Boolean(mobilePanel):desktopPanelOpen;
 document.body.classList.toggle('panel-hidden',!open);
 document.body.dataset.mobilePanel=compact?(mobilePanel||''):'';
 inspector.inert=!open;
 panelToggle.setAttribute('aria-expanded',String(compact?mobilePanel==='design':open));
 roomToggle.setAttribute('aria-expanded',String(compact&&mobilePanel==='rooms'));
 $('#sheet-title').textContent=mobilePanel==='rooms'?'Choose a room':'Design';
 syncWalkUI();
}
function closeMobilePanel(){
 const trigger=mobilePanel==='rooms'?roomToggle:panelToggle;
 mobilePanel=null;
 syncPanel();
 trigger.focus({preventScroll:true});
}
function toggleMobilePanel(panel){
 if(mobilePanel===panel){closeMobilePanel();return;}
 mobilePanel=panel;
 resetWalkInput();
 syncPanel();
 inspector.scrollTop=0;
 $('#close-panel').focus({preventScroll:true});
}
function syncLayout(){
 (compactViewport.matches?$('#mobile-tools'):footer).append(tools);
 mobilePanel=null;
 resetWalkInput();
 syncPanel();
 resize();
}
$('#home').onclick=e=>{e.preventDefault();if(mobilePanel)closeMobilePanel();goRoom('exterior');};
panelToggle.onclick=()=>{if(compactViewport.matches)toggleMobilePanel('design');else{desktopPanelOpen=!desktopPanelOpen;syncPanel();}};
roomToggle.onclick=()=>toggleMobilePanel('rooms');
$('#close-panel').onclick=closeMobilePanel;
$('#board-open').onclick=()=>$('#moodboard').click();
$('#garden').onchange=e=>{if(garden)garden.visible=e.target.checked;dirty=true;};
$('#room-view').onchange=e=>goRoom(e.target.value);
$('#moodboard').onclick=()=>{resetWalkInput();showBoard($('#exterior-theme').value);$('#design-dialog').showModal();};$('#close-design').onclick=()=>$('#design-dialog').close();
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{if(mobilePanel)closeMobilePanel();stopTour();changeMode(b.dataset.mode)});$('#reset').onclick=()=>{$('#room-view').value='overview';changeMode('orbit')};$('#cutaway').onchange=()=>ready&&applyCutaway();$('#height').oninput=()=>ready&&applyCutaway();$('#grid').onchange=e=>{if(grid)grid.visible=e.target.checked};$('#textures').onchange=e=>{for(const[m,state]of materials){for(const key of textureKeys)m[key]=e.target.checked?state[key]:null;m.color.copy(e.target.checked?state.color:new THREE.Color('#d9d8cd'));m.needsUpdate=true;}dirty=true;};
$('#help').onclick=()=>{resetWalkInput();$('#help-dialog').showModal()};$('#close-help').onclick=()=>$('#help-dialog').close();$('#fullscreen').onclick=async()=>{try{if(!document.fullscreenElement)await document.documentElement.requestFullscreen();else await document.exitFullscreen()}catch{}};
$('#capture').onclick=()=>{renderView();renderer.domElement.toBlob(blob=>{if(!blob)return;const url=URL.createObjectURL(blob),a=document.createElement('a');a.download=`veil-of-light-${currentScheme}-${$('#room-view').value}-${ambiance}.png`;a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);},'image/png')};
function syncWalkUI(){
 const touch=usesTouchControls();
 const walking=mode==='walk';
 document.body.classList.toggle('touch-navigation',touch);
 document.body.classList.toggle('touch-walk',walking&&touch);
 $('#touch-controls').hidden=!(walking&&touch)||Boolean(mobilePanel);
 $('#walk-overlay').hidden=!walking||touch||walkActive;
 $('#crosshair').hidden=!walking||(!locked&&!touch)||Boolean(mobilePanel);
}
function activateWalk(usePointerLock){
 walkActive=true;
 syncWalkUI();
 renderer.domElement.focus({preventScroll:true});
 $('#status').textContent='Walk mode · drag to look';
 if(usePointerLock){try{renderer.domElement.requestPointerLock?.()?.catch?.(()=>{});}catch{}}
}
function lookBy(x,y,scale){
 yaw-=x*scale;
 pitch=THREE.MathUtils.clamp(pitch-y*scale,-Math.PI*.47,Math.PI*.47);
 dirty=true;
}
const touchNavigation=createTouchNavigation({
 joystick:$('#joystick'),
 knob:$('#joystick-knob'),
 liftButtons:document.querySelectorAll('[data-lift]'),
 lookSurface:renderer.domElement,
 canLook:()=>mode==='walk'&&!mobilePanel,
 onLookStart:event=>{if(!walkActive)activateWalk(!usesTouchControls()&&event.pointerType!=='touch');},
 onLook:(x,y)=>{if(!locked)lookBy(x,y,.004);},
 onInput:()=>{if(!walkActive)activateWalk(false);}
});
function resetWalkInput(){keys.clear();touchNavigation.reset();}
$('#resume').onclick=()=>activateWalk(true);
document.addEventListener('pointerlockchange',()=>{
 locked=document.pointerLockElement===renderer.domElement;
 if(locked)walkActive=true;
 syncWalkUI();
 keys.clear();
});
document.addEventListener('mousemove',e=>{if(locked&&mode==='walk')lookBy(e.movementX,e.movementY,.002);});
window.addEventListener('keydown',e=>{
 if(e.code==='Escape'){
  stopTour();
  if(mobilePanel&&!document.querySelector('dialog[open]')){closeMobilePanel();return;}
  if(mode==='walk'){walkActive=false;syncWalkUI();resetWalkInput();}
 }
 if(mode!=='walk'||mobilePanel||document.querySelector('dialog[open]'))return;
 const focus=document.activeElement;
 if(focus.id!=='joystick'&&['INPUT','BUTTON','SELECT','TEXTAREA'].includes(focus.tagName))return;
 if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyQ','KeyE','Space','ShiftLeft','ShiftRight'].includes(e.code)){
  e.preventDefault();
  if(!walkActive&&usesTouchControls())activateWalk(false);
  keys.add(e.code);
 }
});
window.addEventListener('keyup',e=>keys.delete(e.code));
window.addEventListener('blur',resetWalkInput);
syncLayout();
compactViewport.addEventListener('change',syncLayout);
coarsePointer.addEventListener('change',syncWalkUI);
function validHit(hit){return !$('#cutaway').checked||hit.point.y<=clip.constant+.02;}
renderer.domElement.addEventListener('dblclick',e=>{if(!ready||mode==='walk'||furnitureEditor?.enabled)return;pointer.set(e.clientX/innerWidth*2-1,-e.clientY/innerHeight*2+1);raycaster.setFromCamera(pointer,activeCamera);const hit=raycaster.intersectObjects(meshes,false).find(validHit);if(!hit)return;if(mode==='plan'){const p=hit.point.clone();changeMode('walk');camera.position.copy(p).add(new THREE.Vector3(0,1.65,0));walkY=camera.position.y;yaw=0;pitch=-.04;}else controls.target.copy(hit.point);});
// Conservative broad phase for Android walking only. Exact mesh hits remain authoritative.
const walkPreview=androidGraphics&&new URLSearchParams(location.search).get('walkPreview')==='1';
const walkBounds=new WeakMap(),walkCandidates=[],walkHits=[];
const walkProbeEnd=new THREE.Vector3(),walkDirection=new THREE.Vector3();
function nearbyWalkMeshes(from,direction,distance){
 walkCandidates.length=0;walkProbeEnd.copy(from).addScaledVector(direction,distance);
 const x0=Math.min(from.x,walkProbeEnd.x)-1e-5,x1=Math.max(from.x,walkProbeEnd.x)+1e-5;
 const y0=from.y-1e-5,y1=from.y+1e-5;
 const z0=Math.min(from.z,walkProbeEnd.z)-1e-5,z1=Math.max(from.z,walkProbeEnd.z)+1e-5;
 for(const mesh of meshes){
  if(mesh.isSkinnedMesh||mesh.isInstancedMesh||mesh.morphTargetInfluences||mesh.raycast!==THREE.Mesh.prototype.raycast){walkCandidates.push(mesh);continue;}
  if(mesh.userData.interactiveDoor)mesh.updateWorldMatrix(true,false);
  const geo=mesh.geometry;
  if(!geo.boundingBox)geo.computeBoundingBox();
  const world=mesh.matrixWorld;
  let cached=walkBounds.get(mesh);
  if(!cached){cached={geometry:null,matrix:new THREE.Matrix4(),box:new THREE.Box3()};walkBounds.set(mesh,cached);}
  if(cached.geometry!==geo||!world.equals(cached.matrix)){
   cached.geometry=geo;cached.matrix.copy(world);cached.box.copy(geo.boundingBox).applyMatrix4(world);
  }
  const {min,max}=cached.box;
  if(!Number.isFinite(min.x+min.y+min.z+max.x+max.y+max.z)||(x0<=max.x&&x1>=min.x&&y0<=max.y&&y1>=min.y&&z0<=max.z&&z1>=min.z))walkCandidates.push(mesh);
 }
 return walkCandidates;
}
function previewCanMove(from,delta){const distance=delta.length();if(distance<.00001)return true;walkDirection.copy(delta).divideScalar(distance);raycaster.set(from,walkDirection);raycaster.far=distance+.22;const blocked=raycaster.intersectObjects(nearbyWalkMeshes(from,walkDirection,raycaster.far),false,walkHits).some(h=>validHit(h)&&(!h.object.material.transparent||h.object.userData.blocksMovement));walkHits.length=0;raycaster.far=Infinity;return !blocked;}
function stableCanMove(from,delta){const distance=delta.length();if(distance<.00001)return true;raycaster.set(from,delta.clone().normalize());raycaster.far=distance+.22;const blocked=raycaster.intersectObjects(meshes,false).some(h=>validHit(h)&&(!h.object.material.transparent||h.object.userData.blocksMovement));raycaster.far=Infinity;return !blocked;}
const canMove=walkPreview?previewCanMove:stableCanMove;
const movement=new THREE.Vector3(), axisY=new THREE.Vector3(0,1,0), delta=new THREE.Vector3();
function moveWalk(dt){
 const x=touchNavigation.x+Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'));
 const z=touchNavigation.z+Number(keys.has('KeyS')||keys.has('ArrowDown'))-Number(keys.has('KeyW')||keys.has('ArrowUp'));
 if(x||z){
  const speed=keys.has('ShiftLeft')||keys.has('ShiftRight')?4:1.8;
  movement.set(x,0,z).clampLength(0,1).applyAxisAngle(axisY,yaw).multiplyScalar(dt*speed);
  delta.set(movement.x,0,0);
  if(canMove(camera.position,delta))camera.position.add(delta);
  delta.set(0,0,movement.z);
  if(canMove(camera.position,delta))camera.position.add(delta);
  dirty=true;
 }
 const lift=touchNavigation.lift+Number(keys.has('KeyE'))-Number(keys.has('KeyQ'));
 if(lift){
  camera.position.y=THREE.MathUtils.clamp(camera.position.y+Math.sign(lift)*dt*1.5,box.min.y+.35,box.max.y+5);
  dirty=true;
 }
}
let previousFrame=0,nextMobileFrame=0;
function animate(){
 requestAnimationFrame(animate);
 if(document.hidden||contextLost)return;
 const stamp=performance.now();
 if(androidGraphics){
  const interval=1000/30;
  if(stamp+1<nextMobileFrame)return;
  nextMobileFrame=nextMobileFrame&&stamp<nextMobileFrame+interval?nextMobileFrame+interval:stamp+interval;
 }else{
  if(stamp-previousFrame<1000/30)return;
  previousFrame=stamp;
 }
 const dt=Math.min(clock.getDelta(),.04);
 if(ready){
  bedside.update();
  if(mode==='walk'){
   camera.rotation.order='YXZ';
   camera.rotation.set(pitch,yaw,0);
   if(walkActive)moveWalk(dt);
  }else if(controls.update())dirty=true;
  doors.update(dt);
 }
 if(dirty)renderView();
}
animate();window.addEventListener('resize',resize);

async function applyExterior(id){if(!ready||schemeBusy||id===currentScheme)return;schemeBusy=true;const theme=exteriorPalettes.find(t=>t.id===id);$('#exterior-theme').disabled=true;$('#status').textContent='Opening '+theme.name+'…';try{const next=await loadNativeInterior(id,loadModel,materialKit);furnitureEditor?.dispose();bedside.unbind();const old=interior;model.remove(old.root);interior=next;model.add(next.root);styleShell(model,next.palette);exterior.apply(id);if(garden){scene.remove(garden);garden.traverse(o=>{if(o.isMesh&&o.geometry!==undefined)o.geometry.dispose();});}garden=addGarden(scene,next.palette);garden.visible=$('#garden').checked;doors.bindInterior(next);old.dispose();bedside.bind(next);currentScheme=id;updateSchemeUI(id);registerMaterials();makeEditor();$('#exterior-theme').value=id;$('#finish-caption').textContent=theme.subtitle+' · rebuilt furniture & decor';$('#exterior-name').textContent=theme.name;$('#model-detail').textContent=next.design.items.length+' rebuilt pieces · native SketchUp export';applyCutaway();updateLights();dirty=true;next.enhance().then(()=>{if(interior===next){styleShell(model,next.palette);exterior.enhance(next.palette);bedside.bind(next);registerMaterials();dirty=true;}}).catch(()=>{});}catch(error){console.warn('Scheme load failed',error);$('#exterior-theme').value=currentScheme;$('#status').textContent='Could not open that scheme. Please try again.';}finally{schemeBusy=false;$('#exterior-theme').disabled=false;if(currentScheme===id)$('#status').textContent='Veil of Light · ready';}}

function applyAmbiance(id){if(!practicals)return;ambiance=id;const p=ambiancePresets[id];scene.background.set(p.sky);scene.fog.color.set(p.fog);sun.color.set(p.sun);sun.intensity=p.power;sun.position.fromArray(p.position);hemisphere.intensity=p.hemi;scene.environmentIntensity=p.environment;renderer.toneMappingExposure=p.exposure;fill.intensity=id==='night'?.14:.45;document.querySelectorAll('[data-ambiance]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.ambiance===id)));updateLights();renderer.shadowMap.needsUpdate=true;dirty=true;}
function updateLights(){if(!practicals)return;const level=Number($('#light-level').value);$('#light-level-value').value=`${level}%`;const intensity=$('#practical-lights').checked?ambiancePresets[ambiance].lamps*level/100:0;practicals.setIntensity(intensity);interior.palette.light.emissiveIntensity=.7*intensity;for(const m of materials.keys())if(m.userData.practicalShade)m.emissiveIntensity=m.userData.practicalShade*intensity;dirty=true;}
$('#exterior-theme').onchange=e=>applyExterior(e.target.value);document.querySelectorAll('[data-ambiance]').forEach(b=>b.onclick=()=>applyAmbiance(b.dataset.ambiance));$('#practical-lights').onchange=updateLights;$('#light-level').oninput=updateLights;
function showBoard(id){const theme=exteriorPalettes.find(p=>p.id===(id==='exterior'?$('#exterior-theme').value:id));$('#board-image').src=id==='exterior'?theme.exteriorImage:theme.image;$('#board-image').alt=id==='exterior'?'Original catalogue exterior material sheet':`${theme.name} original catalogue interior moodboard`;$('#board-title').textContent=id==='exterior'?`${theme.name} · exterior finishes`:theme.name;$('#board-caption').textContent=theme.description+' '+theme.source+'. Source artwork retained from To Breathe — FG Signature Catalogue.';document.querySelectorAll('[data-board]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.board===id)));}
document.querySelectorAll('[data-board]').forEach(b=>b.onclick=()=>showBoard(b.dataset.board));

for(const event of ['click','input','change'])document.addEventListener(event,()=>dirty=true);
renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();contextLost=true;ready=false;window.villaBoot?.fail('The browser paused 3D to free graphics memory. Restart the lightweight view, or keep using the moodboards.');});
renderer.domElement.addEventListener('webglcontextrestored',()=>{window.villaBoot?.fail('Graphics are available again. Restart the lightweight view to continue.');});
document.addEventListener('visibilitychange',()=>{if(document.hidden)resetWalkInput();else dirty=true;});

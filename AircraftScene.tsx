import {useEffect, useRef, useState} from 'react';
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import type {Livery} from './play-data';
import {PlaneDrawing} from './PlaneDrawing';

type SceneProps = {paint: Livery; exploded: boolean; spin: boolean; view: string; reset: number};
type SceneHandle = {update: (paint: Livery, exploded: boolean) => void; view: (view: string) => void; spin: (enabled: boolean) => void};

function wingSegment(x1: number, x2: number, material: THREE.Material, topOnly = false) {
  const outline = [
    [x1, .035 + Math.abs(x1) * .045, -.7 + Math.abs(x1) * .1],
    [x2, .035 + Math.abs(x2) * .045, -.7 + Math.abs(x2) * .1],
    [x2, .035 + Math.abs(x2) * .045, .65 + Math.abs(x2) * .035],
    [x1, .035 + Math.abs(x1) * .045, .65 + Math.abs(x1) * .035],
  ];
  const vertices = topOnly ? outline.map(p => [p[0], p[1] + .003, p[2]]) : [...outline, ...outline.map(p => [p[0], p[1] - .07, p[2]])];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices.flat(), 3));
  geometry.setIndex(topOnly ? [0,2,1,0,3,2] : [0,2,1,0,3,2,4,5,6,4,6,7,0,1,5,0,5,4,1,2,6,1,6,5,2,3,7,2,7,6,3,0,4,3,4,7]);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, material);
}

export default function AircraftScene(props: SceneProps) {
  const host = useRef<HTMLDivElement>(null), handle = useRef<SceneHandle | null>(null);
  const initial = useRef(props), [failed, setFailed] = useState(false);
  useEffect(() => {
    const root = host.current;
    if (!root) return;
    let renderer: THREE.WebGLRenderer;
    try {renderer = new THREE.WebGLRenderer({antialias: true, alpha: false});}
    catch {setFailed(true); return;}
    const scene = new THREE.Scene(); scene.background = new THREE.Color('#141414');
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.35;
    renderer.domElement.setAttribute('aria-label', '可拖动旋转的三维航模');
    renderer.domElement.setAttribute('role', 'img');
    root.appendChild(renderer.domElement);
    const camera = new THREE.PerspectiveCamera(38, 1, .1, 100);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = false; controls.enablePan = false;
    controls.minDistance = 7; controls.maxDistance = 20;
    controls.maxPolarAngle = Math.PI * .86;
    controls.target.set(0, .2, 0);
    scene.add(new THREE.HemisphereLight(0xf4f7ff, 0x3f4347, 2.5));
    const keyLight = new THREE.DirectionalLight(0xffffff, 3.5); keyLight.position.set(-4, 8, -3); scene.add(keyLight);
    const rim = new THREE.DirectionalLight(0xbdd7e9, 2); rim.position.set(3, 2, 4); scene.add(rim);
    const aircraft = new THREE.Group(); scene.add(aircraft);
    const bodyMat = new THREE.MeshStandardMaterial({color: initial.current.paint.body, roughness: .48, metalness: .08});
    const wingMat = new THREE.MeshStandardMaterial({color: initial.current.paint.wing, roughness: .58, side: THREE.DoubleSide});
    const accentMat = new THREE.MeshStandardMaterial({color: initial.current.paint.accent, roughness: .5, side: THREE.DoubleSide});
    const darkMat = new THREE.MeshStandardMaterial({color: '#292d30', roughness: .7});
    const glassMat = new THREE.MeshStandardMaterial({color: '#263b48', roughness: .26, metalness: .28});
    const body = new THREE.Group(); aircraft.add(body);
    const profile = [[.02,-2.1],[.15,-1.95],[.22,-1.6],[.24,-.9],[.20,.2],[.12,1.3],[.035,2.15]];
    const hull = new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r,z]) => new THREE.Vector2(r,z)), 40), bodyMat);
    hull.rotation.x = Math.PI / 2; body.add(hull);
    const cabin = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), glassMat);
    cabin.scale.set(.19, .18, .5); cabin.position.set(0, .19, -.8); body.add(cabin);
    const wings = new THREE.Group(); wings.position.set(0, .28, -.12); aircraft.add(wings);
    wings.add(wingSegment(-3.6,0,wingMat),wingSegment(0,3.6,wingMat));
    const tips = new THREE.Group(); tips.add(wingSegment(-3.6,-2.9,accentMat,true), wingSegment(2.9,3.6,accentMat,true)); wings.add(tips);
    const bands = new THREE.Group(); bands.add(wingSegment(-2.5,-2.12,accentMat,true), wingSegment(2.12,2.5,accentMat,true)); wings.add(bands);
    const decalCanvas = document.createElement('canvas'); decalCanvas.width = 512; decalCanvas.height = 96;
    const decalTexture = new THREE.CanvasTexture(decalCanvas); decalTexture.colorSpace = THREE.SRGBColorSpace;
    const decal = new THREE.Mesh(new THREE.PlaneGeometry(1.65,.31), new THREE.MeshBasicMaterial({map:decalTexture,transparent:true,depthWrite:false,side:THREE.DoubleSide}));
    decal.rotation.x = -Math.PI/2; decal.rotation.z = 0;
    decal.position.set(1.2,.15,.12); wings.add(decal);
    const tail = new THREE.Group(); tail.position.set(0,.1,1.65); aircraft.add(tail);
    const tailplane = new THREE.Mesh(new THREE.BoxGeometry(2.3,.045,.63),wingMat); tail.add(tailplane);
    const finShape = new THREE.Shape(); finShape.moveTo(-.35,0); finShape.lineTo(.1,.85); finShape.lineTo(.55,.8); finShape.lineTo(.6,0); finShape.closePath();
    const finGeo = new THREE.ExtrudeGeometry(finShape,{depth:.045,bevelEnabled:false});
    const fin = new THREE.Mesh(finGeo,accentMat); fin.rotation.y = -Math.PI/2; fin.position.x=.0225; tail.add(fin);
    const motor = new THREE.Group(); motor.position.set(0,0,-2.12); aircraft.add(motor);
    const hub = new THREE.Mesh(new THREE.ConeGeometry(.14,.25,32),accentMat); hub.rotation.x=-Math.PI/2; hub.position.z=-.1; motor.add(hub);
    const prop = new THREE.Mesh(new THREE.BoxGeometry(.09,1.45,.035), darkMat); prop.rotation.z=.65; prop.position.z=-.04; motor.add(prop);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(5.6,80),new THREE.MeshStandardMaterial({color:'#202020',roughness:1})); floor.rotation.x=-Math.PI/2; floor.position.y=-.9; scene.add(floor);
    const ring = new THREE.Mesh(new THREE.RingGeometry(5.2,5.22,80),new THREE.MeshBasicMaterial({color:'#383838',side:THREE.DoubleSide})); ring.rotation.x=-Math.PI/2; ring.position.y=-.895; scene.add(ring);

    let alive = true, frame = 0, auto = initial.current.spin;
    const render = () => {if (alive && !document.hidden) renderer.render(scene,camera);};
    const schedule = () => {
      cancelAnimationFrame(frame);
      if (!alive || !auto || document.hidden) return;
      frame = requestAnimationFrame(tick);
    };
    let last = 0;
    const tick = (now: number) => {
      if (!alive || !auto || document.hidden) return;
      const delta = last ? Math.min((now-last)/1000,.05) : 0; last=now;
      aircraft.rotation.y += delta * .24; render(); frame=requestAnimationFrame(tick);
    };
    const resize = () => {if (!root.clientWidth) return; renderer.setSize(root.clientWidth,root.clientHeight,false); camera.aspect=root.clientWidth/root.clientHeight; camera.updateProjectionMatrix(); render();};
    const update = (paint: Livery, exploded: boolean) => {
      bodyMat.color.set(paint.body); wingMat.color.set(paint.wing); accentMat.color.set(paint.accent);
      tips.visible=paint.pattern==='tips'; bands.visible=paint.pattern==='bands';
      wings.position.y=exploded?1.45:.28;
      tail.position.set(0,exploded?.7:.1,exploded?2.45:1.65);
      motor.position.z=exploded?-3:-2.12;
      const ctx = decalCanvas.getContext('2d');
      if (ctx) {ctx.clearRect(0,0,512,96);ctx.fillStyle='#15191b';ctx.font='600 48px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(paint.registration,256,48,490);decalTexture.needsUpdate=true;}
      render();
    };
    const view = (name: string) => {
      aircraft.rotation.set(0,0,0); controls.target.set(0,.2,0);
      if (name==='top') camera.position.set(0,12,.001);
      else if (name==='side') camera.position.set(12,2,0);
      else if (name==='front') camera.position.set(0,2,-12);
      else camera.position.set(7,5,-8);
      controls.update(); render();
    };
    const changeVisibility = () => {last=0;schedule();render();};
    const contextLost = (e: Event) => {e.preventDefault();cancelAnimationFrame(frame);setFailed(true);};
    renderer.domElement.addEventListener('webglcontextlost',contextLost);
    document.addEventListener('visibilitychange',changeVisibility);
    controls.addEventListener('change',render);
    const observer = new ResizeObserver(resize);observer.observe(root);
    handle.current={update,view,spin: enabled=>{auto=enabled;last=0;schedule();render();}};
    update(initial.current.paint,initial.current.exploded);view(initial.current.view);resize();schedule();
    return () => {
      alive=false;cancelAnimationFrame(frame);observer.disconnect();controls.dispose();handle.current=null;
      renderer.domElement.removeEventListener('webglcontextlost',contextLost);
      document.removeEventListener('visibilitychange',changeVisibility);
      const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>();
      scene.traverse(object=>{if(object instanceof THREE.Mesh){geometries.add(object.geometry);const ms=Array.isArray(object.material)?object.material:[object.material];ms.forEach(m=>materials.add(m));}});
      geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());decalTexture.dispose();renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);
  useEffect(()=>handle.current?.update(props.paint,props.exploded),[props.paint,props.exploded]);
  useEffect(()=>handle.current?.view(props.view),[props.view,props.reset]);
  useEffect(()=>handle.current?.spin(props.spin),[props.spin]);
  return <>
    <div className="aircraft-canvas" ref={host} hidden={failed}/>
    {failed && <div className="webgl-fallback" role="status"><PlaneDrawing paint={props.paint}/><p>此浏览器暂时无法使用 3D，已显示俯视涂装。可尝试开启硬件加速后刷新页面。</p></div>}
  </>;
}

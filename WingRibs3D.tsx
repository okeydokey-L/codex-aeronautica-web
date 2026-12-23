import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RotateCcw } from 'lucide-react';
import { ribHoleCenter } from './foil-math';
import type { Rib } from './foil-math';

type AlignMode = 'quarter' | 'le' | 'te';
type SkinMode = 'translucent' | 'skeleton' | 'wireframe';

const CAMERA_PRESETS: { id: string; label: string; pos: [number, number, number] }[] = [
  { id: 'iso', label: '3/4 轴测', pos: [1.55, 0.92, 1.65] },
  { id: 'root', label: '翼根剖视', pos: [0.05, 0.14, -2.05] },
  { id: 'top', label: '俯视平面', pos: [0.01, 2.35, 0.01] },
];

function disposeGroup(group: THREE.Group) {
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    child.traverse(obj => {
      const m = obj as THREE.Mesh | THREE.LineSegments;
      if ('geometry' in m && m.geometry) m.geometry.dispose();
      if ('material' in m && m.material) {
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach(mt => mt.dispose());
      }
    });
  }
}

export default function WingRibs3D({
  ribs,
  name,
  hole,
}: {
  ribs: Rib[];
  name: string;
  hole?: { percent: number; diameter: number };
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [align, setAlign] = useState<AlignMode>('quarter');
  const [skin, setSkin] = useState<SkinMode>('translucent');
  const [webglError, setWebglError] = useState(false);

  const sceneRefs = useRef<{
    wingGroup?: THREE.Group;
    camera?: THREE.PerspectiveCamera;
    controls?: OrbitControls;
    camTargetPos?: THREE.Vector3 | null;
  }>({});

  // Persistent WebGLRenderer & OrbitControls (rebuilds only the wingGroup when parameters change!)
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#ecdfc1');

    const camera = new THREE.PerspectiveCamera(
      36,
      el.clientWidth / Math.max(1, el.clientHeight),
      0.05,
      40
    );
    camera.position.set(...CAMERA_PRESETS[0].pos);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(el.clientWidth, el.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    el.innerHTML = '';
    el.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight('#fffbf2', '#b99f77', 1.35));
    const key = new THREE.DirectionalLight('#fffcf4', 1.6);
    key.position.set(2.8, 4.2, 3.2);
    scene.add(key);
    const rim = new THREE.DirectionalLight('#c99a5e', 0.85);
    rim.position.set(-3.2, 1.8, -2.8);
    scene.add(rim);

    const grid = new THREE.GridHelper(3.4, 17, '#a8906b', '#d4c3a0');
    grid.position.y = -0.32;
    scene.add(grid);

    const wingGroup = new THREE.Group();
    scene.add(wingGroup);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.055;
    controls.rotateSpeed = 0.8;
    controls.minDistance = 0.7;
    controls.maxDistance = 5.5;
    controls.target.set(0, 0, 0);

    const onControlStart = () => {
      sceneRefs.current.camTargetPos = null;
    };
    controls.addEventListener('start', onControlStart);

    sceneRefs.current = {
      wingGroup,
      camera,
      controls,
      camTargetPos: null,
    };

    let last = performance.now();
    let raf = 0;
    const animate = (now: number) => {
      raf = requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;

      const targetPos = sceneRefs.current.camTargetPos;
      if (targetPos) {
        const k = 1 - Math.exp(-8 * dt);
        camera.position.lerp(targetPos, k);
        controls.target.lerp(new THREE.Vector3(0, 0, 0), k);
        if (camera.position.distanceTo(targetPos) < 0.008) {
          camera.position.copy(targetPos);
          sceneRefs.current.camTargetPos = null;
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };

    const onResize = () => {
      if (!el) return;
      camera.aspect = el.clientWidth / Math.max(1, el.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(el.clientWidth, el.clientHeight);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(el);
    onResize();
    raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      disposeGroup(wingGroup);
      grid.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
      sceneRefs.current = {};
    };
  }, []);

  // Rebuild procedural 3D wing skeleton, carbon spar, and lofted skin whenever params change
  useEffect(() => {
    const group = sceneRefs.current.wingGroup;
    if (!group || ribs.length < 2) return;

    disposeGroup(group);

    const rootChord = ribs[0].chord;
    const semiSpan = Math.max(1, ribs[ribs.length - 1].station);
    const maxChord = Math.max(1, ...ribs.map(r => r.chord));
    const scale = 1.9 / Math.max(semiSpan, maxChord * 1.35);
    const zCenter = semiSpan * 0.5;
    const ribThicknessMm = Math.max(2.5, Math.min(5.5, semiSpan * 0.006));

    const getXOffset = (chord: number) => {
      if (align === 'le') return -0.25 * rootChord;
      if (align === 'te') return 0.75 * rootChord - chord;
      return -0.25 * chord;
    };

    const ribMat = new THREE.MeshStandardMaterial({
      color: '#dfc79b',
      roughness: 0.78,
      metalness: 0.04,
    });
    const edgeMat = new THREE.LineBasicMaterial({
      color: '#3a2614',
      transparent: true,
      opacity: 0.82,
    });

    const sparPoints: THREE.Vector3[] = [];

    ribs.forEach((rib, idx) => {
      const xOff = getXOffset(rib.chord);
      // Deduplicate closing/overlapping points for clean Shape triangulation
      const cleanPts: [number, number][] = [];
      for (const [px, py] of rib.points) {
        const last = cleanPts[cleanPts.length - 1];
        if (!last || Math.hypot(px - last[0], py - last[1]) > 0.01) {
          cleanPts.push([px, py]);
        }
      }
      if (
        cleanPts.length > 2 &&
        Math.hypot(
          cleanPts[0][0] - cleanPts[cleanPts.length - 1][0],
          cleanPts[0][1] - cleanPts[cleanPts.length - 1][1]
        ) < 0.01
      ) {
        cleanPts.pop();
      }
      if (cleanPts.length < 3) return;

      const shape = new THREE.Shape();
      shape.moveTo((cleanPts[0][0] + xOff) * scale, cleanPts[0][1] * scale);
      for (let i = 1; i < cleanPts.length; i++) {
        shape.lineTo((cleanPts[i][0] + xOff) * scale, cleanPts[i][1] * scale);
      }
      shape.closePath();

      // Optional spar cutout hole (exact match with SVG/DXF export)
      if (hole && hole.percent > 0 && hole.percent < 100 && hole.diameter > 0) {
        const c = ribHoleCenter(rib.points, (rib.chord * hole.percent) / 100, hole.diameter / 2);
        if (c) {
          const holePath = new THREE.Path();
          holePath.absarc(
            (c[0] + xOff) * scale,
            c[1] * scale,
            (hole.diameter / 2) * scale,
            0,
            Math.PI * 2,
            true
          );
          shape.holes.push(holePath);
          if (idx === 0 || idx === ribs.length - 1) {
            sparPoints.push(
              new THREE.Vector3((c[0] + xOff) * scale, c[1] * scale, (rib.station - zCenter) * scale)
            );
          }
        }
      }

      const depth = ribThicknessMm * scale;
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: false,
        curveSegments: 16,
      });
      geo.translate(0, 0, -depth / 2);

      const mesh = new THREE.Mesh(geo, ribMat);
      mesh.position.z = (rib.station - zCenter) * scale;
      group.add(mesh);

      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 38), edgeMat);
      edges.position.z = mesh.position.z;
      group.add(edges);
    });

    // Carbon-fiber spar tube running through root-to-tip spar holes
    if (hole && sparPoints.length === 2) {
      const [p0, p1] = sparPoints;
      const dir = new THREE.Vector3().subVectors(p1, p0);
      const len = dir.length();
      if (len > 0.001) {
        const extra = 0.06;
        const sparGeo = new THREE.CylinderGeometry(
          (hole.diameter / 2) * scale * 0.96,
          (hole.diameter / 2) * scale * 0.96,
          len + extra,
          24
        );
        const sparMat = new THREE.MeshStandardMaterial({
          color: '#222831',
          roughness: 0.32,
          metalness: 0.65,
        });
        const sparMesh = new THREE.Mesh(sparGeo, sparMat);
        sparMesh.position.copy(p0).add(p1).multiplyScalar(0.5);
        sparMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
        group.add(sparMesh);
      }
    }

    // Leading edge & trailing edge longitudinal stringer guides
    const r0 = ribs[0];
    const rLast = ribs[ribs.length - 1];
    const xOff0 = getXOffset(r0.chord);
    const xOff1 = getXOffset(rLast.chord);
    const z0 = (r0.station - zCenter) * scale;
    const z1 = (rLast.station - zCenter) * scale;

    const findMinX = (pts: [number, number][]) => pts.reduce((a, b) => (b[0] < a[0] ? b : a));
    const findMaxX = (pts: [number, number][]) => pts.reduce((a, b) => (b[0] > a[0] ? b : a));
    const le0 = findMinX(r0.points);
    const le1 = findMinX(rLast.points);
    const te0 = findMaxX(r0.points);
    const te1 = findMaxX(rLast.points);

    const railGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3((le0[0] + xOff0) * scale, le0[1] * scale, z0),
      new THREE.Vector3((le1[0] + xOff1) * scale, le1[1] * scale, z1),
      new THREE.Vector3((te0[0] + xOff0) * scale, te0[1] * scale, z0),
      new THREE.Vector3((te1[0] + xOff1) * scale, te1[1] * scale, z1),
    ]);
    const railMat = new THREE.LineBasicMaterial({
      color: '#8a531e',
      transparent: true,
      opacity: 0.72,
    });
    group.add(new THREE.LineSegments(railGeo, railMat));

    // Optional lofted aerodynamic skin shell between root and tip ribs
    if (skin !== 'skeleton' && r0.points.length === rLast.points.length && r0.points.length > 3) {
      const n = r0.points.length;
      const positions: number[] = [];
      for (let i = 0; i < n - 1; i++) {
        const a0 = r0.points[i];
        const a1 = r0.points[i + 1];
        const b0 = rLast.points[i];
        const b1 = rLast.points[i + 1];

        const ax0 = (a0[0] + xOff0) * scale;
        const ay0 = a0[1] * scale;
        const ax1 = (a1[0] + xOff0) * scale;
        const ay1 = a1[1] * scale;
        const bx0 = (b0[0] + xOff1) * scale;
        const by0 = b0[1] * scale;
        const bx1 = (b1[0] + xOff1) * scale;
        const by1 = b1[1] * scale;

        positions.push(
          ax0, ay0, z0,
          bx0, by0, z1,
          ax1, ay1, z0,
          ax1, ay1, z0,
          bx0, by0, z1,
          bx1, by1, z1
        );
      }
      const skinGeo = new THREE.BufferGeometry();
      skinGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      skinGeo.computeVertexNormals();
      const skinMat =
        skin === 'wireframe'
          ? new THREE.MeshBasicMaterial({
              color: '#3a2614',
              wireframe: true,
              transparent: true,
              opacity: 0.36,
            })
          : new THREE.MeshStandardMaterial({
              color: '#8a531e',
              transparent: true,
              opacity: 0.16,
              roughness: 0.32,
              metalness: 0.06,
              side: THREE.DoubleSide,
              depthWrite: false,
            });
      group.add(new THREE.Mesh(skinGeo, skinMat));
    }
  }, [ribs, align, skin, hole?.percent, hole?.diameter]);

  function flyTo(pos: [number, number, number]) {
    sceneRefs.current.camTargetPos = new THREE.Vector3(...pos);
  }

  if (webglError) {
    return <p className="tool-error">当前浏览器无法启动 WebGL 3D 骨架预览，可切回 2D 翼型剖面继续导出。</p>;
  }

  return (
    <div className="wing-3d-shell">
      <div
        ref={mountRef}
        className="wing-3d-canvas"
        role="img"
        aria-label={`${name} 半翼 3D 翼肋骨架预览`}
      />
      <div className="wing-3d-toolbar">
        <div className="wing-3d-group" role="group" aria-label="翼肋排列基准">
          <button type="button" className={align === 'quarter' ? 'is-active' : ''} onClick={() => setAlign('quarter')}>
            25% 弦线对齐
          </button>
          <button type="button" className={align === 'le' ? 'is-active' : ''} onClick={() => setAlign('le')}>
            前缘平直
          </button>
          <button type="button" className={align === 'te' ? 'is-active' : ''} onClick={() => setAlign('te')}>
            后缘平直
          </button>
        </div>
        <div className="wing-3d-group" role="group" aria-label="蒙皮显示">
          <button type="button" className={skin === 'translucent' ? 'is-active' : ''} onClick={() => setSkin('translucent')}>
            半透明蒙皮
          </button>
          <button type="button" className={skin === 'skeleton' ? 'is-active' : ''} onClick={() => setSkin('skeleton')}>
            纯骨架
          </button>
          <button type="button" className={skin === 'wireframe' ? 'is-active' : ''} onClick={() => setSkin('wireframe')}>
            线框
          </button>
        </div>
        <div className="wing-3d-group" role="group" aria-label="3D 视角预设">
          {CAMERA_PRESETS.map(p => (
            <button key={p.id} type="button" onClick={() => flyTo(p.pos)}>
              {p.label}
            </button>
          ))}
          <button type="button" aria-label="重置 3D 视角" onClick={() => flyTo(CAMERA_PRESETS[0].pos)}>
            <RotateCcw size={13} />
          </button>
        </div>
      </div>
      <div className="foil-meta">
        <span>
          {name} · {ribs.length} 片肋片 · 半展 {ribs[ribs.length - 1]?.station.toFixed(0)} mm
        </span>
        <span>{hole ? `碳管主梁 ${hole.percent}% 弦长 / Ø${hole.diameter} mm` : '勾选下方主梁孔可预览碳管穿梁'}</span>
      </div>
    </div>
  );
}

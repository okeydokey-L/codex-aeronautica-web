import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RotateCcw, Wind } from 'lucide-react';
import { naca4 } from './foil-math';

interface WingDesign3DProps {
  spanMm: number;
  rootMm: number;
  tipMm: number;
  macMm: number;
  macYMm: number;
  profileId: string;
  cruiseSpeedMs: number;
  stallSpeedMs: number;
  activeParam: 'span' | 'root' | 'tip' | 'area' | null;
  customPoints?: [number, number][];
}

const CAM_VIEWS: { id: string; label: string; pos: [number, number, number] }[] = [
  { id: 'iso', label: '3/4 轴测', pos: [1.55, 0.92, 1.55] },
  { id: 'top', label: '俯视平面', pos: [0.0, 2.35, 0.02] },
  { id: 'front', label: '前视上反', pos: [0.0, 0.25, 2.15] },
];

function buildProfile2D(profileId: string, customPoints?: [number, number][]): [number, number][] {
  if (customPoints && customPoints.length >= 10) {
    const step = Math.max(1, Math.floor(customPoints.length / 40));
    const out: [number, number][] = [];
    for (let i = 0; i < customPoints.length; i += step) out.push(customPoints[i]);
    if (out[out.length - 1] !== customPoints[customPoints.length - 1]) {
      out.push(customPoints[customPoints.length - 1]);
    }
    return out;
  }
  if (profileId === 'kt-kfm2') {
    // Authentic KFm2 stepped airfoil (flat bottom, 50% chord upper step)
    return [
      [1, 0],
      [0.52, 0.032],
      [0.50, 0.068],
      [0.08, 0.068],
      [0.0, 0.032],
      [0.02, 0.0],
      [1, 0],
    ];
  }
  const code =
    profileId === 'aerobatic-sym'
      ? '0012'
      : profileId === 'glider-sd7037'
        ? '3410'
        : profileId === 'flying-wing'
          ? '2309'
          : '2412';
  const pts = naca4(code);
  // Downsample to ~36 points for crisp 60fps lofting
  const step = Math.max(1, Math.floor(pts.length / 36));
  const out: [number, number][] = [];
  for (let i = 0; i < pts.length; i += step) out.push(pts[i]);
  if (out[out.length - 1] !== pts[pts.length - 1]) out.push(pts[pts.length - 1]);
  return out;
}

function buildLoftedHalfWing(
  profile: [number, number][],
  halfSpan: number,
  rootC: number,
  tipC: number,
  sweepZ: number,
  dihedralY: number,
  side: 1 | -1
): THREE.BufferGeometry {
  const stations = 8;
  const ringLen = profile.length;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s <= stations; s++) {
    const f = s / stations;
    const x = side * f * halfSpan;
    const c = rootC + (tipC - rootC) * f;
    // Align 25% chord with sweep offset
    const zLead = -0.25 * c + f * sweepZ;
    const yBase = f * dihedralY;
    for (let j = 0; j < ringLen; j++) {
      const [px, py] = profile[j];
      positions.push(x, yBase + py * c, zLead + px * c);
    }
  }

  for (let s = 0; s < stations; s++) {
    const rowA = s * ringLen;
    const rowB = (s + 1) * ringLen;
    for (let j = 0; j < ringLen - 1; j++) {
      const a = rowA + j;
      const b = rowA + j + 1;
      const c = rowB + j;
      const d = rowB + j + 1;
      if (side === 1) {
        indices.push(a, c, b, b, c, d);
      } else {
        indices.push(a, b, c, b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function disposeGroup(group: THREE.Group) {
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    child.traverse(obj => {
      const m = obj as THREE.Mesh | THREE.Line | THREE.LineSegments;
      if ('geometry' in m && m.geometry) m.geometry.dispose();
      if ('material' in m && m.material) {
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach(mt => mt.dispose());
      }
    });
  }
}

export default function WingDesign3D({
  spanMm,
  rootMm,
  tipMm,
  macMm,
  macYMm,
  profileId,
  cruiseSpeedMs,
  stallSpeedMs,
  activeParam,
  customPoints,
}: WingDesign3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [showFlow, setShowFlow] = useState(true);
  const [webglError, setWebglError] = useState(false);

  const refs = useRef<{
    wingGroup?: THREE.Group;
    flowGroup?: THREE.Group;
    camera?: THREE.PerspectiveCamera;
    controls?: OrbitControls;
    camTarget?: THREE.Vector3 | null;
    speedRef: number;
    flowVisible: boolean;
  }>({ speedRef: cruiseSpeedMs, flowVisible: true });

  refs.current.speedRef = cruiseSpeedMs;
  refs.current.flowVisible = showFlow;

  // Persistent WebGL studio scene
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#ecdfc1');

    const camera = new THREE.PerspectiveCamera(35, el.clientWidth / Math.max(1, el.clientHeight), 0.05, 40);
    camera.position.set(...CAM_VIEWS[0].pos);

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
    renderer.toneMappingExposure = 1.08;
    el.innerHTML = '';
    el.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight('#fffbf0', '#b99f77', 1.4));
    const key = new THREE.DirectionalLight('#fffcf4', 1.55);
    key.position.set(2.4, 4.0, 2.8);
    scene.add(key);
    const rim = new THREE.DirectionalLight('#c99a5e', 0.8);
    rim.position.set(-2.8, 1.4, -2.5);
    scene.add(rim);

    const grid = new THREE.GridHelper(3.4, 17, '#a9916d', '#d8c8a6');
    grid.position.y = -0.26;
    scene.add(grid);

    const wingGroup = new THREE.Group();
    const flowGroup = new THREE.Group();
    scene.add(wingGroup);
    scene.add(flowGroup);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 0.7;
    controls.maxDistance = 5.2;
    controls.target.set(0, 0.04, 0);

    const onStart = () => {
      refs.current.camTarget = null;
    };
    controls.addEventListener('start', onStart);

    refs.current.wingGroup = wingGroup;
    refs.current.flowGroup = flowGroup;
    refs.current.camera = camera;
    refs.current.controls = controls;

    let inView = true;
    const io = new IntersectionObserver(
      entries => {
        inView = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.05 }
    );
    io.observe(el);

    const ro = new ResizeObserver(() => {
      if (!el.clientWidth || !el.clientHeight) return;
      camera.aspect = el.clientWidth / el.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(el.clientWidth, el.clientHeight);
    });
    ro.observe(el);

    let raf = 0;
    let last = performance.now();
    const animate = (now: number) => {
      raf = requestAnimationFrame(animate);
      if (document.hidden || !inView) {
        last = now;
        return;
      }
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      if (refs.current.camTarget) {
        camera.position.lerp(refs.current.camTarget, Math.min(1, dt * 6));
        if (camera.position.distanceTo(refs.current.camTarget) < 0.015) {
          refs.current.camTarget = null;
        }
      }

      flowGroup.visible = refs.current.flowVisible;
      if (refs.current.flowVisible) {
        const flowRate = Math.max(0.6, Math.min(2.6, refs.current.speedRef / 10));
        flowGroup.children.forEach(obj => {
          const pts = obj.userData.phase as number | undefined;
          if (pts !== undefined) {
            obj.position.z += dt * flowRate * 1.15;
            if (obj.position.z > 0.95) obj.position.z = -0.95;
          }
        });
      }

      controls.update();
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      controls.removeEventListener('start', onStart);
      controls.dispose();
      disposeGroup(wingGroup);
      disposeGroup(flowGroup);
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, []);

  // Rebuild parametric 3D wing geometry whenever inputs change
  useEffect(() => {
    const wg = refs.current.wingGroup;
    const fg = refs.current.flowGroup;
    if (!wg || !fg) return;

    disposeGroup(wg);
    disposeGroup(fg);

    // Normalize wing span into ~2.1 scene units for optimal framing
    const scale = 2.1 / Math.max(300, spanMm);
    const halfSpan = (spanMm * 0.5) * scale;
    const rootC = Math.max(0.08, rootMm * scale);
    const tipC = Math.max(0.05, tipMm * scale);
    const macC = Math.max(0.06, macMm * scale);
    const macY = macYMm * scale;

    const isFlyingWing = profileId === 'flying-wing';
    const isGlider = profileId === 'glider-sd7037';
    const sweepZ = isFlyingWing ? halfSpan * 0.48 : 0;
    const dihedralY = isFlyingWing ? 0.02 : isGlider ? halfSpan * 0.095 : halfSpan * 0.06;

    const profile = buildProfile2D(profileId, customPoints);
    const wingMat = new THREE.MeshStandardMaterial({
      color: activeParam === 'area' ? '#d8a665' : profileId === 'kt-kfm2' ? '#f6eedc' : '#e5d4b2',
      roughness: 0.62,
      metalness: 0.06,
      side: THREE.DoubleSide,
    });
    const edgeMat = new THREE.LineBasicMaterial({ color: '#4d3722', transparent: true, opacity: 0.55 });

    for (const side of [1, -1] as const) {
      const geo = buildLoftedHalfWing(profile, halfSpan, rootC, tipC, sweepZ, dihedralY, side);
      const mesh = new THREE.Mesh(geo, wingMat);
      wg.add(mesh);

      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 22), edgeMat);
      wg.add(edges);

      // Tip winglets for flying wing
      if (isFlyingWing) {
        const wShape = new THREE.Shape();
        wShape.moveTo(0, 0);
        wShape.lineTo(tipC * 0.92, 0);
        wShape.lineTo(tipC * 0.85, tipC * 0.45);
        wShape.lineTo(tipC * 0.25, tipC * 0.45);
        wShape.closePath();
        const wGeo = new THREE.ExtrudeGeometry(wShape, { depth: 0.012, bevelEnabled: false });
        wGeo.rotateY(-Math.PI / 2);
        const wMesh = new THREE.Mesh(wGeo, new THREE.MeshStandardMaterial({ color: '#8a531e', roughness: 0.5 }));
        wMesh.position.set(side * (halfSpan + 0.004), dihedralY, -0.25 * tipC + sweepZ);
        wg.add(wMesh);
      }

      // Copper MAC chord projection bar on wing
      const macF = Math.min(1, macY / Math.max(0.01, halfSpan));
      const macZLead = -0.25 * macC + macF * sweepZ;
      const macYPos = macF * dihedralY + macC * 0.11;
      const macGeo = new THREE.BoxGeometry(0.014, 0.008, macC);
      const macMat = new THREE.MeshBasicMaterial({ color: '#8a531e' });
      const macBar = new THREE.Mesh(macGeo, macMat);
      macBar.position.set(side * macY, macYPos, macZLead + macC * 0.5);
      wg.add(macBar);
    }

    // Centerline fuselage & tail reference ghost (for conventional layouts)
    if (!isFlyingWing) {
      const fuseLen = Math.max(1.25, rootC * 3.8);
      const fuseGeo = new THREE.BoxGeometry(0.075, 0.085, fuseLen);
      const fuseMat = new THREE.MeshStandardMaterial({
        color: '#c9b38c',
        transparent: true,
        opacity: 0.42,
        roughness: 0.75,
      });
      const fuse = new THREE.Mesh(fuseGeo, fuseMat);
      fuse.position.set(0, -0.045, fuseLen * 0.22);
      wg.add(fuse);

      // Ghost horizontal tail
      const hTailGeo = new THREE.BoxGeometry(halfSpan * 0.62, 0.012, rootC * 0.52);
      const hTail = new THREE.Mesh(hTailGeo, fuseMat);
      hTail.position.set(0, 0.0, fuseLen * 0.64);
      wg.add(hTail);
    }

    // Highlight root or tip chord rib when actively editing
    if (activeParam === 'root' || activeParam === 'tip') {
      const hlMat = new THREE.MeshBasicMaterial({ color: '#a83c1e' });
      const xPos = activeParam === 'root' ? 0 : halfSpan;
      const cLen = activeParam === 'root' ? rootC : tipC;
      const zOff = activeParam === 'root' ? 0 : sweepZ;
      const yOff = activeParam === 'root' ? 0.06 : dihedralY + 0.05;
      const hlBar = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.012, cLen), hlMat);
      hlBar.position.set(xPos, yOff, zOff + cLen * 0.25);
      wg.add(hlBar);
    }

    // Aerodynamic Center (25% MAC) Lift Vector Arrow
    const liftDir = new THREE.Vector3(0, 1, 0);
    const liftArrow = new THREE.ArrowHelper(liftDir, new THREE.Vector3(0, 0.06, 0), 0.42, 0x8a531e, 0.09, 0.055);
    wg.add(liftArrow);

    // Animated airflow ribbons across span
    const dashGeo = new THREE.BoxGeometry(0.008, 0.006, 0.16);
    const dashMat = new THREE.MeshBasicMaterial({ color: '#5c7252', transparent: true, opacity: 0.55 });
    const lanes = [-0.88, -0.58, -0.28, 0.28, 0.58, 0.88];
    lanes.forEach((lf, li) => {
      for (let k = 0; k < 3; k++) {
        const dash = new THREE.Mesh(dashGeo, dashMat);
        const absF = Math.abs(lf);
        dash.position.set(lf * halfSpan, absF * dihedralY + 0.09, -0.95 + ((k * 0.65 + li * 0.19) % 1.9));
        dash.userData.phase = k;
        fg.add(dash);
      }
    });
  }, [spanMm, rootMm, tipMm, macMm, macYMm, profileId, activeParam, customPoints]);

  if (webglError) {
    return <p className="tool-note">当前浏览器不支持 WebGL 3D 渲染，可切换 2D 工程平面视图。</p>;
  }

  return (
    <div className="wing-3d-stage">
      <div className="wing-3d-toolbar">
        <div className="wing-3d-cams">
          {CAM_VIEWS.map(v => (
            <button
              key={v.id}
              type="button"
              onClick={() => {
                refs.current.camTarget = new THREE.Vector3(...v.pos);
              }}
            >
              {v.label}
            </button>
          ))}
        </div>
        <div className="wing-3d-cams">
          <button
            type="button"
            className={showFlow ? 'is-on' : ''}
            onClick={() => setShowFlow(v => !v)}
          >
            <Wind size={13} /> 巡航气流
          </button>
          <button
            type="button"
            aria-label="重置视角"
            onClick={() => {
              refs.current.camTarget = new THREE.Vector3(...CAM_VIEWS[0].pos);
            }}
          >
            <RotateCcw size={13} />
          </button>
        </div>
      </div>

      <div ref={mountRef} className="wing-3d-canvas" role="img" aria-label="实时参数化 3D 机翼与气动中心模型" />

      <div className="wing-3d-legend">
        <span>铜色条：MAC ({Math.round(macMm)} mm)</span>
        <span>箭头：25% MAC 升力中心</span>
        <span>失速 {stallSpeedMs.toFixed(1)} → 巡航 {cruiseSpeedMs.toFixed(1)} m/s · 拖拽 360° 旋转</span>
      </div>
    </div>
  );
}

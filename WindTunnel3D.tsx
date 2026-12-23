import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Pause, Play, RotateCcw, RotateCw, Upload, Wind } from 'lucide-react';
import { AIRCRAFT_CATALOG, getAircraftSpec, loadAircraftId, saveAircraftId } from './aircraft-catalog';
import type { AircraftId } from './aircraft-catalog';
import { buildCustomAeroInputs, computeLowReAero, measureGlbGeometry } from './aero-model';
import type { AeroInputs, AirfoilProfileKind, MeasuredGlbGeometry } from './aero-model';
import { CUSTOM_TUNNEL_EVENT, loadCustomTunnelFoil } from './tool-utils';
import type { CustomTunnelFoilPayload } from './tool-utils';

const TUNNEL_VIEWS: { id: string; label: string; pos: [number, number, number]; target: [number, number, number] }[] = [
  { id: 'iso', label: '3/4 流场', pos: [1.85, 0.82, 1.45], target: [0, 0.04, -0.18] },
  { id: 'side', label: '侧视剖面', pos: [2.25, 0.14, -0.12], target: [0, 0.04, -0.15] },
  { id: 'vortex', label: '翼尖涡后视', pos: [0.55, 0.42, -2.35], target: [0, 0.04, -0.10] },
  { id: 'top', label: '俯视展向', pos: [0.02, 2.55, -0.15], target: [0, 0, -0.15] },
];

type FlowVisualMode = 'sheet' | 'lines';

interface SmokeSheetLayer {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  yOffset: number;
  baseOpacity: number;
  nx: number;
  nz: number;
}

interface StreamlineDef {
  line: THREE.Line;
  x0: number;
  y0: number;
  phase: number;
}

interface VortexTubeDef {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  side: 1 | -1;
  nRadial: number;
  nAxial: number;
}

/**
 * Procedurally lofts a 3D tapered wind-tunnel wing model directly from the user's
 * sculpted 2D airfoil contour so custom dragged wings can be tested inside the 3D flow field.
 */
function buildCustomFoilTunnelGroup(foil: CustomTunnelFoilPayload): {
  group: THREE.Group;
  displaySpanM: number;
  dispose: () => void;
} {
  const group = new THREE.Group();
  const rawSpanM = Math.max(0.4, Math.min(3.2, foil.spanMm / 1000));
  const displayScale = rawSpanM > 1.52 ? 1.50 / rawSpanM : rawSpanM < 0.85 ? 0.95 / rawSpanM : 1.0;
  const displaySpanM = rawSpanM * displayScale;
  const halfSpan = displaySpanM * 0.5;
  const rootChord = Math.max(0.08, Math.min(0.42, (foil.rootMm / 1000) * displayScale));
  const tipChord = Math.max(0.05, Math.min(0.38, (foil.tipMm / 1000) * displayScale));
  const dihedralH = 0.028 * halfSpan;

  const pts = foil.points;
  const nPts = pts.length;
  const spanSteps = 24;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let ispan = 0; ispan <= spanSteps; ispan++) {
    const s = -1 + (2 * ispan) / spanSteps;
    const absS = Math.abs(s);
    const x = s * halfSpan;
    const chord = rootChord + (tipChord - rootChord) * absS;
    const dihY = absS * dihedralH;
    const u = ispan / spanSteps;
    for (let ip = 0; ip < nPts; ip++) {
      const [fx, fy] = pts[ip];
      // +Z faces upstream wind: fx=0 is leading edge (+0.25*c), fx=1 is trailing edge (-0.75*c)
      const z = (0.25 - fx) * chord;
      const y = fy * chord + dihY;
      positions.push(x, y, z);
      uvs.push(u, ip / Math.max(1, nPts - 1));
    }
  }

  for (let ispan = 0; ispan < spanSteps; ispan++) {
    for (let ip = 0; ip < nPts; ip++) {
      const nextIp = (ip + 1) % nPts;
      const a = ispan * nPts + ip;
      const b = ispan * nPts + nextIp;
      const c = (ispan + 1) * nPts + ip;
      const d = (ispan + 1) * nPts + nextIp;
      indices.push(a, c, d, a, d, b);
    }
  }

  const wingGeom = new THREE.BufferGeometry();
  wingGeom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  wingGeom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  wingGeom.setIndex(indices);
  wingGeom.computeVertexNormals();

  const wingMat = new THREE.MeshStandardMaterial({
    color: '#e6d8bd',
    roughness: 0.42,
    metalness: 0.06,
    side: THREE.DoubleSide,
  });
  const wingMesh = new THREE.Mesh(wingGeom, wingMat);
  group.add(wingMesh);

  // Wingtip end-caps
  const tipShape = new THREE.Shape();
  pts.forEach(([fx, fy], idx) => {
    const zCoord = (0.25 - fx) * tipChord;
    const yCoord = fy * tipChord;
    if (idx === 0) tipShape.moveTo(zCoord, yCoord);
    else tipShape.lineTo(zCoord, yCoord);
  });
  tipShape.closePath();
  const capGeom = new THREE.ShapeGeometry(tipShape);
  capGeom.rotateY(-Math.PI / 2);
  const capMat = new THREE.MeshStandardMaterial({
    color: '#b47b40',
    roughness: 0.45,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const leftCap = new THREE.Mesh(capGeom, capMat);
  leftCap.position.set(-halfSpan, dihedralH, 0);
  const rightCap = new THREE.Mesh(capGeom, capMat);
  rightCap.position.set(halfSpan, dihedralH, 0);
  group.add(leftCap, rightCap);

  // Subtle walnut rib station traces so the custom airfoil camber stays legible in 3D smoke
  const ribMat = new THREE.LineBasicMaterial({ color: '#8a531e', transparent: true, opacity: 0.72 });
  const ribGeoms: THREE.BufferGeometry[] = [];
  for (const s of [-0.99, -0.66, -0.33, 0, 0.33, 0.66, 0.99]) {
    const absS = Math.abs(s);
    const chord = rootChord + (tipChord - rootChord) * absS;
    const dihY = absS * dihedralH;
    const rx = s * halfSpan;
    const rPts = pts.map(([fx, fy]) => new THREE.Vector3(rx, fy * chord + dihY, (0.25 - fx) * chord));
    const rg = new THREE.BufferGeometry().setFromPoints(rPts);
    ribGeoms.push(rg);
    group.add(new THREE.LineLoop(rg, ribMat));
  }

  // Carbon wind-tunnel sting mount collar under quarter-chord
  const collarGeom = new THREE.CylinderGeometry(0.014, 0.018, 0.14, 16);
  collarGeom.rotateX(Math.PI / 2);
  const collarMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.75, roughness: 0.3 });
  group.add(new THREE.Mesh(collarGeom, collarMat));

  return {
    group,
    displaySpanM,
    dispose: () => {
      wingGeom.dispose();
      wingMat.dispose();
      capGeom.dispose();
      capMat.dispose();
      ribMat.dispose();
      ribGeoms.forEach(g => g.dispose());
      collarGeom.dispose();
      collarMat.dispose();
    },
  };
}

/**
 * Continuous full-span 3D volumetric smoke curtain mesh with scrolling mist shader.
 * Stacking 9 finely-spaced layers fills the wind tunnel seamlessly from side & 3/4 views.
 */
function createSmokeSheetLayer(nx: number, nz: number, yOffset: number, baseOpacity: number): SmokeSheetLayer {
  const vertCount = nx * nz;
  const positions = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  for (let iz = 0; iz < nz; iz++) {
    const v = iz / (nz - 1);
    for (let ix = 0; ix < nx; ix++) {
      const u = ix / (nx - 1);
      const idx = iz * nx + ix;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
      if (ix < nx - 1 && iz < nz - 1) {
        const a = idx;
        const b = idx + 1;
        const c = idx + nx;
        const d = idx + nx + 1;
        indices.push(a, b, d, a, d, c);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uBaseOpacity: { value: baseOpacity },
      uSeparation: { value: 0 },
      uLayerSeed: { value: yOffset * 23.7 + 4.1 },
    },
    vertexColors: true,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vColor;
      void main() {
        vUv = uv;
        vColor = color;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uBaseOpacity;
      uniform float uSeparation;
      uniform float uLayerSeed;
      varying vec2 vUv;
      varying vec3 vColor;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float val = 0.0;
        float amp = 0.55;
        for (int i = 0; i < 4; i++) {
          val += amp * noise(p);
          p = p * 2.04 + vec2(13.7, 7.3);
          amp *= 0.5;
        }
        return val;
      }

      void main() {
        float spanFade = smoothstep(0.0, 0.18, vUv.x) * (1.0 - smoothstep(0.82, 1.0, vUv.x));
        float flowFade = smoothstep(0.0, 0.09, vUv.y) * (1.0 - smoothstep(0.70, 1.0, vUv.y));

        float wakeMask = smoothstep(0.36, 0.85, vUv.y);
        vec2 flowUv = vec2(vUv.x * 4.8 + uLayerSeed, vUv.y * 3.2 - uTime * 1.45);
        float mistBase = fbm(flowUv);

        vec2 streakUv = vec2(vUv.x * 14.0 + mistBase * (0.48 + 1.4 * uSeparation * wakeMask), vUv.y * 2.3 - uTime * 2.1);
        float streaks = fbm(streakUv);

        vec2 eddyUv = vec2(vUv.x * 9.0 + uLayerSeed, vUv.y * 7.2 - uTime * 2.75);
        float eddy = fbm(eddyUv);

        float density = mix(0.46 + 0.54 * mistBase, 0.28 + 0.72 * streaks, 0.42);
        density = mix(density, 0.36 + 0.82 * eddy, uSeparation * wakeMask * 0.65);

        // Soft laser-sheet glow over the wing crest
        float crestGlow = 1.0 + 0.26 * exp(-pow((vUv.y - 0.41) / 0.16, 2.0));
        float alpha = spanFade * flowFade * density * uBaseOpacity * crestGlow;

        gl_FragColor = vec4(vColor * (0.82 + 0.34 * density), clamp(alpha, 0.0, 0.42));
        #include <colorspace_fragment>
      }
    `,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return { mesh, yOffset, baseOpacity, nx, nz };
}

/**
 * Volumetric misty wingtip vortex tube that originates smoothly from under the wingtip,
 * rolls up over the tip edge, and expands/dissipates downstream as soft swirling mist
 * (replacing hard glowing wire spirals).
 */
function createVortexMistTube(side: 1 | -1, nRadial = 20, nAxial = 56): VortexTubeDef {
  const cols = nRadial + 1; // duplicate seam column for seamless wrap UVs
  const vertCount = cols * nAxial;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  for (let iz = 0; iz < nAxial; iz++) {
    const v = iz / (nAxial - 1);
    for (let ir = 0; ir < cols; ir++) {
      const u = ir / nRadial;
      const idx = iz * cols + ir;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
      if (ir < nRadial && iz < nAxial - 1) {
        const a = idx;
        const b = idx + 1;
        const c = idx + cols;
        const d = idx + cols + 1;
        indices.push(a, b, d, a, d, c);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3).setUsage(THREE.DynamicDrawUsage));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uStrength: { value: 0.5 },
      uSide: { value: side },
      uColor: { value: new THREE.Color('#a8e6f2') },
    },
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormalView = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uStrength;
      uniform float uSide;
      uniform vec3 uColor;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        // Soft cylindrical falloff so the vortex has fuzzy mist edges (stronger in core, zero hard rim)
        float ndotv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
        float coreSoft = pow(ndotv, 1.35);

        // Smooth fade-in starting right at the wingtip roll-up (v=0..0.14) and gradual dissipation downstream
        float enterFade = smoothstep(0.0, 0.16, vUv.y);
        float exitFade = 1.0 - smoothstep(0.45, 1.0, vUv.y);

        // Twisting misty spiral bands embedded softly inside the smoke core
        float twistAngle = vUv.x * 6.2831853 + uSide * (vUv.y * 14.0 - uTime * 7.2);
        float spiralBand = 0.55 + 0.45 * sin(twistAngle * 2.0);
        float wisp = noise(vec2(vUv.x * 6.0 + uSide * vUv.y * 5.0, vUv.y * 9.0 - uTime * 2.6));

        float mist = (0.38 + 0.62 * spiralBand * (0.55 + 0.45 * wisp));
        float alpha = coreSoft * enterFade * exitFade * mist * clamp(uStrength * 0.34, 0.0, 0.38);

        gl_FragColor = vec4(uColor * (0.85 + 0.3 * spiralBand), alpha);
        #include <colorspace_fragment>
      }
    `,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return { mesh, side, nRadial, nAxial };
}

export default function WindTunnel3D({
  active = true,
  aoa,
  speed,
  running,
  showVectors,
  onAoaChange,
  onSpeedChange,
  onRunningChange,
  onShowVectorsChange,
  onReset,
}: {
  active?: boolean;
  aoa: number;
  speed: number;
  running: boolean;
  showVectors: boolean;
  onAoaChange: (v: number) => void;
  onSpeedChange: (v: number) => void;
  onRunningChange: (v: boolean) => void;
  onShowVectorsChange: (v: boolean) => void;
  onReset: () => void;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [aircraftId, setAircraftId] = useState<AircraftId>(() => loadAircraftId());
  const [customFoil, setCustomFoil] = useState<CustomTunnelFoilPayload | null>(
    () => loadCustomTunnelFoil()?.payload ?? null
  );
  const [useCustomSculptedFoil, setUseCustomSculptedFoil] = useState<boolean>(
    () => loadCustomTunnelFoil()?.fromSession ?? false
  );
  const [customModelUrl, setCustomModelUrl] = useState<string | null>(null);
  const [customModelName, setCustomModelName] = useState<string>('');
  const [measuredGeom, setMeasuredGeom] = useState<MeasuredGlbGeometry | null>(null);
  const [customYawDeg, setCustomYawDeg] = useState<number>(0);
  const [customUpAxis, setCustomUpAxis] = useState<'y' | 'z'>('y');
  const [customFoilKind, setCustomFoilKind] = useState<AirfoilProfileKind>('auto');
  const [customMassInput, setCustomMassInput] = useState<string>('');
  const [flowVisual, setFlowVisual] = useState<FlowVisualMode>('sheet');
  const [showVortex, setShowVortex] = useState(true);
  const [spinProp, setSpinProp] = useState(true);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    const onCustomFoil = (e: Event) => {
      const detail = (e as CustomEvent<CustomTunnelFoilPayload>).detail;
      if (detail) {
        setCustomFoil(detail);
        setUseCustomSculptedFoil(true);
        setCustomModelUrl(prev => {
          if (prev) URL.revokeObjectURL(prev);
          return null;
        });
        setCustomModelName('');
        setMeasuredGeom(null);
      }
    };
    window.addEventListener(CUSTOM_TUNNEL_EVENT, onCustomFoil);
    return () => window.removeEventListener(CUSTOM_TUNNEL_EVENT, onCustomFoil);
  }, []);

  const spec = getAircraftSpec(aircraftId);

  const parsedCustomMass = customMassInput.trim() !== '' && Number.isFinite(+customMassInput) && +customMassInput >= 50
    ? +customMassInput
    : null;

  const aeroInputs: AeroInputs = useMemo(() => {
    if (customModelUrl && measuredGeom) {
      return buildCustomAeroInputs(measuredGeom, customFoilKind, parsedCustomMass);
    }
    if (useCustomSculptedFoil && customFoil) {
      const meanChordM = Math.max(0.06, (customFoil.rootMm + customFoil.tipMm) * 0.5 / 1000);
      return {
        spanM: Math.max(0.4, customFoil.spanMm / 1000),
        wingAreaM2: Math.max(0.04, customFoil.areaDm2 / 100),
        meanChordM,
        stallDeg: customFoil.stallDeg,
        zeroLiftDeg: customFoil.zeroLiftDeg,
        cd0: customFoil.cd0,
        oswaldE: customFoil.oswaldE,
        sweepDeg: 2,
        a2dPerRad: 5.95,
        clMaxRef: customFoil.clMaxRef,
        stallSoftness: 0.34,
        typicalMassG: Math.max(80, customFoil.massG),
      };
    }
    return {
      spanM: spec.spanMm / 1000,
      wingAreaM2: spec.wingAreaM2,
      meanChordM: spec.meanChordM,
      stallDeg: spec.stallDeg,
      zeroLiftDeg: spec.zeroLiftDeg,
      cd0: spec.cd0,
      oswaldE: spec.oswaldE,
      sweepDeg: spec.sweepDeg,
      a2dPerRad: spec.a2dPerRad,
      clMaxRef: spec.clMaxRef,
      stallSoftness: spec.stallSoftness,
      typicalMassG: spec.typicalMassG,
    };
  }, [customModelUrl, measuredGeom, customFoilKind, parsedCustomMass, useCustomSculptedFoil, customFoil, spec]);

  const aero = useMemo(() => computeLowReAero(aoa, speed, aeroInputs), [aoa, speed, aeroInputs]);

  const customDisplaySpanM = useMemo(() => {
    if (!customFoil) return 1.2;
    const raw = Math.max(0.4, Math.min(3.2, customFoil.spanMm / 1000));
    const s = raw > 1.52 ? 1.50 / raw : raw < 0.85 ? 0.95 / raw : 1.0;
    return raw * s;
  }, [customFoil]);

  const effectiveSpanM =
    customModelUrl && measuredGeom
      ? measuredGeom.spanM
      : useCustomSculptedFoil && customFoil
        ? customDisplaySpanM
        : spec.spanMm / 1000;
  const effectiveWingY =
    customModelUrl && measuredGeom
      ? measuredGeom.wingY
      : useCustomSculptedFoil && customFoil
        ? 0.01
        : spec.wingY;

  const stateRef = useRef({
    aoa,
    speed,
    running,
    showVectors,
    showVortex,
    flowVisual,
    spinProp,
    aero,
    spec,
    effectiveSpanM,
    effectiveWingY,
  });
  stateRef.current = {
    aoa,
    speed,
    running,
    showVectors,
    showVortex,
    flowVisual,
    spinProp,
    aero,
    spec,
    effectiveSpanM,
    effectiveWingY,
  };

  const sceneRefs = useRef<{
    camera?: THREE.PerspectiveCamera;
    controls?: OrbitControls;
    aircraftPivot?: THREE.Group;
    orientWrapper?: THREE.Group | null;
    customRawRoot?: THREE.Object3D | null;
    propNode?: THREE.Object3D | null;
    liftArrow?: THREE.ArrowHelper;
    dragArrow?: THREE.ArrowHelper;
  }>({});

  function applyCustomOrientationAndMeasure(yawDeg: number, upAxis: 'y' | 'z') {
    const wrapper = sceneRefs.current.orientWrapper;
    const rawRoot = sceneRefs.current.customRawRoot;
    if (!wrapper || !rawRoot) return;

    // Reset display scale/offset before measuring real physical dimensions & 3D airfoil slice
    wrapper.scale.setScalar(1);
    wrapper.position.set(0, 0, 0);
    wrapper.rotation.set(0, 0, 0);
    rawRoot.position.set(0, 0, 0);
    rawRoot.scale.setScalar(1);
    rawRoot.rotation.set(upAxis === 'z' ? -Math.PI / 2 : 0, (yawDeg * Math.PI) / 180, 0);
    wrapper.updateMatrixWorld(true);

    const measured = measureGlbGeometry(wrapper);
    setMeasuredGeom(measured);
    setCustomMassInput(prev => (prev.trim() === '' ? String(measured.typicalMassG) : prev));

    // Normalize display scale to fit the wind tunnel chamber cleanly
    const box = new THREE.Box3().setFromObject(wrapper);
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const displayScale = 1.35 / maxDim;
    wrapper.scale.setScalar(displayScale);
    const center = box.getCenter(new THREE.Vector3()).multiplyScalar(displayScale);
    wrapper.position.sub(center);
  }

  // Re-orient & re-slice live whenever user adjusts yaw or upAxis on an imported GLB
  useEffect(() => {
    if (customModelUrl && sceneRefs.current.customRawRoot) {
      applyCustomOrientationAndMeasure(customYawDeg, customUpAxis);
    }
  }, [customYawDeg, customUpAxis, customModelUrl]);

  function selectAircraft(value: string) {
    if (customModelUrl) {
      URL.revokeObjectURL(customModelUrl);
      setCustomModelUrl(null);
      setCustomModelName('');
      setMeasuredGeom(null);
      setCustomMassInput('');
      setCustomYawDeg(0);
      setCustomUpAxis('y');
      setCustomFoilKind('auto');
    }
    if (value === '__custom_foil__' && customFoil) {
      setUseCustomSculptedFoil(true);
      return;
    }
    setUseCustomSculptedFoil(false);
    const id = value as AircraftId;
    setAircraftId(id);
    saveAircraftId(id);
  }

  function handleCustomGlb(file: File | undefined) {
    if (!file) return;
    if (!/\.(glb|gltf)$/i.test(file.name)) {
      setLoadError('当前浏览器 3D 风洞支持直接导入 .glb / .gltf 模型（.3mf 请先转换）。');
      return;
    }
    setUseCustomSculptedFoil(false);
    if (customModelUrl) URL.revokeObjectURL(customModelUrl);
    const url = URL.createObjectURL(file);
    setCustomModelUrl(url);
    setCustomModelName(file.name);
    setMeasuredGeom(null);
    setCustomMassInput('');
    setCustomYawDeg(0);
    setCustomUpAxis('y');
    setCustomFoilKind('auto');
    setLoadError('');
  }

  useEffect(() => {
    return () => {
      if (customModelUrl) URL.revokeObjectURL(customModelUrl);
    };
  }, [customModelUrl]);

  // Build & animate Three.js 3D Wind Tunnel
  useEffect(() => {
    if (!active) return;
    const el = mountRef.current;
    if (!el) return;

    const currentSpec = getAircraftSpec(aircraftId);
    const modelUrl = customModelUrl ?? currentSpec.modelUrl;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#14110e');
    scene.fog = new THREE.Fog('#14110e', 4.6, 9.8);

    const camera = new THREE.PerspectiveCamera(38, el.clientWidth / Math.max(1, el.clientHeight), 0.08, 60);
    camera.position.set(...TUNNEL_VIEWS[0].pos);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(el.clientWidth, el.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    el.innerHTML = '';
    el.appendChild(renderer.domElement);

    // Warm optical smoke-tunnel tungsten + rim lighting
    scene.add(new THREE.HemisphereLight('#f3e7d0', '#1c1610', 0.98));
    const key = new THREE.DirectionalLight('#fff8eb', 1.65);
    key.position.set(2.8, 4.6, 3.2);
    scene.add(key);
    const rim = new THREE.DirectionalLight('#d4a056', 0.85);
    rim.position.set(-3.2, 2.2, -3.5);
    scene.add(rim);
    const opticalFill = new THREE.DirectionalLight('#7ec8d9', 0.42);
    opticalFill.position.set(0, -1.8, 2.5);
    scene.add(opticalFill);

    // 1. WIND TUNNEL TEST CHAMBER (oxidized brass & walnut optical test section)
    const chamberW = 2.4;
    const chamberH = 1.15;
    const chamberL = 3.6;
    const chamberBox = new THREE.BoxGeometry(chamberW, chamberH, chamberL);
    const chamberEdges = new THREE.EdgesGeometry(chamberBox);
    const chamberLine = new THREE.LineSegments(
      chamberEdges,
      new THREE.LineBasicMaterial({ color: '#634d34', transparent: true, opacity: 0.62 })
    );
    chamberLine.position.set(0, 0.05, -0.35);
    scene.add(chamberLine);

    const nozzleGrid = new THREE.GridHelper(chamberW, 12, '#b88b4a', '#35291c');
    nozzleGrid.rotation.x = Math.PI / 2;
    nozzleGrid.scale.set(1, 1, chamberH / chamberW);
    nozzleGrid.position.set(0, 0.05, 1.45);
    scene.add(nozzleGrid);

    const floorGrid = new THREE.GridHelper(3.4, 17, '#2f251a', '#1e1811');
    floorGrid.position.set(0, -0.52, -0.15);
    scene.add(floorGrid);

    const stingMat = new THREE.MeshStandardMaterial({ color: '#5c5044', metalness: 0.72, roughness: 0.32 });
    const stingPylon = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.022, 0.50, 14), stingMat);
    stingPylon.position.set(0, -0.27, 0);
    scene.add(stingPylon);
    const stingBase = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.024, 24), stingMat);
    stingBase.position.set(0, -0.51, 0);
    scene.add(stingBase);

    // 2. AIRCRAFT PIVOT GROUP
    const aircraftPivot = new THREE.Group();
    scene.add(aircraftPivot);
    sceneRefs.current.aircraftPivot = aircraftPivot;
    sceneRefs.current.orientWrapper = null;
    sceneRefs.current.customRawRoot = null;
    sceneRefs.current.propNode = null;

    const loader = new GLTFLoader();
    let disposed = false;
    let disposeCustomWing: (() => void) | null = null;

    if (useCustomSculptedFoil && customFoil && !customModelUrl) {
      const built = buildCustomFoilTunnelGroup(customFoil);
      aircraftPivot.add(built.group);
      disposeCustomWing = built.dispose;
      setLoadError('');
    } else {
      loader.load(
        modelUrl,
        gltf => {
          if (disposed) return;
          const root = gltf.scene;
          root.traverse(obj => {
            if (obj.name === 'propeller') {
              sceneRefs.current.propNode = obj;
            }
          });
          if (customModelUrl) {
            const orientWrapper = new THREE.Group();
            orientWrapper.add(root);
            aircraftPivot.add(orientWrapper);
            sceneRefs.current.orientWrapper = orientWrapper;
            sceneRefs.current.customRawRoot = root;

            // Auto-detect obvious Z-up CAD exports (flat Z height, large X & Y)
            const rawBox = new THREE.Box3().setFromObject(root);
            const rawSize = rawBox.getSize(new THREE.Vector3());
            const detectedUp: 'y' | 'z' =
              rawSize.z < 0.28 * Math.max(rawSize.x, rawSize.y) && rawSize.y > rawSize.z * 1.8 ? 'z' : 'y';
            setCustomUpAxis(detectedUp);
            applyCustomOrientationAndMeasure(0, detectedUp);
          } else {
            aircraftPivot.add(root);
          }
          setLoadError('');
        },
        undefined,
        () => {
          if (!disposed) setLoadError(`未能加载 3D 模型（${modelUrl}），请确认文件存在。`);
        }
      );
    }

    // 3A. 9-LAYER CONTINUOUS FULL-SPAN VOLUMETRIC SMOKE CURTAINS (smooth 42x76 mesh!)
    const SHEET_NX = 42;
    const SHEET_NZ = 76;
    const sheetSpecs: [number, number][] = [
      [-0.24, 0.10],
      [-0.17, 0.13],
      [-0.10, 0.16],
      [-0.03, 0.19],
      [+0.04, 0.22], // core upper wing layer
      [+0.11, 0.19],
      [+0.18, 0.15],
      [+0.25, 0.12],
      [+0.32, 0.09],
    ];
    const smokeSheets: SmokeSheetLayer[] = sheetSpecs.map(([yOff, op]) =>
      createSmokeSheetLayer(SHEET_NX, SHEET_NZ, yOff, op)
    );
    smokeSheets.forEach(layer => scene.add(layer.mesh));

    // 3B. OPTIONAL DISCRETE STREAMLINES (richer 5 vertical layers x 10 span stations)
    const SEGS = 64;
    const streamlines: StreamlineDef[] = [];
    const spanStations = [-1.05, -0.82, -0.58, -0.36, -0.14, 0.14, 0.36, 0.58, 0.82, 1.05];
    const yOffsets = [-0.20, -0.10, 0.02, 0.14, 0.26];
    const initHalfSpan = Math.min(0.85, (currentSpec.spanMm / 1000) * 0.5);

    for (const sf of spanStations) {
      for (const yOff of yOffsets) {
        const positions = new Float32Array(SEGS * 3);
        const colors = new Float32Array(SEGS * 3);
        const geom = new THREE.BufferGeometry();
        geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        const mat = new THREE.LineBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: Math.abs(yOff) < 0.08 ? 0.82 : 0.48,
        });
        const line = new THREE.Line(geom, mat);
        line.frustumCulled = false;
        line.visible = false;
        scene.add(line);
        streamlines.push({
          line,
          x0: sf * initHalfSpan * 1.04,
          y0: currentSpec.wingY + yOff,
          phase: Math.random() * Math.PI * 2,
        });
      }
    }

    // 4. VOLUMETRIC MISTY WINGTIP VORTEX TUBES (grow naturally from under-wingtip roll-up!)
    const vortexTubes: VortexTubeDef[] = [
      createVortexMistTube(-1, 20, 56),
      createVortexMistTube(1, 20, 56),
    ];
    vortexTubes.forEach(vt => scene.add(vt.mesh));

    // 5. 3D LIFT & DRAG FORCE VECTORS
    const liftArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, currentSpec.wingY + 0.05, 0),
      0.45,
      0x22c55e,
      0.11,
      0.055
    );
    const dragArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 0, -1),
      new THREE.Vector3(0, currentSpec.wingY + 0.05, 0),
      0.22,
      0xf97316,
      0.09,
      0.045
    );
    scene.add(liftArrow);
    scene.add(dragArrow);
    sceneRefs.current.liftArrow = liftArrow;
    sceneRefs.current.dragArrow = dragArrow;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.055;
    controls.rotateSpeed = 0.78;
    controls.minDistance = 0.9;
    controls.maxDistance = 5.5;
    controls.target.set(...TUNNEL_VIEWS[0].target);
    sceneRefs.current.camera = camera;
    sceneRefs.current.controls = controls;

    // Shared smooth aerodynamic displacement evaluator (includes natural wingtip roll-up!)
    const evalFlowPoint = (
      x0: number,
      y0: number,
      z: number,
      halfSpan: number,
      wingY: number,
      aoaRad: number,
      clClamped: number,
      sep: number,
      time: number,
      phase: number
    ) => {
      const spanRatio = x0 / Math.max(0.25, halfSpan * 1.10);
      const spanFactor = Math.max(0, 1 - spanRatio * spanRatio);
      const dyWing = y0 - wingY;
      const proximity = Math.exp(-(dyWing * dyWing) / 0.068);

      const pitchedChordY = -z * Math.sin(aoaRad) * Math.exp(-(z * z) / 0.085);

      const upwash = 0.050 * clClamped * spanFactor * proximity * Math.exp(-((z - 0.18) ** 2) / 0.15);
      const downwash =
        z < 0.06
          ? -0.20 * clClamped * spanFactor * proximity * (1 - Math.exp((z - 0.06) * 1.65))
          : 0;

      const wingClear =
        dyWing >= -0.02
          ? (0.054 + Math.max(0, pitchedChordY) * 0.62) * Math.exp(-(z * z) / 0.075) * spanFactor * proximity
          : -0.040 * Math.exp(-(z * z) / 0.075) * spanFactor * proximity;

      // Gentle fuselage parting near centerline
      const fuseGauss = Math.exp(-(x0 * x0) / 0.009) * Math.exp(-((z + 0.05) ** 2) / 0.26);
      const fuseLift = (dyWing >= -0.04 ? 0.038 : -0.028) * fuseGauss * proximity;
      const fuseSide = Math.sign(x0 || 1) * 0.025 * (Math.abs(x0) / 0.06) * fuseGauss * proximity;

      // Natural wingtip roll-up on the smoke sheet outer edges (|x| near halfSpan, z < 0.06)
      // High-pressure air under the tip pushes outward and curls upward around the tip edge!
      let tipRollX = 0;
      let tipRollY = 0;
      if (z < 0.08) {
        const distTip = Math.abs(x0) - halfSpan;
        const tipBand = Math.exp(-(distTip * distTip) / 0.022) * proximity;
        const downstream = Math.min(1, (0.08 - z) / 0.65);
        const sgnX = Math.sign(x0 || 1);
        // Outboard of wingtip rises (upwash outside vortex); inboard dips; under-wing pushes out, upper pulls in
        tipRollY = 0.085 * clClamped * tipBand * downstream * Math.tanh(distTip / 0.065);
        tipRollX = -sgnX * 0.055 * clClamped * tipBand * downstream * Math.tanh(dyWing / 0.07);
      }

      // Smooth stall separation wake
      let turbY = 0;
      let turbX = 0;
      let stallIntensity = 0;
      if (sep > 0.02 && z < 0.05 && dyWing >= -0.05) {
        const wakeGrow = Math.min(1, (-z + 0.05) / 0.55);
        stallIntensity = sep * wakeGrow * spanFactor * proximity;
        const wave = Math.sin(z * 9.8 + time * 8.6 + x0 * 4.8 + phase);
        const wave2 = Math.cos(z * 6.4 + time * 6.2 - x0 * 3.5 + phase);
        turbY = stallIntensity * (0.042 + 0.088 * wave);
        turbX = stallIntensity * 0.034 * wave2;
      }

      const px = x0 + fuseSide + tipRollX + turbX;
      const py = y0 + upwash + downwash + wingClear + fuseLift + tipRollY + turbY;
      const overWingBoost = Math.exp(-(z * z) / 0.09) * spanFactor * proximity * Math.max(0, clClamped);

      return { px, py, stallIntensity, overWingBoost };
    };

    let raf = 0;
    let time = 0;
    let prevNow = performance.now();

    const tmpColor = new THREE.Color();
    const cLaminar = new THREE.Color('#dce8ee');
    const cFast = new THREE.Color('#67cfe3');
    const cWarn = new THREE.Color('#f59e0b');
    const cStall = new THREE.Color('#ea580c');

    const animate = (now: number) => {
      raf = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - prevNow) / 1000);
      prevNow = now;

      const {
        aoa: curAoa,
        speed: curSpeed,
        running: isRun,
        showVectors: curVec,
        showVortex: curVortex,
        flowVisual: curVisual,
        spinProp: curSpin,
        aero: curAero,
        spec: curSpec,
        effectiveSpanM: curSpan,
        effectiveWingY: curWingY,
      } = stateRef.current;

      if (isRun) {
        time += dt * (curSpeed / 10);
      }

      const targetPitch = -(curAoa * Math.PI) / 180;
      aircraftPivot.rotation.x += (targetPitch - aircraftPivot.rotation.x) * 0.16;

      if (isRun && curSpin && sceneRefs.current.propNode) {
        sceneRefs.current.propNode.rotation.z += dt * curSpeed * 1.4 * curSpec.propDir;
      }

      const curHalfSpan = Math.min(0.88, curSpan * 0.5);
      const clClamped = Math.max(-1.0, Math.min(1.5, curAero.cl));
      const aoaRad = (curAoa * Math.PI) / 180;
      const sepVisual = Math.max(curAero.separation, curAero.nearStall ? 0.16 : 0);

      const zStart = 1.42;
      const zEnd = -2.12;
      const isSheetMode = curVisual === 'sheet';

      // Update 3A: 9-Layer Continuous Volumetric Smoke Curtains
      for (const layer of smokeSheets) {
        layer.mesh.visible = isSheetMode;
        if (!isSheetMode) continue;

        layer.mesh.material.uniforms.uTime.value = time;
        layer.mesh.material.uniforms.uSeparation.value = sepVisual;

        const posAttr = layer.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
        const colAttr = layer.mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
        const sheetHalfW = Math.min(1.14, curHalfSpan * 1.26);
        const y0 = curWingY + layer.yOffset;

        for (let iz = 0; iz < layer.nz; iz++) {
          const v = iz / (layer.nz - 1);
          const z = zStart + (zEnd - zStart) * v;
          for (let ix = 0; ix < layer.nx; ix++) {
            const u = ix / (layer.nx - 1);
            const x0 = (u * 2 - 1) * sheetHalfW;
            const idx = iz * layer.nx + ix;

            const { px, py, stallIntensity, overWingBoost } = evalFlowPoint(
              x0,
              y0,
              z,
              curHalfSpan,
              curWingY,
              aoaRad,
              clClamped,
              sepVisual,
              time,
              layer.yOffset * 10
            );
            posAttr.setXYZ(idx, px, py, z);

            tmpColor.copy(cLaminar).lerp(cFast, Math.min(1, overWingBoost * 0.92));
            if (stallIntensity > 0.05) {
              tmpColor.lerp(curAero.stalled ? cStall : cWarn, Math.min(1, stallIntensity * 1.25));
            }
            colAttr.setXYZ(idx, tmpColor.r, tmpColor.g, tmpColor.b);
          }
        }
        posAttr.needsUpdate = true;
        colAttr.needsUpdate = true;
      }

      // Update 3B: Optional Discrete Streamlines
      for (const sl of streamlines) {
        sl.line.visible = !isSheetMode;
        if (isSheetMode) continue;

        const posAttr = sl.line.geometry.getAttribute('position') as THREE.BufferAttribute;
        const colAttr = sl.line.geometry.getAttribute('color') as THREE.BufferAttribute;
        for (let i = 0; i < SEGS; i++) {
          const frac = i / (SEGS - 1);
          const z = zStart + (zEnd - zStart) * frac;
          const { px, py, stallIntensity, overWingBoost } = evalFlowPoint(
            sl.x0,
            sl.y0,
            z,
            curHalfSpan,
            curWingY,
            aoaRad,
            clClamped,
            sepVisual,
            time,
            sl.phase
          );
          const pulse = 0.005 * Math.sin(z * 8.0 + time * 7.5 + sl.phase);
          posAttr.setXYZ(i, px, py + pulse, z);

          tmpColor.copy(cLaminar).lerp(cFast, Math.min(1, overWingBoost * 0.9));
          if (stallIntensity > 0.06) {
            tmpColor.lerp(curAero.stalled ? cStall : cWarn, Math.min(1, stallIntensity * 1.2));
          }
          const bead = 0.74 + 0.26 * Math.pow(0.5 + 0.5 * Math.sin(z * 6.5 + time * 8.5 + sl.phase), 3);
          colAttr.setXYZ(i, tmpColor.r * bead, tmpColor.g * bead, tmpColor.b * bead);
        }
        posAttr.needsUpdate = true;
        colAttr.needsUpdate = true;
      }

      // Update 4: Volumetric Misty Wingtip Vortex Tubes (smoothly rolling up from under wingtip!)
      const vortexStrength = Math.abs(clClamped);
      const signCL = clClamped >= 0 ? 1 : -1;
      for (const vt of vortexTubes) {
        vt.mesh.visible = curVortex && vortexStrength > 0.08;
        if (!vt.mesh.visible) continue;

        vt.mesh.material.uniforms.uTime.value = time;
        vt.mesh.material.uniforms.uStrength.value = vortexStrength;
        vt.mesh.material.uniforms.uSide.value = vt.side * signCL;
        vt.mesh.material.uniforms.uColor.value.copy(curAero.stalled ? cStall : cFast);

        const posAttr = vt.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
        const normAttr = vt.mesh.geometry.getAttribute('normal') as THREE.BufferAttribute;
        const cols = vt.nRadial + 1;

        for (let iz = 0; iz < vt.nAxial; iz++) {
          const frac = iz / (vt.nAxial - 1);
          // Originates right at the wingtip mid-chord (z = +0.06) and trails back to z = -1.96
          const z = 0.06 - frac * 2.02;

          // Physical roll-up centerline: starts slightly under & outboard of tip, curls up & slightly inboard!
          const rollT = Math.min(1, frac / 0.14);
          const smoothRoll = rollT * rollT * (3 - 2 * rollT);
          const coreX =
            vt.side *
            (curHalfSpan * (1.015 - 0.065 * Math.pow(frac, 0.7)) +
              0.018 * Math.sin(rollT * Math.PI));
          const tipPitchY = -z * Math.sin(aoaRad) * (1 - smoothRoll);
          const coreY =
            curWingY -
            0.018 * signCL * (1 - smoothRoll) +
            tipPitchY +
            0.016 * signCL * smoothRoll -
            frac * 0.16 * clClamped;

          // Tube starts pinpoint-thin right on the wingtip edge and swells smoothly into a misty cone
          const radius =
            (0.005 + 0.095 * Math.pow(frac, 0.72)) * Math.min(1.2, 0.48 + vortexStrength * 0.62);

          for (let ir = 0; ir < cols; ir++) {
            const theta = (ir / vt.nRadial) * Math.PI * 2;
            const nx = Math.cos(theta);
            const ny = Math.sin(theta);
            const idx = iz * cols + ir;
            posAttr.setXYZ(idx, coreX + nx * radius, coreY + ny * radius, z);
            normAttr.setXYZ(idx, nx, ny, 0);
          }
        }
        posAttr.needsUpdate = true;
        normAttr.needsUpdate = true;
      }

      // Update 5: 3D Force Vectors
      liftArrow.visible = curVec && Math.abs(curAero.liftN) > 0.05;
      dragArrow.visible = curVec && curAero.dragN > 0.02;
      if (liftArrow.visible) {
        const dirY = curAero.liftN >= 0 ? 1 : -1;
        liftArrow.setDirection(new THREE.Vector3(0, dirY, 0));
        const len = Math.min(0.85, Math.max(0.14, Math.abs(curAero.liftN) * 0.028));
        liftArrow.setLength(len, Math.min(0.14, len * 0.28), 0.05);
      }
      if (dragArrow.visible) {
        const len = Math.min(0.75, Math.max(0.12, curAero.dragN * 0.075));
        dragArrow.setLength(len, Math.min(0.12, len * 0.3), 0.045);
      }

      controls.update();
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(animate);

    const onResize = () => {
      if (!el) return;
      camera.aspect = el.clientWidth / Math.max(1, el.clientHeight);
      camera.fov = THREE.MathUtils.radToDeg(
        2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(19)) / Math.min(1, Math.max(0.45, camera.aspect)))
      );
      camera.updateProjectionMatrix();
      renderer.setSize(el.clientWidth, el.clientHeight);
    };
    window.addEventListener('resize', onResize);
    onResize();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      controls.dispose();
      chamberBox.dispose();
      chamberEdges.dispose();
      stingMat.dispose();
      smokeSheets.forEach(layer => {
        layer.mesh.geometry.dispose();
        layer.mesh.material.dispose();
      });
      streamlines.forEach(s => {
        s.line.geometry.dispose();
        (s.line.material as THREE.Material).dispose();
      });
      vortexTubes.forEach(vt => {
        vt.mesh.geometry.dispose();
        vt.mesh.material.dispose();
      });
      if (disposeCustomWing) disposeCustomWing();
      renderer.dispose();
    };
  }, [active, aircraftId, customModelUrl, useCustomSculptedFoil, customFoil]);

  function setView(v: (typeof TUNNEL_VIEWS)[number]) {
    const { camera, controls } = sceneRefs.current;
    if (!camera || !controls) return;
    camera.position.set(...v.pos);
    controls.target.set(...v.target);
    controls.update();
  }

  return (
    <div className="play-layout">
      <div className="play-stage">
        <div className="tunnel-viewport-frame">
          <div className="tunnel-bezel-bar">
            <span className="tunnel-bezel-title">
              <span className="tunnel-bezel-dot" aria-hidden="true" />
              光学烟流观测窗 · {customModelName || (useCustomSculptedFoil && customFoil ? customFoil.name : spec.name)}
            </span>
            <span
              className={
                'tunnel-bezel-status' +
                (aero.stalled ? ' is-stall' : aero.nearStall ? ' is-warn' : '')
              }
            >
              {aero.stalled ? '失速尾迹分离' : aero.nearStall ? '临界失速预警' : '附着层流'} · α{' '}
              {aoa > 0 ? `+${aoa}` : aoa}° · {speed} m/s
            </span>
          </div>
          <div className="tunnel-glass-bezel">
            <div
              ref={mountRef}
              style={{
                width: '100%',
                height: '422px',
                borderRadius: '0',
                overflow: 'hidden',
                position: 'relative',
                userSelect: 'none',
              }}
              aria-label={`3D 风洞测试视图：${customModelName || (useCustomSculptedFoil && customFoil ? customFoil.name : spec.name)}`}
            />
          </div>
        </div>

        <div
          className="tunnel-readout"
          style={{
            marginTop: '0',
            display: 'flex',
            flexWrap: 'wrap',
            gap: '8px 16px',
            fontSize: '0.86rem',
            color: '#533c26',
          }}
        >
          <span>
            状态：
            <strong style={{ color: aero.stalled ? '#9a2f22' : aero.nearStall ? '#8a531e' : '#2f5e3e' }}>
              {aero.stalled ? '失速分离（尾迹紊乱）' : aero.nearStall ? '临界失速预警' : '附着流'}
            </strong>
          </span>
          <span>C<sub>L</sub> <strong>{aero.cl.toFixed(2)}</strong></span>
          <span>C<sub>D</sub> <strong>{aero.cd.toFixed(3)}</strong></span>
          <span>L/D <strong>{aero.ld.toFixed(1)}</strong></span>
          <span>升力 <strong>{Math.round(aero.liftG)} g</strong> ({aero.liftN.toFixed(2)} N)</span>
          <span>阻力 <strong>{Math.round(aero.dragG)} g</strong></span>
          <span>失速速度 <strong>{aero.stallSpeedMs.toFixed(1)} m/s</strong></span>
          <span>
            平飞配平{' '}
            <strong>
              {aero.trimAoaDeg !== null ? `${aero.trimAoaDeg >= 0 ? '+' : ''}${aero.trimAoaDeg.toFixed(1)}°` : '低于失速速度'}
            </strong>
          </span>
          <span>Re <strong>{aero.reynolds.toLocaleString('zh-CN')}</strong></span>
          <span>动压 <strong>{aero.q.toFixed(1)} Pa</strong></span>
        </div>

        {customModelName && measuredGeom && (() => {
          const sl = measuredGeom.slice;
          const kindLabel: Record<Exclude<AirfoilProfileKind, 'auto'>, string> = {
            symmetric: '对称翼型',
            cambered: '常规弯度翼',
            'high-camber': '高升力弯度翼',
            kfm2: 'KFm2 阶梯/平板翼',
          };
          const polyPts = sl.valid
            ? [
                ...sl.upper.map(([s, y]) => `${(12 + s * 156).toFixed(1)},${(28 - y * 130).toFixed(1)}`),
                ...[...sl.lower].reverse().map(([s, y]) => `${(12 + s * 156).toFixed(1)},${(28 - y * 130).toFixed(1)}`),
              ].join(' ')
            : '';
          return (
            <div
              style={{
                margin: '0 14px 14px',
                padding: '10px 12px',
                borderRadius: '0',
                background: '#efe3c8',
                border: '1px solid #b5a180',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
              }}
            >
              <div style={{ fontSize: '0.83rem', color: '#533c26', lineHeight: 1.55 }}>
                <div>
                  <strong style={{ color: '#2b1d11' }}>实测导入模型：{customModelName}</strong>
                  {measuredGeom.unitAutoScaledFromMm && '（已自动 mm→m）'}
                </div>
                <div>
                  翼展 <strong>{measuredGeom.spanM.toFixed(2)} m</strong> · 机长{' '}
                  <strong>{measuredGeom.lengthM.toFixed(2)} m</strong> · 投影翼面积{' '}
                  <strong>{measuredGeom.wingAreaM2.toFixed(3)} m²</strong> · AR{' '}
                  <strong>{measuredGeom.ar.toFixed(1)}</strong> · 后掠{' '}
                  <strong>{measuredGeom.sweepDeg.toFixed(0)}°</strong>
                </div>
                <div>
                  {sl.valid ? (
                    <>
                      3D 网格切片（±36% 半展）：相对厚度 <strong>{sl.thicknessPct.toFixed(1)}%</strong> · 弯度{' '}
                      <strong>{sl.camberPct.toFixed(1)}%</strong> · 自动识别{' '}
                      <strong style={{ color: '#8a531e' }}>{kindLabel[sl.detectedKind]}</strong>
                    </>
                  ) : (
                    <>未在 ±36% 半展切到有效机翼剖面，请检查上方朝向按钮（如旋转 90° 或切换 Y↑/Z↑）。</>
                  )}
                </div>
              </div>
              {sl.valid && (
                <svg
                  viewBox="0 0 180 54"
                  width="180"
                  height="54"
                  style={{
                    background: '#faf3e2',
                    borderRadius: '0',
                    border: '1px solid #b5a180',
                    flexShrink: 0,
                  }}
                  aria-label="3D 网格实测翼型切片剖面"
                >
                  <line x1="12" y1="28" x2="168" y2="28" stroke="#b5a180" strokeWidth="1" strokeDasharray="3 3" />
                  <polygon points={polyPts} fill="rgba(138, 83, 30, 0.16)" stroke="#2b1d11" strokeWidth="1.6" />
                  <text x="12" y="48" fill="#755b3e" fontSize="8.5" fontFamily="system-ui, sans-serif">
                    LE→TE · t/c {sl.thicknessPct.toFixed(1)}%
                  </text>
                </svg>
              )}
            </div>
          );
        })()}

        {useCustomSculptedFoil && customFoil && !customModelName && (() => {
          const polyPts = customFoil.points
            .map(([fx, fy]) => `${(12 + fx * 156).toFixed(1)},${(28 - fy * 130).toFixed(1)}`)
            .join(' ');
          return (
            <div
              style={{
                margin: '0 14px 14px',
                padding: '10px 12px',
                borderRadius: '0',
                background: '#efe3c8',
                border: '1px solid #b5a180',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
              }}
            >
              <div style={{ fontSize: '0.83rem', color: '#533c26', lineHeight: 1.55 }}>
                <div>
                  <strong style={{ color: '#2b1d11' }}>已载入自定义拖拽翼型：{customFoil.name}</strong>
                  {' · '}
                  <a href="#tools/parameters" style={{ color: '#8a531e', fontWeight: 600 }}>
                    返回工具台继续捏翼型 ↗
                  </a>
                </div>
                <div>
                  翼展 <strong>{customFoil.spanMm} mm</strong> · 根/梢弦{' '}
                  <strong>{customFoil.rootMm}/{customFoil.tipMm} mm</strong> · 面积{' '}
                  <strong>{customFoil.areaDm2} dm²</strong> · 重量 <strong>{customFoil.massG} g</strong>
                </div>
                <div>
                  相对厚度 <strong>{customFoil.thicknessPct.toFixed(1)}%</strong> · 弯度{' '}
                  <strong>{customFoil.camberPct.toFixed(1)}%</strong> · 零升迎角{' '}
                  <strong>{customFoil.zeroLiftDeg.toFixed(1)}°</strong> · 失速迎角{' '}
                  <strong>{customFoil.stallDeg.toFixed(1)}°</strong>
                </div>
              </div>
              <svg
                viewBox="0 0 180 54"
                width="180"
                height="54"
                style={{
                  background: '#faf3e2',
                  borderRadius: '0',
                  border: '1px solid #b5a180',
                  flexShrink: 0,
                }}
                aria-label="自定义拖拽翼型三维风洞剖面"
              >
                <line x1="12" y1="28" x2="168" y2="28" stroke="#b5a180" strokeWidth="1" strokeDasharray="3 3" />
                <polygon points={polyPts} fill="rgba(138, 83, 30, 0.16)" stroke="#2b1d11" strokeWidth="1.6" />
                <text x="12" y="48" fill="#755b3e" fontSize="8.5" fontFamily="system-ui, sans-serif">
                  {customFoil.name} · t/c {customFoil.thicknessPct.toFixed(1)}%
                </text>
              </svg>
            </div>
          );
        })()}

        {loadError && <p className="tool-error" role="alert">{loadError}</p>}
      </div>

      <div className="play-controls">
        <label className="tool-field">
          测试机型（含实测 CAD / 自定义翼型）
          <select
            value={useCustomSculptedFoil && customFoil ? '__custom_foil__' : aircraftId}
            onChange={e => selectAircraft(e.target.value)}
          >
            {customFoil && (
              <option value="__custom_foil__">
                ✨ 自定义拖拽翼型：{customFoil.name}（{(customFoil.spanMm / 1000).toFixed(2)}m · 弯度{' '}
                {customFoil.camberPct.toFixed(1)}%）
              </option>
            )}
            {AIRCRAFT_CATALOG.map(a => (
              <option key={a.id} value={a.id}>
                {a.name}（{(a.spanMm / 1000).toFixed(2)}m · {a.airfoil}）
              </option>
            ))}
          </select>
        </label>

        {customModelName && (
          <div
            style={{
              padding: '10px',
              borderRadius: '0',
              background: '#efe3c8',
              border: '1px solid #b5a180',
              display: 'grid',
              gap: '8px',
            }}
          >
            <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#8a531e' }}>
              导入模型校准（实时重算几何与切片）
            </div>
            <div className="preset-row" style={{ margin: 0 }}>
              <button
                onClick={() => setCustomYawDeg(d => (d + 90) % 360)}
                style={{ whiteSpace: 'nowrap' }}
              >
                <RotateCw size={14} /> 机头旋转 90°（{customYawDeg}°）
              </button>
              <button
                onClick={() => setCustomUpAxis(u => (u === 'y' ? 'z' : 'y'))}
                style={{ whiteSpace: 'nowrap' }}
              >
                当前 {customUpAxis === 'y' ? 'Y↑' : 'Z↑'} 切换
              </button>
            </div>
            <label className="tool-field">
              翼型类别（默认由 3D 网格切片自动识别）
              <select
                value={customFoilKind}
                onChange={e => setCustomFoilKind(e.target.value as AirfoilProfileKind)}
              >
                <option value="auto">自动（3D 网格切片实测）</option>
                <option value="symmetric">对称翼型（特技/零弯度）</option>
                <option value="cambered">常规弯度翼（NACA 2412 类）</option>
                <option value="high-camber">高升力弯度翼（滑翔/慢飞）</option>
                <option value="kfm2">KFm2 阶梯/平板翼（KT 板）</option>
              </select>
            </label>
            <label className="tool-field">
              实际起飞重量（g，用于算失速速度与配平）
              <input
                type="number"
                min="50"
                max="30000"
                step="10"
                value={customMassInput}
                onChange={e => setCustomMassInput(e.target.value)}
                placeholder={measuredGeom ? String(measuredGeom.typicalMassG) : '800'}
              />
            </label>
          </div>
        )}

        <label className="play-range">
          迎角（AoA） <output>{aoa > 0 ? `+${aoa}` : aoa}°</output>
          <input type="range" min="-8" max="22" step="0.5" value={aoa} onChange={e => onAoaChange(+e.target.value)} />
        </label>

        <label className="play-range">
          风洞风速 <output>{speed} m/s</output>
          <input type="range" min="6" max="28" step="1" value={speed} onChange={e => onSpeedChange(+e.target.value)} />
        </label>

        <div className="preset-row">
          {TUNNEL_VIEWS.map(v => (
            <button key={v.id} onClick={() => setView(v)} style={{ whiteSpace: 'nowrap' }}>
              {v.label}
            </button>
          ))}
        </div>

        <label className="tool-field">
          烟雾渲染模式
          <select value={flowVisual} onChange={e => setFlowVisual(e.target.value === 'lines' ? 'lines' : 'sheet')}>
            <option value="sheet">整片连续烟幕（9 层体积流面）</option>
            <option value="lines">离散烟线</option>
          </select>
        </label>

        <label className="check">
          <input type="checkbox" checked={showVortex} onChange={e => setShowVortex(e.target.checked)} />
          显示翼尖卷起涡雾（Tip Vortices）
        </label>
        <label className="check">
          <input type="checkbox" checked={showVectors} onChange={e => onShowVectorsChange(e.target.checked)} />
          显示 3D 升力（绿）/ 阻力（橙）矢量
        </label>
        <label className="check">
          <input type="checkbox" checked={spinProp} onChange={e => setSpinProp(e.target.checked)} />
          螺旋桨随来流旋转
        </label>

        <div className="play-actions" style={{ flexWrap: 'nowrap' }}>
          <button
            className="play-primary"
            onClick={() => onRunningChange(!running)}
            style={{ whiteSpace: 'nowrap', paddingInline: '12px' }}
          >
            {running ? <Pause size={15} /> : <Play size={15} />}
            {running ? '暂停流场' : '继续流场'}
          </button>
          <label className="tunnel-glb-btn" style={{ paddingInline: '10px', fontSize: '12.5px' }}>
            <Upload size={14} />
            导入 .glb
            <input
              type="file"
              accept=".glb,.gltf"
              style={{ display: 'none' }}
              onChange={e => {
                handleCustomGlb(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
          <button
            onClick={onReset}
            aria-label="重置风洞参数"
            style={{ paddingInline: '10px', flexShrink: 0 }}
          >
            <RotateCcw size={15} />
          </button>
        </div>

        <p className="play-note">
          <Wind size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: '4px' }} />
          低雷诺数有限翼展半经验模型（含 Re 修正、后掠角修正与连续失速过渡，非全三维粘性 CFD）。当前临界失速约{' '}
          {aero.stallPosDeg.toFixed(1)}°（典型重量 {aeroInputs.typicalMassG} g）。
        </p>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ArrowUpRight, Box, Compass, Crosshair, Layers, RotateCcw, Upload, Wind, X } from 'lucide-react';
import { loadLivery } from './play-data';
import type { Livery } from './play-data';
import {
  AIRCRAFT_CATALOG,
  PART_INSPECTION_META,
  getAircraftSpec,
  loadAircraftId,
  saveAircraftId,
} from './aircraft-catalog';
import type { AircraftId } from './aircraft-catalog';

/**
 * Render wing livery, subtle panel lines & registration onto an offscreen canvas texture.
 * Maps directly onto each aircraft's native planar UVs (u=span, v=chord) with ZERO clipping.
 */
function createWingTexture(livery: Livery, aircraftId: AircraftId): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = livery.wing;
  ctx.fillRect(0, 0, 1024, 512);

  const sheen = ctx.createLinearGradient(0, 0, 0, 512);
  sheen.addColorStop(0, 'rgba(255,255,255,0.12)');
  sheen.addColorStop(0.45, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(0,0,0,0.12)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 1024, 512);

  ctx.fillStyle = livery.accent;
  if (livery.pattern === 'tips') {
    const tipW = aircraftId === 'glider' ? 96 : 115;
    ctx.fillRect(0, 0, tipW, 512);
    ctx.fillRect(1024 - tipW, 0, tipW, 512);
  } else if (livery.pattern === 'bands') {
    ctx.fillRect(0, 56, 1024, 62);
    ctx.fillRect(210, 0, 44, 512);
    ctx.fillRect(1024 - 254, 0, 44, 512);
  }

  ctx.strokeStyle = 'rgba(16, 22, 28, 0.24)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 156);
  ctx.lineTo(1024, 156);
  if (aircraftId === 'flying-wing') {
    ctx.moveTo(45, 396);
    ctx.lineTo(410, 396);
    ctx.moveTo(614, 396);
    ctx.lineTo(979, 396);
  } else if (aircraftId === 'glider') {
    ctx.moveTo(205, 0);
    ctx.lineTo(205, 512);
    ctx.moveTo(819, 0);
    ctx.lineTo(819, 512);
    ctx.moveTo(60, 388);
    ctx.lineTo(450, 388);
    ctx.moveTo(574, 388);
    ctx.lineTo(964, 388);
  } else {
    ctx.moveTo(60, 384);
    ctx.lineTo(395, 384);
    ctx.moveTo(629, 384);
    ctx.lineTo(964, 384);
  }
  ctx.stroke();

  if (livery.registration.trim()) {
    const hex = livery.wing.replace('#', '');
    const lum =
      0.299 * parseInt(hex.slice(0, 2), 16) +
      0.587 * parseInt(hex.slice(2, 4), 16) +
      0.114 * parseInt(hex.slice(4, 6), 16);
    ctx.fillStyle = lum > 135 ? '#121820' : '#f1f5f9';
    ctx.font =
      aircraftId === 'glider'
        ? '800 58px system-ui, -apple-system, sans-serif'
        : '800 72px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(livery.registration, 285, 278);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Aerospace black-and-yellow quadrant CG marker texture + 25% MAC reference overlay.
 */
function createCgMarkerGroup(spanM: number, lengthM: number, wingY: number): THREE.Group {
  const group = new THREE.Group();

  // Quadrant CG sphere texture
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 128, 64);
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, 64, 32);
  ctx.fillRect(64, 32, 64, 32);
  const cgTex = new THREE.CanvasTexture(c);
  cgTex.colorSpace = THREE.SRGBColorSpace;

  const cgRadius = Math.max(0.026, Math.min(0.042, spanM * 0.024));
  const cgSphere = new THREE.Mesh(
    new THREE.SphereGeometry(cgRadius, 24, 16),
    new THREE.MeshBasicMaterial({ map: cgTex })
  );
  cgSphere.position.set(0, wingY + cgRadius * 1.45, 0);
  group.add(cgSphere);

  // Vertical CG plumb line down to reference datum
  const plumbGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, wingY + cgRadius * 2.8, 0),
    new THREE.Vector3(0, wingY - 0.22, 0),
  ]);
  const plumbMat = new THREE.LineBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.85 });
  group.add(new THREE.Line(plumbGeo, plumbMat));

  // 25% MAC spanwise aerodynamic reference line
  const halfSpan = Math.max(0.45, Math.min(1.05, spanM * 0.52));
  const macGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-halfSpan, wingY + 0.012, 0),
    new THREE.Vector3(halfSpan, wingY + 0.012, 0),
  ]);
  const macMat = new THREE.LineBasicMaterial({ color: '#4cb3f0', transparent: true, opacity: 0.9 });
  group.add(new THREE.Line(macGeo, macMat));

  // Fuselage longitudinal centerline + dashed footprint frame
  const halfLen = Math.max(0.28, Math.min(0.75, lengthM * 0.52));
  const framePts = [
    new THREE.Vector3(-halfSpan, wingY - 0.16, -halfLen),
    new THREE.Vector3(halfSpan, wingY - 0.16, -halfLen),
    new THREE.Vector3(halfSpan, wingY - 0.16, halfLen),
    new THREE.Vector3(-halfSpan, wingY - 0.16, halfLen),
    new THREE.Vector3(-halfSpan, wingY - 0.16, -halfLen),
  ];
  const frameGeo = new THREE.BufferGeometry().setFromPoints(framePts);
  const frameMat = new THREE.LineDashedMaterial({
    color: '#7dd3fc',
    dashSize: 0.04,
    gapSize: 0.03,
    transparent: true,
    opacity: 0.45,
  });
  const frameLine = new THREE.Line(frameGeo, frameMat);
  frameLine.computeLineDistances();
  group.add(frameLine);

  return group;
}

export default function Showroom3D({
  active = true,
  livery: propLivery,
  aircraftId: propAircraftId,
  onAircraftChange,
  modelUrl,
}: {
  active?: boolean;
  livery?: Livery;
  aircraftId?: AircraftId;
  onAircraftChange?: (next: AircraftId) => void;
  modelUrl?: string;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [explodeRatio, setExplodeRatio] = useState(0);
  const [spinProp, setSpinProp] = useState(true);
  const [xray, setXray] = useState(false);
  const [showCg, setShowCg] = useState(false);
  const [pitchDeg, setPitchDeg] = useState(0);
  const [rollDeg, setRollDeg] = useState(0);
  const [yawDeg, setYawDeg] = useState(0);
  const [selectedPart, setSelectedPart] = useState<string | null>(null);
  const [hoveredPart, setHoveredPart] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const [customGlbUrl, setCustomGlbUrl] = useState<string | null>(null);
  const [customGlbName, setCustomGlbName] = useState('');
  const [customDims, setCustomDims] = useState<{ w: number; h: number; l: number } | null>(null);

  const [loadError, setLoadError] = useState('');
  const [livery, setLivery] = useState<Livery>(() => propLivery ?? loadLivery());
  const [internalAircraft, setInternalAircraft] = useState<AircraftId>(() => propAircraftId ?? loadAircraftId());

  const aircraftId = propAircraftId ?? internalAircraft;
  const spec = getAircraftSpec(aircraftId);
  const source = customGlbUrl ?? modelUrl ?? spec.modelUrl;

  const latestLivery = useRef(livery);
  latestLivery.current = livery;
  const explodeRef = useRef(explodeRatio);
  explodeRef.current = explodeRatio;
  const spinRef = useRef(spinProp);
  spinRef.current = spinProp;
  const xrayRef = useRef(xray);
  xrayRef.current = xray;
  const showCgRef = useRef(showCg);
  showCgRef.current = showCg;
  const attitudeRef = useRef({ pitch: pitchDeg, roll: rollDeg, yaw: yawDeg });
  attitudeRef.current = { pitch: pitchDeg, roll: rollDeg, yaw: yawDeg };
  const selectedPartRef = useRef(selectedPart);
  selectedPartRef.current = selectedPart;
  const hoveredPartRef = useRef(hoveredPart);
  hoveredPartRef.current = hoveredPart;

  const sceneRefs = useRef<{
    camera?: THREE.PerspectiveCamera;
    controls?: OrbitControls;
    cgGroup?: THREE.Group;
    parts: Record<string, THREE.Object3D>;
    basePos: Record<string, THREE.Vector3>;
    solidMats: Map<THREE.Mesh, THREE.Material | THREE.Material[]>;
    xrayMat?: THREE.MeshBasicMaterial;
    wingTex?: THREE.CanvasTexture;
    camTransition?: { pos: THREE.Vector3; target: THREE.Vector3 } | null;
    updateHighlights?: () => void;
    applyXray?: (enabled: boolean) => void;
  }>({ parts: {}, basePos: {}, solidMats: new Map() });

  useEffect(() => {
    return () => {
      if (customGlbUrl) URL.revokeObjectURL(customGlbUrl);
    };
  }, [customGlbUrl]);

  function selectAircraft(next: AircraftId) {
    if (customGlbUrl) {
      URL.revokeObjectURL(customGlbUrl);
      setCustomGlbUrl(null);
      setCustomGlbName('');
      setCustomDims(null);
    }
    setInternalAircraft(next);
    onAircraftChange?.(next);
    saveAircraftId(next);
    setExplodeRatio(0);
    setSelectedPart(null);
    setHoveredPart(null);
    setPitchDeg(0);
    setRollDeg(0);
    setYawDeg(0);
  }

  function loadCustomFile(file: File | undefined) {
    if (!file) return;
    if (!/\.(glb|gltf)$/i.test(file.name)) {
      setLoadError('仅支持导入 .glb 或 .gltf 格式的 3D 模型。');
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      setLoadError('模型文件不能超过 50 MB。');
      return;
    }
    if (customGlbUrl) URL.revokeObjectURL(customGlbUrl);
    const url = URL.createObjectURL(file);
    setCustomGlbUrl(url);
    setCustomGlbName(file.name);
    setCustomDims(null);
    setExplodeRatio(0);
    setSelectedPart(null);
    setHoveredPart(null);
    setLoadError('');
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    loadCustomFile(e.target.files?.[0]);
    e.target.value = '';
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(false);
    loadCustomFile(e.dataTransfer.files?.[0]);
  }

  // Sync external livery & aircraft choice from PaintStudio2D when tab becomes active
  useEffect(() => {
    if (propLivery) setLivery(propLivery);
    else if (active) setLivery(loadLivery());
    if (!propAircraftId && active) setInternalAircraft(loadAircraftId());
  }, [active, propLivery, propAircraftId]);

  function applyLivery(current: Livery, currentId: AircraftId) {
    if (customGlbUrl) return;
    const { parts, solidMats } = sceneRefs.current;
    const setMeshColor = (name: string, color: string) => {
      const obj = parts[name];
      if (!obj) return;
      obj.traverse(child => {
        if ((child as THREE.Mesh).isMesh) {
          const orig = solidMats.get(child as THREE.Mesh);
          const mats = Array.isArray(orig) ? orig : orig ? [orig] : [];
          mats.forEach(mt => {
            if ('color' in mt && (mt as THREE.MeshStandardMaterial).color) {
              (mt as THREE.MeshStandardMaterial).color.set(color);
              mt.needsUpdate = true;
            }
          });
        }
      });
    };

    setMeshColor('fuselage', current.body);
    setMeshColor('hstab', current.wing);
    setMeshColor('vstab', current.accent);

    const wingObj = parts['wing'];
    if (wingObj) {
      sceneRefs.current.wingTex?.dispose();
      const tex = createWingTexture(current, currentId);
      sceneRefs.current.wingTex = tex;
      wingObj.traverse(child => {
        if ((child as THREE.Mesh).isMesh) {
          const orig = solidMats.get(child as THREE.Mesh);
          const mats = Array.isArray(orig) ? orig : orig ? [orig] : [];
          mats.forEach(mt => {
            const std = mt as THREE.MeshStandardMaterial;
            if ('map' in std) {
              std.color.set('#ffffff');
              std.map = tex;
              std.needsUpdate = true;
            }
          });
        }
      });
    }
  }

  useEffect(() => {
    applyLivery(livery, aircraftId);
  }, [livery, aircraftId, customGlbUrl]);

  useEffect(() => {
    sceneRefs.current.applyXray?.(xray);
  }, [xray]);

  useEffect(() => {
    if (sceneRefs.current.cgGroup) {
      sceneRefs.current.cgGroup.visible = showCg;
    }
  }, [showCg]);

  useEffect(() => {
    sceneRefs.current.updateHighlights?.();
  }, [selectedPart, hoveredPart, xray]);

  // Initialize Three.js scene and load selected aircraft (or custom local GLB)
  useEffect(() => {
    if (!active) return;
    const el = mountRef.current;
    if (!el) return;

    const currentSpec = getAircraftSpec(aircraftId);
    const isCustom = Boolean(customGlbUrl);
    setLoadError('');

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#ecdfc1');

    const camera = new THREE.PerspectiveCamera(
      36,
      el.clientWidth / Math.max(1, el.clientHeight),
      0.08,
      80
    );
    const initPos: [number, number, number] = isCustom ? [1.35, 0.72, 1.25] : currentSpec.cameraViews[0].pos;
    camera.position.set(initPos[0], initPos[1], initPos[2]);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      setLoadError('当前浏览器无法启动 WebGL。');
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(el.clientWidth, el.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    el.innerHTML = '';
    el.appendChild(renderer.domElement);

    // Studio IBL environment reflections (PMREM + RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.52;
    roomEnv.dispose();
    pmrem.dispose();

    // Warm antique parchment museum three-point lighting
    scene.add(new THREE.HemisphereLight('#fffbf2', '#b99f77', 1.12));
    const keyLight = new THREE.DirectionalLight('#fffcf4', 1.62);
    keyLight.position.set(3.2, 5.2, 4.0);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight('#f3e4c8', 0.48);
    fillLight.position.set(-3.5, 1.8, 2.5);
    scene.add(fillLight);
    const rimLight = new THREE.DirectionalLight('#cfa368', 0.88);
    rimLight.position.set(-4.0, 2.4, -3.5);
    scene.add(rimLight);

    const gridY = isCustom ? -0.22 : currentSpec.gridY;
    const grid = new THREE.GridHelper(3.8, 19, '#a8906b', '#d4c3a0');
    grid.position.y = gridY;
    scene.add(grid);

    // Soft radial-gradient contact shadow instead of hard flat disc
    const sCanvas = document.createElement('canvas');
    sCanvas.width = 128;
    sCanvas.height = 128;
    const sCtx = sCanvas.getContext('2d')!;
    const sGrad = sCtx.createRadialGradient(64, 64, 10, 64, 64, 64);
    sGrad.addColorStop(0, 'rgba(72, 48, 22, 0.30)');
    sGrad.addColorStop(0.55, 'rgba(92, 66, 36, 0.14)');
    sGrad.addColorStop(1, 'rgba(92, 66, 36, 0)');
    sCtx.fillStyle = sGrad;
    sCtx.fillRect(0, 0, 128, 128);
    const shadowTex = new THREE.CanvasTexture(sCanvas);
    shadowTex.colorSpace = THREE.SRGBColorSpace;
    const shadowSpan = (isCustom ? 0.72 : currentSpec.spanMm / 1800) * 2.4;
    const shadowGeo = new THREE.PlaneGeometry(shadowSpan, shadowSpan);
    const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false });
    const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = gridY + 0.002;
    scene.add(shadowDisc);

    // Pivot holds aircraft + CG overlay so 3-axis attitude rotates them together
    const aircraftPivot = new THREE.Group();
    aircraftPivot.rotation.order = 'YXZ';
    scene.add(aircraftPivot);

    const cgGroup = createCgMarkerGroup(
      isCustom ? 1.2 : currentSpec.spanMm / 1000,
      isCustom ? 0.9 : currentSpec.lengthMm / 1000,
      isCustom ? 0.04 : currentSpec.wingY
    );
    cgGroup.visible = showCgRef.current;
    aircraftPivot.add(cgGroup);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.055;
    controls.rotateSpeed = 0.78;
    controls.minDistance = isCustom ? 0.65 : currentSpec.minDistance;
    controls.maxDistance = isCustom ? 5.2 : currentSpec.maxDistance;
    controls.maxPolarAngle = Math.PI * 0.58;
    const initTarget: [number, number, number] = isCustom ? [0, 0.02, 0] : currentSpec.cameraTarget;
    controls.target.set(initTarget[0], initTarget[1], initTarget[2]);

    const cancelTransition = () => {
      sceneRefs.current.camTransition = null;
    };
    controls.addEventListener('start', cancelTransition);

    const xrayMat = new THREE.MeshBasicMaterial({
      color: '#3a2614',
      wireframe: true,
      transparent: true,
      opacity: 0.62,
    });

    const solidMats = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    const pickableMeshes: THREE.Mesh[] = [];
    const meshToPart = new Map<THREE.Mesh, string>();
    const originalMaterials = new Set<THREE.Material>();

    const updateHighlights = () => {
      if (xrayRef.current) return;
      const sel = selectedPartRef.current;
      const hov = hoveredPartRef.current;
      solidMats.forEach((matOrArr, mesh) => {
        const partKey = meshToPart.get(mesh);
        const isSel = Boolean(sel && partKey === sel);
        const isHov = Boolean(hov && partKey === hov && !isSel);
        const mats = Array.isArray(matOrArr) ? matOrArr : [matOrArr];
        mats.forEach(mt => {
          const std = mt as THREE.MeshStandardMaterial;
          if (!std.emissive) return;
          if (isSel) {
            std.emissive.set('#8a531e');
            std.emissiveIntensity = 0.42;
          } else if (isHov) {
            std.emissive.set('#6e441c');
            std.emissiveIntensity = 0.25;
          } else {
            std.emissive.set('#000000');
            std.emissiveIntensity = 0;
          }
        });
      });
    };

    const applyXrayMode = (enabled: boolean) => {
      solidMats.forEach((origMat, mesh) => {
        mesh.material = enabled ? xrayMat : origMat;
      });
      if (!enabled) updateHighlights();
    };

    sceneRefs.current = {
      camera,
      controls,
      cgGroup,
      parts: {},
      basePos: {},
      solidMats,
      xrayMat,
      camTransition: null,
      updateHighlights,
      applyXray: applyXrayMode,
    };

    const loader = new GLTFLoader();
    let disposed = false;

    const disposeObject = (object: THREE.Object3D) => {
      object.traverse(child => {
        const m = child as THREE.Mesh | THREE.Line;
        if ('geometry' in m && m.geometry) m.geometry.dispose();
        if ('material' in m && m.material) {
          for (const material of Array.isArray(m.material) ? m.material : [m.material]) {
            if ('map' in material && (material as THREE.MeshBasicMaterial).map) {
              (material as THREE.MeshBasicMaterial).map?.dispose();
            }
            material.dispose();
          }
        }
      });
    };

    loader.load(
      source,
      gltf => {
        if (disposed) {
          disposeObject(gltf.scene);
          return;
        }
        const root = gltf.scene;

        if (isCustom) {
          const rawBox = new THREE.Box3().setFromObject(root);
          const rawSize = rawBox.getSize(new THREE.Vector3());
          const rawMax = Math.max(rawSize.x, rawSize.y, rawSize.z, 0.001);
          // Heuristic: if dimensions are in mm (>10), report directly, else convert m -> mm
          const unitMult = rawMax > 10 ? 1 : 1000;
          setCustomDims({
            w: Math.round(rawSize.x * unitMult),
            h: Math.round(rawSize.y * unitMult),
            l: Math.round(rawSize.z * unitMult),
          });
          const fitScale = 1.48 / rawMax;
          root.scale.setScalar(fitScale);
          const scaledBox = new THREE.Box3().setFromObject(root);
          const center = scaledBox.getCenter(new THREE.Vector3());
          root.position.sub(center);
          root.position.y += 0.04;
        }

        aircraftPivot.add(root);

        const parts: Record<string, THREE.Object3D> = {};
        const basePos: Record<string, THREE.Vector3> = {};

        root.traverse(obj => {
          if (!isCustom && obj.name && obj.name in currentSpec.explodeOffsets) {
            parts[obj.name] = obj;
            basePos[obj.name] = obj.position.clone();
          }
          if ((obj as THREE.Mesh).isMesh) {
            const m = obj as THREE.Mesh;
            if (!m.geometry.getAttribute('normal')) m.geometry.computeVertexNormals();
            for (const material of Array.isArray(m.material) ? m.material : [m.material]) {
              originalMaterials.add(material);
            }
            const cloned = Array.isArray(m.material)
              ? m.material.map(x => x.clone())
              : m.material.clone();
            solidMats.set(m, cloned);
            m.material = xrayRef.current ? xrayMat : cloned;
            pickableMeshes.push(m);

            // Resolve semantic part name up the hierarchy
            let cur: THREE.Object3D | null = m;
            let resolved = '';
            while (cur && cur !== root) {
              if (!isCustom && cur.name in PART_INSPECTION_META) {
                resolved = cur.name;
                break;
              }
              if (isCustom && !resolved && cur.name) {
                resolved = cur.name;
              }
              cur = cur.parent;
            }
            if (resolved) meshToPart.set(m, resolved);
          }
        });

        sceneRefs.current.parts = parts;
        sceneRefs.current.basePos = basePos;
        if (!isCustom) applyLivery(latestLivery.current, aircraftId);
        updateHighlights();
        setLoadError('');
      },
      undefined,
      () => {
        if (!disposed) setLoadError(`未能加载 3D 模型（${isCustom ? customGlbName : source}）。`);
      }
    );

    // Raycaster hover & click picking (distinguished from orbit drag)
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const pickPartAt = (clientX: number, clientY: number): string | null => {
      if (pickableMeshes.length === 0) return null;
      const rect = renderer.domElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects(pickableMeshes, false);
      for (const hit of hits) {
        const key = meshToPart.get(hit.object as THREE.Mesh);
        if (key) return key;
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (e.buttons > 0 || e.pointerType === 'touch') return;
      const hitPart = pickPartAt(e.clientX, e.clientY);
      renderer.domElement.style.cursor = hitPart ? 'pointer' : '';
      if (hitPart !== hoveredPartRef.current) {
        setHoveredPart(hitPart);
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist > 5) return; // Dragged camera, not a click
      const hitPart = pickPartAt(e.clientX, e.clientY);
      setSelectedPart(prev => (prev === hitPart ? null : hitPart));
    };
    const onPointerLeave = () => {
      if (hoveredPartRef.current !== null) setHoveredPart(null);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);

    let explodeT = 0;
    let curPitch = 0;
    let curRoll = 0;
    let curYaw = 0;
    let lastFrame = performance.now();
    let raf = 0;

    const animate = (now: number) => {
      raf = requestAnimationFrame(animate);
      const elapsed = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
      lastFrame = now;

      const damp = 1 - Math.exp(-8 * elapsed);
      explodeT += (explodeRef.current - explodeT) * damp;

      const { parts, basePos } = sceneRefs.current;
      if (!isCustom) {
        const offsets = currentSpec.explodeOffsets;
        for (const [name, offset] of Object.entries(offsets)) {
          const obj = parts[name];
          const base = basePos[name];
          if (!obj || !base) continue;
          obj.position.set(
            base.x + offset[0] * explodeT,
            base.y + offset[1] * explodeT,
            base.z + offset[2] * explodeT
          );
        }
        if (spinRef.current && parts['propeller']) {
          parts['propeller'].rotation.z += 14.4 * elapsed * currentSpec.propDir;
        }
      }

      // Smooth 3-axis attitude response
      const att = attitudeRef.current;
      curPitch += (THREE.MathUtils.degToRad(att.pitch) - curPitch) * damp;
      curRoll += (THREE.MathUtils.degToRad(-att.roll) - curRoll) * damp;
      curYaw += (THREE.MathUtils.degToRad(att.yaw) - curYaw) * damp;
      aircraftPivot.rotation.set(curPitch, curYaw, curRoll);

      // Smooth camera transition (immediately yields when user grabs controls)
      const tr = sceneRefs.current.camTransition;
      if (tr) {
        const camDamp = 1 - Math.exp(-7.5 * elapsed);
        camera.position.lerp(tr.pos, camDamp);
        controls.target.lerp(tr.target, camDamp);
        if (camera.position.distanceTo(tr.pos) < 0.008 && controls.target.distanceTo(tr.target) < 0.008) {
          camera.position.copy(tr.pos);
          controls.target.copy(tr.target);
          sceneRefs.current.camTransition = null;
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };

    const onResize = () => {
      if (!el) return;
      camera.aspect = el.clientWidth / Math.max(1, el.clientHeight);
      const horizontalFit = THREE.MathUtils.radToDeg(
        2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(24)) / Math.max(0.45, camera.aspect))
      );
      camera.fov = Math.max(36, horizontalFit);
      camera.updateProjectionMatrix();
      renderer.setSize(el.clientWidth, el.clientHeight);
    };
    const observer = new ResizeObserver(onResize);
    observer.observe(el);
    onResize();
    raf = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      controls.removeEventListener('start', cancelTransition);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      controls.dispose();
      disposeObject(scene);
      originalMaterials.forEach(material => material.dispose());
      xrayMat.dispose();
      grid.dispose();
      shadowTex.dispose();
      scene.environment = null;
      envTarget.dispose();
      sceneRefs.current.wingTex?.dispose();
      sceneRefs.current = { parts: {}, basePos: {}, solidMats: new Map() };
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [active, aircraftId, source, customGlbUrl]);

  function flyToView(pos: [number, number, number]) {
    const target = customGlbUrl ? [0, 0.02, 0] : spec.cameraTarget;
    sceneRefs.current.camTransition = {
      pos: new THREE.Vector3(...pos),
      target: new THREE.Vector3(target[0], target[1], target[2]),
    };
  }

  const activeMeta = selectedPart ? PART_INSPECTION_META[selectedPart] : null;
  const isCustomMode = Boolean(customGlbUrl);
  const attitudeModified = pitchDeg !== 0 || rollDeg !== 0 || yawDeg !== 0;

  return (
    <section className="play-experience" aria-labelledby="showroom-title">
      <div className="play-heading">
        <div>
          <h2 id="showroom-title">3D 展示台</h2>
          <p>
            拖拽惯性旋转、点击部件查看工程标注、拖动无级拆解并叠加 CG/MAC 标尺；支持在 6 款精雕航模与实测 CAD 间切换或拖入本地 .glb。
          </p>
        </div>
        <span className="play-caption">{isCustomMode ? `自定义：${customGlbName}` : spec.name}</span>
      </div>

      <div className="preset-row aircraft-selector" role="group" aria-label="选择 3D 机型">
        {AIRCRAFT_CATALOG.map(a => (
          <button
            key={a.id}
            aria-pressed={!isCustomMode && aircraftId === a.id}
            onClick={() => selectAircraft(a.id)}
          >
            {a.name}
          </button>
        ))}
        <button
          type="button"
          className={isCustomMode ? 'custom-glb-btn is-active' : 'custom-glb-btn'}
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload size={14} />
          导入本地 .glb
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".glb,.gltf"
          hidden
          onChange={handleFileChange}
        />
      </div>

      <div className="play-layout">
        <div
          className={'play-stage showroom-stage' + (dragOver ? ' is-drag-over' : '')}
          onDragOver={e => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
        >
          <div
            ref={mountRef}
            className="aircraft-canvas"
            aria-label={`3D ${isCustomMode ? customGlbName : spec.name}交互视图`}
          />

          {/* Floating stage status & part inspection card */}
          {hoveredPart && !selectedPart && (
            <div className="part-hover-pill" aria-hidden="true">
              点击查看：{PART_INSPECTION_META[hoveredPart]?.label ?? hoveredPart}
            </div>
          )}

          {selectedPart && (
            <div className="part-inspect-card" role="dialog" aria-label="部件工程标注">
              <div className="part-inspect-head">
                <div>
                  <strong>{activeMeta ? activeMeta.label : `网格节点：${selectedPart}`}</strong>
                  <span>{activeMeta ? activeMeta.role : '导入的自定义 3D 模型部件'}</span>
                </div>
                <button
                  type="button"
                  className="part-inspect-close"
                  aria-label="关闭标注"
                  onClick={() => setSelectedPart(null)}
                >
                  <X size={15} />
                </button>
              </div>
              <p>
                {activeMeta
                  ? activeMeta.tip
                  : '支持通过右侧面板切换 X-Ray 线框透视、三轴姿态演示与 CG/MAC 参考标尺进行外观与比例核对。'}
              </p>
              {activeMeta?.toolHref && (
                <a className="part-inspect-link" href={activeMeta.toolHref}>
                  {activeMeta.toolLabel} <ArrowUpRight size={14} />
                </a>
              )}
            </div>
          )}

          {dragOver && (
            <div className="glb-drop-overlay" aria-hidden="true">
              <Upload size={26} />
              <span>松开即可在 3D 展示台检视本地 .glb 模型</span>
            </div>
          )}

          {loadError && (
            <p className="tool-error showroom-error" role="alert">
              {loadError}
            </p>
          )}
        </div>

        <div className="play-controls">
          <div className="play-actions showroom-actions">
            {!isCustomMode && (
              <button
                className="play-primary"
                onClick={() => setExplodeRatio(r => (r > 0.1 ? 0 : 1))}
                style={{ whiteSpace: 'nowrap' }}
              >
                <Layers size={16} />
                {explodeRatio > 0.1 ? '合拢机体' : '拆开看结构'}
              </button>
            )}
            {!isCustomMode && (
              <button onClick={() => setSpinProp(s => !s)} style={{ whiteSpace: 'nowrap' }}>
                <Wind size={16} />
                {spinProp ? '停桨' : '转桨'}
              </button>
            )}
            <button
              className={xray ? 'is-toggled' : ''}
              onClick={() => setXray(v => !v)}
              style={{ whiteSpace: 'nowrap' }}
            >
              <Box size={15} />
              线框透视
            </button>
            <button
              className={showCg ? 'is-toggled' : ''}
              onClick={() => setShowCg(v => !v)}
              style={{ whiteSpace: 'nowrap' }}
            >
              <Crosshair size={15} />
              CG / MAC 标尺
            </button>
          </div>

          {!isCustomMode && (
            <label className="play-range showroom-slider">
              结构拆解进度 <output>{Math.round(explodeRatio * 100)}%</output>
              <input
                type="range"
                min="0"
                max="100"
                value={Math.round(explodeRatio * 100)}
                onChange={e => setExplodeRatio(Number(e.target.value) / 100)}
              />
            </label>
          )}

          <div className="preset-row showroom-views">
            {spec.cameraViews.map(v => (
              <button key={v.id} onClick={() => flyToView(v.pos)} style={{ whiteSpace: 'nowrap' }}>
                {v.label}
              </button>
            ))}
            <button
              onClick={() => flyToView(isCustomMode ? [1.35, 0.72, 1.25] : spec.cameraViews[0].pos)}
              aria-label="重置视角"
            >
              <RotateCcw size={15} />
            </button>
          </div>

          <div className="attitude-panel">
            <div className="attitude-head">
              <span>
                <Compass size={14} /> 三轴姿态演示
              </span>
              {attitudeModified && (
                <button
                  type="button"
                  className="attitude-reset"
                  onClick={() => {
                    setPitchDeg(0);
                    setRollDeg(0);
                    setYawDeg(0);
                  }}
                >
                  回平
                </button>
              )}
            </div>
            <label className="attitude-row">
              <span>俯仰 Pitch</span>
              <input
                type="range"
                min="-20"
                max="20"
                value={pitchDeg}
                onChange={e => setPitchDeg(Number(e.target.value))}
              />
              <output>{pitchDeg > 0 ? `+${pitchDeg}°` : `${pitchDeg}°`}</output>
            </label>
            <label className="attitude-row">
              <span>滚转 Roll</span>
              <input
                type="range"
                min="-35"
                max="35"
                value={rollDeg}
                onChange={e => setRollDeg(Number(e.target.value))}
              />
              <output>{rollDeg > 0 ? `+${rollDeg}°` : `${rollDeg}°`}</output>
            </label>
            <label className="attitude-row">
              <span>偏航 Yaw</span>
              <input
                type="range"
                min="-20"
                max="20"
                value={yawDeg}
                onChange={e => setYawDeg(Number(e.target.value))}
              />
              <output>{yawDeg > 0 ? `+${yawDeg}°` : `${yawDeg}°`}</output>
            </label>
          </div>

          <p className="play-note">
            {isCustomMode ? (
              <>
                已导入本地模型：{customGlbName}
                {customDims ? `（包围盒约 ${customDims.w} × ${customDims.h} × ${customDims.l} mm）` : ''}。可直接拖入新 .glb 替换，或点击上方内置机型返回。
              </>
            ) : (
              <>
                当前机型：{spec.name}（翼展 {spec.spanMm} mm / {spec.airfoil}）· 编号 {livery.registration || '无'}。点击模型任意部件可查看工程说明，也可将本地 .glb 拖入画布检视。
              </>
            )}
          </p>
        </div>
      </div>
    </section>
  );
}

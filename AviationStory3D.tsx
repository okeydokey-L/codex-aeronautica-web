import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { AnimatePresence, m } from 'framer-motion';
import { Box, Layers, RotateCcw } from 'lucide-react';
import { STORY_CHAPTERS } from './aviation-story';
import type { StoryChapter } from './aviation-story';
import { createProceduralAircraft } from './procedural-aircraft';
import type { ProceduralAircraftId } from './procedural-aircraft';
import { getFestivalSpec } from './codex-festivals';
import type { FestivalId } from './codex-festivals';

const EASE_UI = [0.23, 1, 0.32, 1] as const;

function createSoftContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, 'rgba(64, 42, 18, 0.28)');
  grad.addColorStop(0.55, 'rgba(92, 66, 36, 0.11)');
  grad.addColorStop(1, 'rgba(92, 66, 36, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Sample local-space bounding bounds within an optional X-band (for dihedral wings) or Y-band (for fins).
 */
function measureWingTipUpperPanel(
  wingPart: THREE.Object3D,
  side: 1 | -1,
  halfSpanX: number
) {
  wingPart.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(wingPart.matrixWorld).invert();
  const tmpMat = new THREE.Matrix4();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const n = new THREE.Vector3();

  interface TriInfo {
    avgY: number;
    pts: [number, number, number][];
  }
  const topTris: TriInfo[] = [];

  wingPart.traverse(obj => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const pos = mesh.geometry.getAttribute('position');
    if (!pos) return;
    const idx = mesh.geometry.getIndex();
    tmpMat.multiplyMatrices(inv, mesh.matrixWorld);
    const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
    for (let t = 0; t < triCount; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3;
      const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      a.fromBufferAttribute(pos, i0).applyMatrix4(tmpMat);
      b.fromBufferAttribute(pos, i1).applyMatrix4(tmpMat);
      c.fromBufferAttribute(pos, i2).applyMatrix4(tmpMat);

      ab.subVectors(b, a);
      ac.subVectors(c, a);
      n.crossVectors(ab, ac).normalize();
      const cx = ((a.x + b.x + c.x) / 3) * side;
      if (n.y > 0.72 && cx > halfSpanX * 0.56) {
        topTris.push({
          avgY: (a.y + b.y + c.y) / 3,
          pts: [
            [a.x * side, a.y, a.z],
            [b.x * side, b.y, b.z],
            [c.x * side, c.y, c.z],
          ],
        });
      }
    }
  });

  if (topTris.length === 0) return null;
  const maxTriY = Math.max(...topTris.map(t => t.avgY));
  const upperTris = topTris.filter(t => t.avgY >= maxTriY - 0.015);
  const allPts = upperTris.flatMap(t => t.pts);
  const minAx = Math.min(...allPts.map(p => p[0]));
  const maxAx = Math.max(...allPts.map(p => p[0]));
  const minZ = Math.min(...allPts.map(p => p[2]));
  const maxZ = Math.max(...allPts.map(p => p[2]));

  const innerPts = allPts.filter(p => p[0] <= minAx + 0.025);
  const outerPts = allPts.filter(p => p[0] >= maxAx - 0.025);
  const yInner = innerPts.reduce((s, p) => s + p[1], 0) / Math.max(1, innerPts.length);
  const yOuter = outerPts.reduce((s, p) => s + p[1], 0) / Math.max(1, outerPts.length);
  const tilt = Math.atan2(yOuter - yInner, Math.max(0.02, maxAx - minAx));
  return { minAx, maxAx, minZ, maxZ, yInner, yOuter, tilt };
}

interface CachedAircraft {
  kind: 'procedural' | 'glb';
  festival: FestivalId;
  group: THREE.Group;
  parts: Record<string, THREE.Object3D>;
  basePos: Record<string, THREE.Vector3>;
  explodeOffsets: Record<string, [number, number, number]>;
  spinNodes: { node: THREE.Object3D; axis: 'z' | 'x'; speed: number }[];
  solidMats: Map<THREE.Mesh, THREE.Material | THREE.Material[]>;
  origColors: Map<THREE.Material, THREE.Color>;
  edgeLines: THREE.LineSegments[];
  festivalOverlays: THREE.Object3D[];
  disposableMats: THREE.Material[];
  disposableTextures: THREE.Texture[];
}

export default function AviationStory3D({
  activeIndex,
  onSelectChapter,
  reduced = false,
  festival = 'none',
  cover = false,
}: {
  activeIndex: number;
  onSelectChapter: (index: number) => void;
  reduced?: boolean;
  festival?: FestivalId;
  cover?: boolean;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [xray, setXray] = useState(false);
  const [manualExplode, setManualExplode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [interacted, setInteracted] = useState(false);
  const [webglError, setWebglError] = useState(false);

  const chapter: StoryChapter = STORY_CHAPTERS[activeIndex] ?? STORY_CHAPTERS[0];
  const festivalSpec = getFestivalSpec(festival);

  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;
  const xrayRef = useRef(xray);
  xrayRef.current = xray;
  const manualExplodeRef = useRef(manualExplode);
  manualExplodeRef.current = manualExplode;
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;
  const festivalRef = useRef(festival);
  festivalRef.current = festival;

  const engineRef = useRef<{
    activateChapter?: (idx: number) => void;
    applyXray?: (enabled: boolean) => void;
    applyFestival?: (fest: FestivalId) => void;
    resetView?: (idx: number) => void;
  }>({});

  // Sync chapter changes into the single persistent Three.js stage
  useEffect(() => {
    setManualExplode(false);
    engineRef.current.activateChapter?.(activeIndex);
  }, [activeIndex]);

  useEffect(() => {
    engineRef.current.applyXray?.(xray);
  }, [xray]);

  useEffect(() => {
    engineRef.current.applyFestival?.(festival);
  }, [festival]);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      34,
      el.clientWidth / Math.max(1, el.clientHeight),
      0.06,
      60
    );
    const first = STORY_CHAPTERS[activeIndexRef.current] ?? STORY_CHAPTERS[0];
    camera.position.set(...first.cameraPos);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    const isMobile = window.matchMedia('(max-width: 768px)').matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2));
    renderer.setSize(el.clientWidth, el.clientHeight);
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    el.innerHTML = '';
    el.appendChild(renderer.domElement);

    // Studio IBL environment lighting (threejs-lighting skill: PMREM + RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.54;
    roomEnv.dispose();
    pmrem.dispose();

    // Warm antique parchment museum three-point lighting
    scene.add(new THREE.HemisphereLight('#fffbf2', '#b99f77', 1.15));
    const keyLight = new THREE.DirectionalLight('#fffcf4', 1.62);
    keyLight.position.set(3.4, 5.2, 3.6);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight('#f3e4c8', 0.48);
    fillLight.position.set(-3.4, 1.8, 2.4);
    scene.add(fillLight);
    const rimLight = new THREE.DirectionalLight('#cfa368', 0.88);
    rimLight.position.set(-3.6, 2.2, -3.6);
    scene.add(rimLight);

    // Subtle Da Vinci compass drafting rings & soft radial-gradient contact shadow
    const floorY = -0.25;
    const outerRingGeo = new THREE.RingGeometry(0.84, 0.858, 72);
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: '#8a6d45',
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
    });
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = floorY;
    scene.add(outerRing);

    const innerRingGeo = new THREE.RingGeometry(0.50, 0.512, 56);
    const innerRingMat = new THREE.MeshBasicMaterial({
      color: '#8a531e',
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
    });
    const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = floorY + 0.001;
    scene.add(innerRing);

    const shadowTex = createSoftContactShadowTexture();
    const shadowGeo = new THREE.PlaneGeometry(2.15, 1.55);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    });
    const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = floorY - 0.001;
    scene.add(shadowDisc);

    // Scratch colors for smooth rim-light & compass-ring festival tinting
    const targetRimColor = new THREE.Color('#cfa368');
    const targetRingColor = new THREE.Color('#8a531e');

    // Master stage pivot
    const stagePivot = new THREE.Group();
    scene.add(stagePivot);

    // Controls: inertial orbit drag; zoom disabled so page scroll stays silky
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.055;
    controls.enableZoom = false;
    controls.enablePan = false;
    controls.rotateSpeed = 0.8;
    controls.minPolarAngle = Math.PI * 0.14;
    controls.maxPolarAngle = Math.PI * 0.62;
    controls.target.set(...first.cameraTarget);

    let camTransition: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
    let userDragging = false;
    const onControlStart = () => {
      userDragging = true;
      camTransition = null;
      setInteracted(true);
    };
    const onControlEnd = () => {
      userDragging = false;
    };
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('end', onControlEnd);

    // Iron-gall sepia ink wireframe material for Codex X-Ray mode
    const xrayMat = new THREE.MeshBasicMaterial({
      color: '#3a2614',
      wireframe: true,
      transparent: true,
      opacity: 0.62,
    });

    const modelCache = new Map<string, CachedAircraft>();
    const pendingLoads = new Set<string>();
    const loader = new GLTFLoader();
    let disposed = false;
    let currentKey: string | null = null;
    let entryProgress = 1;
    let explodeT = 0;

    const applyXrayToModel = (item: CachedAircraft, enabled: boolean) => {
      item.solidMats.forEach((origMat, mesh) => {
        mesh.material = enabled ? xrayMat : origMat;
      });
      for (const edge of item.edgeLines) {
        edge.visible = !enabled;
      }
      for (const ov of item.festivalOverlays) {
        ov.visible = !enabled;
      }
    };

    const disposeCachedItem = (item: CachedAircraft) => {
      item.group.traverse(obj => {
        const m = obj as THREE.Mesh | THREE.LineSegments;
        if ('geometry' in m && m.geometry) m.geometry.dispose();
      });
      item.disposableMats.forEach(mt => mt.dispose());
      item.disposableTextures.forEach(tx => tx.dispose());
      stagePivot.remove(item.group);
    };

    const clearGlbFestivalOverlay = (item: CachedAircraft) => {
      for (const ov of item.festivalOverlays) {
        ov.traverse(obj => {
          const m = obj as THREE.Mesh;
          if (m.isMesh) {
            m.geometry?.dispose();
            for (const mt of Array.isArray(m.material) ? m.material : [m.material]) {
              mt?.dispose();
            }
          }
        });
        ov.parent?.remove(ov);
      }
      item.festivalOverlays = [];
    };

    const updateGlbFestivalOverlay = (item: CachedAircraft, fest: FestivalId) => {
      clearGlbFestivalOverlay(item);
      item.festival = fest;
      const spec = getFestivalSpec(fest);

      // Tint vstab directly on the CAD mesh (restoring original color on 'none')
      const vstabPart = item.parts['vstab'];
      if (vstabPart) {
        vstabPart.traverse(obj => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          const orig = item.solidMats.get(mesh);
          const mats = Array.isArray(orig) ? orig : orig ? [orig] : [];
          for (const mt of mats) {
            const std = mt as THREE.MeshStandardMaterial;
            if (!std || !std.color) continue;
            if (!item.origColors.has(mt)) {
              item.origColors.set(mt, std.color.clone());
            }
            if (spec) {
              std.color.set(spec.accentColor);
            } else {
              const saved = item.origColors.get(mt);
              if (saved) std.color.copy(saved);
            }
            mt.needsUpdate = true;
          }
        });
      }

      if (!spec) return;

      const primaryMat = new THREE.MeshStandardMaterial({
        color: spec.accentColor,
        roughness: 0.46,
        metalness: 0.18,
      });
      const foilMat = new THREE.MeshStandardMaterial({
        color: spec.foilColor,
        roughness: 0.34,
        metalness: 0.42,
      });

      const wingPart = item.parts['wing'];
      if (wingPart) {
        wingPart.updateWorldMatrix(true, true);
        const fullWingBox = new THREE.Box3().setFromObject(wingPart);
        if (!fullWingBox.isEmpty()) {
          const worldSize = new THREE.Vector3();
          fullWingBox.getSize(worldSize);
          const halfSpanX = worldSize.x * 0.5;
          const wingGroup = new THREE.Group();

          for (const side of [-1, 1] as const) {
            const panel = measureWingTipUpperPanel(wingPart, side, halfSpanX);
            if (!panel) continue;

            const spanPanel = Math.max(0.06, panel.maxAx - panel.minAx);
            const bandW = Math.min(0.11, spanPanel * 0.34);
            const bandD = Math.max(0.04, (panel.maxZ - panel.minZ) * 0.88);
            const frac = 0.56;
            const centerX = side * THREE.MathUtils.lerp(panel.minAx, panel.maxAx, frac);
            const centerZ = (panel.minZ + panel.maxZ) * 0.5;
            const centerY = THREE.MathUtils.lerp(panel.yInner, panel.yOuter, frac) + 0.002;

            const decalPivot = new THREE.Group();
            decalPivot.position.set(centerX, centerY, centerZ);
            decalPivot.rotation.z = side * panel.tilt;

            const stripe = new THREE.Mesh(new THREE.BoxGeometry(bandW * 0.72, 0.0016, bandD), primaryMat);
            stripe.raycast = () => {};
            decalPivot.add(stripe);

            const pin = new THREE.Mesh(new THREE.BoxGeometry(bandW * 0.22, 0.0016, bandD), foilMat);
            pin.position.x = -side * bandW * 0.54;
            pin.raycast = () => {};
            decalPivot.add(pin);

            wingGroup.add(decalPivot);
          }

          if (wingGroup.children.length > 0) {
            wingGroup.visible = !xrayRef.current;
            wingPart.add(wingGroup);
            item.festivalOverlays.push(wingGroup);
          } else {
            primaryMat.dispose();
            foilMat.dispose();
          }
        } else {
          primaryMat.dispose();
          foilMat.dispose();
        }
      } else {
        primaryMat.dispose();
        foilMat.dispose();
      }
    };

    const applyXrayAll = (enabled: boolean) => {
      modelCache.forEach(item => applyXrayToModel(item, enabled));
    };

    const showCachedModel = (key: string, ch: StoryChapter, resetCamera = true) => {
      modelCache.forEach((item, k) => {
        item.group.visible = k === key;
      });
      const activeItem = modelCache.get(key);
      if (activeItem) {
        applyXrayToModel(activeItem, xrayRef.current);
        currentKey = key;
        if (resetCamera) {
          entryProgress = reducedRef.current ? 1 : 0;
          explodeT = 0;
        }
      }
      if (resetCamera) {
        camTransition = {
          pos: new THREE.Vector3(...ch.cameraPos),
          target: new THREE.Vector3(...ch.cameraTarget),
        };
      }
      setLoading(false);
    };

    const buildProceduralCached = (id: ProceduralAircraftId, fest: FestivalId): CachedAircraft => {
      const built = createProceduralAircraft(id, fest);
      const solidMats = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
      const disposableMats: THREE.Material[] = [];
      const seenMats = new Set<THREE.Material>();

      built.root.traverse(obj => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          solidMats.set(m, m.material);
          for (const mt of Array.isArray(m.material) ? m.material : [m.material]) {
            if (!seenMats.has(mt)) {
              seenMats.add(mt);
              disposableMats.push(mt);
            }
          }
        }
      });

      const wrapper = new THREE.Group();
      wrapper.add(built.root);
      wrapper.visible = false;
      stagePivot.add(wrapper);

      return {
        kind: 'procedural',
        festival: fest,
        group: wrapper,
        parts: built.parts,
        basePos: built.basePos,
        explodeOffsets: built.explodeOffsets,
        spinNodes: built.spinNodes,
        solidMats,
        origColors: new Map(),
        edgeLines: [],
        festivalOverlays: [],
        disposableMats,
        disposableTextures: built.textures,
      };
    };

    const activateChapter = (idx: number) => {
      const ch = STORY_CHAPTERS[idx] ?? STORY_CHAPTERS[0];
      const key = ch.id;
      const fest = festivalRef.current;

      const existing = modelCache.get(key);
      if (existing) {
        if (existing.kind === 'procedural' && ch.model.kind === 'procedural' && existing.festival !== fest) {
          disposeCachedItem(existing);
          const rebuilt = buildProceduralCached(ch.model.id, fest);
          modelCache.set(key, rebuilt);
        } else if (existing.kind === 'glb' && existing.festival !== fest) {
          updateGlbFestivalOverlay(existing, fest);
        }
        showCachedModel(key, ch, true);
        return;
      }

      if (ch.model.kind === 'procedural') {
        const item = buildProceduralCached(ch.model.id, fest);
        modelCache.set(key, item);
        showCachedModel(key, ch, true);
        return;
      }

      // GLB chapter: load once and cache
      const glbSpec = ch.model;
      setLoading(true);
      if (pendingLoads.has(key)) return;
      pendingLoads.add(key);

      loader.load(
        glbSpec.url,
        gltf => {
          pendingLoads.delete(key);
          if (disposed) {
            gltf.scene.traverse(obj => {
              if ((obj as THREE.Mesh).isMesh) {
                const m = obj as THREE.Mesh;
                m.geometry.dispose();
                for (const mt of Array.isArray(m.material) ? m.material : [m.material]) mt.dispose();
              }
            });
            return;
          }

          const root = gltf.scene;
          const parts: Record<string, THREE.Object3D> = {};
          const basePos: Record<string, THREE.Vector3> = {};
          const solidMats = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
          const edgeLines: THREE.LineSegments[] = [];
          const disposableMats: THREE.Material[] = [];
          const spinNodes: CachedAircraft['spinNodes'] = [];
          const cadEdgeMat = new THREE.LineBasicMaterial({
            color: '#3a2614',
            transparent: true,
            opacity: 0.24,
          });
          disposableMats.push(cadEdgeMat);

          const meshesToEdge: THREE.Mesh[] = [];
          root.traverse(obj => {
            if (obj.name && obj.name in glbSpec.explodeOffsets) {
              parts[obj.name] = obj;
              basePos[obj.name] = obj.position.clone();
            }
            if (obj.name === 'propeller') {
              spinNodes.push({ node: obj, axis: 'z', speed: 12.0 * glbSpec.propDir });
            }
            if ((obj as THREE.Mesh).isMesh) {
              const m = obj as THREE.Mesh;
              if (!m.geometry.getAttribute('normal')) m.geometry.computeVertexNormals();
              const cloned = Array.isArray(m.material)
                ? m.material.map(mt => mt.clone())
                : m.material.clone();
              for (const mt of Array.isArray(m.material) ? m.material : [m.material]) mt.dispose();
              for (const mt of Array.isArray(cloned) ? cloned : [cloned]) {
                // Warm raw CAD white foam slightly & add satin roughness so it harmonizes on parchment
                if ((mt as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
                  const std = mt as THREE.MeshStandardMaterial;
                  if (std.color.r > 0.88 && std.color.g > 0.88 && std.color.b > 0.88) {
                    std.color.set('#efe6d2');
                  }
                  std.roughness = Math.max(std.roughness, 0.48);
                }
                disposableMats.push(mt);
              }
              solidMats.set(m, cloned);
              m.material = cloned;
              meshesToEdge.push(m);
            }
          });

          // Add subtle sepia CAD engineering edge lines so 5mm KT steps & printed mounts pop crisply
          for (const m of meshesToEdge) {
            const edgesGeo = new THREE.EdgesGeometry(m.geometry, 28);
            const seg = new THREE.LineSegments(edgesGeo, cadEdgeMat);
            seg.raycast = () => {};
            m.add(seg);
            edgeLines.push(seg);
          }

          const wrapper = new THREE.Group();
          wrapper.add(root);
          wrapper.visible = false;
          stagePivot.add(wrapper);

          const cached: CachedAircraft = {
            kind: 'glb',
            festival: 'none',
            group: wrapper,
            parts,
            basePos,
            explodeOffsets: glbSpec.explodeOffsets,
            spinNodes,
            solidMats,
            origColors: new Map(),
            edgeLines,
            festivalOverlays: [],
            disposableMats,
            disposableTextures: [],
          };
          updateGlbFestivalOverlay(cached, festivalRef.current);
          modelCache.set(key, cached);

          // Show immediately if user is still on this chapter
          const latestCh = STORY_CHAPTERS[activeIndexRef.current] ?? STORY_CHAPTERS[0];
          if (latestCh.id === key) {
            showCachedModel(key, latestCh, true);
          }
        },
        undefined,
        () => {
          pendingLoads.delete(key);
          if (!disposed) setLoading(false);
        }
      );
    };

    const applyFestival = (nextFest: FestivalId) => {
      const ch = STORY_CHAPTERS[activeIndexRef.current] ?? STORY_CHAPTERS[0];
      const existing = modelCache.get(ch.id);
      if (!existing) return;

      if (existing.kind === 'procedural' && ch.model.kind === 'procedural') {
        if (existing.festival === nextFest) return;
        disposeCachedItem(existing);
        const rebuilt = buildProceduralCached(ch.model.id, nextFest);
        modelCache.set(ch.id, rebuilt);
        // Apply current explodeT immediately so there is no pop when switching festival while exploded
        for (const [partName, offset] of Object.entries(rebuilt.explodeOffsets)) {
          const obj = rebuilt.parts[partName];
          const base = rebuilt.basePos[partName];
          if (!obj || !base) continue;
          obj.position.set(
            base.x + offset[0] * explodeT,
            base.y + offset[1] * explodeT,
            base.z + offset[2] * explodeT
          );
        }
        showCachedModel(ch.id, ch, false);
      } else if (existing.kind === 'glb') {
        if (existing.festival === nextFest) return;
        updateGlbFestivalOverlay(existing, nextFest);
      }
    };

    const resetView = (idx: number) => {
      const ch = STORY_CHAPTERS[idx] ?? STORY_CHAPTERS[0];
      camTransition = {
        pos: new THREE.Vector3(...ch.cameraPos),
        target: new THREE.Vector3(...ch.cameraTarget),
      };
    };

    engineRef.current = {
      activateChapter,
      applyXray: applyXrayAll,
      applyFestival,
      resetView,
    };

    // Load initial chapter immediately
    activateChapter(activeIndexRef.current);

    // Off-screen GPU sleep via IntersectionObserver
    let visible = true;
    const visObserver = new IntersectionObserver(
      entries => {
        visible = entries[0]?.isIntersecting ?? true;
      },
      { rootMargin: '160px 0px' }
    );
    visObserver.observe(el);

    let clock = 0;
    let lastFrame = performance.now();
    let raf = 0;

    const animate = (now: number) => {
      raf = requestAnimationFrame(animate);
      if (!visible) {
        lastFrame = now;
        return;
      }

      const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
      lastFrame = now;
      clock += dt;

      const isReduced = reducedRef.current;
      const activeCh = STORY_CHAPTERS[activeIndexRef.current] ?? STORY_CHAPTERS[0];
      const activeItem = currentKey ? modelCache.get(currentKey) : undefined;

      // Smooth glide-in transition for active aircraft
      if (activeItem) {
        if (entryProgress < 1) {
          entryProgress = Math.min(1, entryProgress + dt * 2.1);
          const eased = 1 - Math.pow(1 - entryProgress, 3);
          activeItem.group.scale.setScalar(0.84 + 0.16 * eased);
          activeItem.group.position.z = (1 - eased) * -0.35;
        } else {
          activeItem.group.scale.setScalar(1);
          activeItem.group.position.z = 0;
        }

        // Gentle aerodynamic hover & subtle cruise presentation
        if (!isReduced) {
          stagePivot.position.y = Math.sin(clock * 1.25) * 0.015;
          if (!userDragging) {
            stagePivot.rotation.y = Math.sin(clock * 0.32) * 0.12;
            stagePivot.rotation.z = Math.sin(clock * 0.72) * 0.025;
          }
          for (const sp of activeItem.spinNodes) {
            sp.node.rotation[sp.axis] += sp.speed * dt;
          }
        } else {
          stagePivot.position.y = 0;
          stagePivot.rotation.set(0, 0, 0);
        }

        // Explode animation (manual button or chapter default)
        const targetExplode = manualExplodeRef.current ? 1 : activeCh.defaultExplode;
        explodeT += (targetExplode - explodeT) * (1 - Math.exp(-7.5 * dt));

        for (const [partName, offset] of Object.entries(activeItem.explodeOffsets)) {
          const obj = activeItem.parts[partName];
          const base = activeItem.basePos[partName];
          if (!obj || !base) continue;
          obj.position.set(
            base.x + offset[0] * explodeT,
            base.y + offset[1] * explodeT,
            base.z + offset[2] * explodeT
          );
        }
      }

      // Smooth camera transition between eras (stops immediately when user drags)
      if (camTransition) {
        const k = 1 - Math.exp(-6.5 * dt);
        camera.position.lerp(camTransition.pos, k);
        controls.target.lerp(camTransition.target, k);
        if (
          camera.position.distanceTo(camTransition.pos) < 0.008 &&
          controls.target.distanceTo(camTransition.target) < 0.008
        ) {
          camera.position.copy(camTransition.pos);
          controls.target.copy(camTransition.target);
          camTransition = null;
        }
      }

      outerRing.rotation.z = isReduced ? 0 : clock * 0.05;

      // Smooth warm rim-light & brass compass-ring tinting per active festival
      const festSpec = getFestivalSpec(festivalRef.current);
      targetRimColor.set(festSpec?.rimLightColor ?? '#cfa368');
      targetRingColor.set(festSpec?.accentColor ?? '#8a531e');
      const lightLerp = isReduced ? 1 : 1 - Math.exp(-5.5 * dt);
      rimLight.color.lerp(targetRimColor, lightLerp);
      innerRingMat.color.lerp(targetRingColor, lightLerp);

      controls.update();
      renderer.render(scene, camera);
    };

    const onResize = () => {
      if (!el) return;
      const w = el.clientWidth;
      const h = Math.max(1, el.clientHeight);
      camera.aspect = w / h;
      const hFit = THREE.MathUtils.radToDeg(
        2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(22)) / Math.max(0.55, camera.aspect))
      );
      camera.fov = Math.max(34, Math.min(54, hFit));
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(el);
    onResize();
    raf = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      visObserver.disconnect();
      ro.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('end', onControlEnd);
      controls.dispose();

      modelCache.forEach(item => {
        clearGlbFestivalOverlay(item);
        disposeCachedItem(item);
      });
      modelCache.clear();
      xrayMat.dispose();
      outerRingGeo.dispose();
      outerRingMat.dispose();
      innerRingGeo.dispose();
      innerRingMat.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      scene.environment = null;
      envTarget.dispose();
      engineRef.current = {};
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, []);

  if (webglError) {
    return (
      <div className="codex-stage codex-stage-fallback">
        <p>当前浏览器暂不支持 WebGL 3D 展示，但您仍可阅读全部航空演进手稿并正常使用工程工具台。</p>
      </div>
    );
  }

  return (
    <div className={cover ? "codex-stage cover-stage" : "codex-stage"} aria-label="1903 至 2026 飞行器 3D 手稿展台">
      <div className="codex-stage-bar">
        {!cover && <div className="codex-era-tabs" role="tablist" aria-label="切换航空年代">
          {STORY_CHAPTERS.map((ch, idx) => {
            const active = idx === activeIndex;
            return (
              <button
                key={ch.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={active ? 'is-active' : ''}
                onClick={() => onSelectChapter(idx)}
              >
                {active && (
                  <m.span
                    layoutId={reduced ? undefined : 'codex-era-tab-pill'}
                    className="codex-era-tab-pill"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                    aria-hidden="true"
                  />
                )}
                <span className="codex-era-tab-label">{ch.year}</span>
              </button>
            );
          })}
        </div>}
        <div className="codex-stage-actions">
          <button
            type="button"
            className={xray ? 'is-active' : ''}
            onClick={() => setXray(v => !v)}
          >
            <Box size={13} />
            {cover ? '墨线' : '手稿墨线 X-Ray'}
          </button>
          <button
            type="button"
            className={manualExplode ? 'is-active' : ''}
            onClick={() => setManualExplode(v => !v)}
          >
            <Layers size={13} />
            {manualExplode ? '合拢' : '拆解结构'}
          </button>
          <button
            type="button"
            aria-label="重置 3D 机位"
            onClick={() => engineRef.current.resetView?.(activeIndex)}
          >
            <RotateCcw size={13} />
          </button>
        </div>
      </div>

      <div className="codex-canvas-wrap">
        {/* Faint Renaissance compass rings behind transparent 3D canvas */}
        <svg className="codex-canvas-compass" viewBox="0 0 680 420" aria-hidden="true">
          <g fill="none" stroke="#b9a37d" strokeWidth="0.9">
            <circle cx="340" cy="210" r="176" strokeDasharray="4 6" />
            <circle cx="340" cy="210" r="118" opacity="0.55" />
            <line x1="70" y1="210" x2="610" y2="210" strokeDasharray="3 5" opacity="0.65" />
            <line x1="340" y1="26" x2="340" y2="394" strokeDasharray="3 5" opacity="0.65" />
          </g>
        </svg>

        <AnimatePresence mode="wait">
          <m.span
            key={chapter.id}
            className="codex-plate-label"
            initial={reduced ? false : { opacity: 0, y: 3, filter: 'blur(2px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={reduced ? undefined : { opacity: 0, y: -2, filter: 'blur(2px)' }}
            transition={{ duration: 0.2, ease: EASE_UI }}
          >
            {chapter.plateTitle}
          </m.span>
        </AnimatePresence>
        <AnimatePresence mode="wait">
          {festivalSpec && (
            <m.span
              key={festivalSpec.id}
              className="codex-stage-livery-badge"
              initial={reduced ? false : { opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? undefined : { opacity: 0, y: -2 }}
              transition={{ duration: 0.2, ease: EASE_UI }}
            >
              <span
                className="codex-stage-livery-dot"
                style={{ background: festivalSpec.accentColor }}
                aria-hidden="true"
              />
              {festivalSpec.liveryName}
            </m.span>
          )}
        </AnimatePresence>
        <span className={'codex-orbit-hint' + (interacted ? ' is-faded' : '')}>
          {cover ? '拖动旋转' : '拖拽 360° 旋转 · 滚轮翻阅手稿'}
        </span>

        <div
          ref={mountRef}
          className="codex-canvas"
          role="img"
          aria-label={`可拖拽旋转的 ${chapter.year} ${chapter.title} 3D 模型`}
        />

        {loading && (
          <div className="codex-canvas-loader" aria-hidden="true">
            <span>正在展开 {chapter.year} 立体手稿…</span>
          </div>
        )}
      </div>

      <AnimatePresence mode="wait">
        <m.div
          className="codex-metrics"
          key={chapter.id}
          initial={reduced ? false : { opacity: 0, y: 4, filter: 'blur(2px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          exit={reduced ? undefined : { opacity: 0, y: -3, filter: 'blur(2px)' }}
          transition={{ duration: 0.22, ease: EASE_UI }}
        >
          <div className="codex-metric-cell">
            <span>结构材料</span>
            <strong>{chapter.metrics.structure}</strong>
          </div>
          <div className="codex-metric-cell">
            <span>气动布局</span>
            <strong>{chapter.metrics.aero}</strong>
          </div>
          <div className="codex-metric-cell">
            <span>动力与飞控</span>
            <strong>{chapter.metrics.propulsion}</strong>
          </div>
        </m.div>
      </AnimatePresence>
    </div>
  );
}

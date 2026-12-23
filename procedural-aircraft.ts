import * as THREE from 'three';
import { getFestivalSpec } from './codex-festivals';
import type { FestivalId } from './codex-festivals';

export type ProceduralAircraftId =
  | 'wright-flyer'
  | 'monoplane-1935'
  | 'jetliner'
  | 'flying-wing-2005';

export interface ProceduralAircraftResult {
  root: THREE.Group;
  parts: Record<string, THREE.Object3D>;
  basePos: Record<string, THREE.Vector3>;
  explodeOffsets: Record<string, [number, number, number]>;
  spinNodes: { node: THREE.Object3D; axis: 'z' | 'x'; speed: number }[];
  textures: THREE.Texture[];
}

interface LiveryPalette {
  active: boolean;
  id: FestivalId;
  primary: string;
  secondary: string;
  foil: string;
}

function resolveLivery(festival: FestivalId = 'none'): LiveryPalette {
  const spec = getFestivalSpec(festival);
  if (!spec) {
    return {
      active: false,
      id: 'none',
      primary: '#8a531e',
      secondary: '#3f4a36',
      foil: '#b88c3e',
    };
  }
  return {
    active: true,
    id: spec.id,
    primary: spec.accentColor,
    secondary: spec.secondaryColor,
    foil: spec.foilColor,
  };
}

/* ============================================================================
 * Scalar Procedural Bump Maps (Linear grayscale — never set SRGBColorSpace)
 * ========================================================================== */

function makeLinenBumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 128);

  ctx.strokeStyle = 'rgba(215, 215, 215, 0.35)';
  ctx.lineWidth = 1;
  for (let y = 0; y < 128; y += 3) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(45, 45, 45, 0.28)';
  for (let x = 0; x < 256; x += 3) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 128);
    ctx.stroke();
  }
  for (let x = 8; x < 256; x += 13) {
    ctx.fillStyle = '#c8c8c8';
    ctx.fillRect(x, 0, 2, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeAluminumPanelBumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#888888';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#3c3c3c';
  ctx.lineWidth = 1.5;
  for (let y = 0; y < 256; y += 48) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
    ctx.fillStyle = '#d4d4d4';
    for (let x = 6; x < 256; x += 10) {
      ctx.fillRect(x, y + 3, 1.6, 1.6);
    }
  }
  for (let x = 0; x < 256; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeCarbonBumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#707070';
  ctx.fillRect(0, 0, 256, 256);

  const step = 6;
  for (let y = 0; y < 256; y += step) {
    for (let x = 0; x < 256; x += step) {
      const diag = ((x + y) / step) % 2 === 0;
      ctx.fillStyle = diag ? '#b8b8b8' : '#404040';
      ctx.fillRect(x, y, step - 1, step - 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/* ============================================================================
 * Shared Airfoil Lofting Utility (Real Cambered / Reflex 3D Wings)
 * ========================================================================== */

interface LoftedWingOptions {
  halfSpan: number;
  rootChord: number;
  tipChord: number;
  sweepBack: number;
  dihedralY: number;
  rootThick: number;
  tipThick: number;
  camber: number;
  reflex?: number; // S-shaped trailing-edge reflex for tailless flying wings
  washoutRad?: number;
  roundedTip?: boolean;
  side: 1 | -1;
}

/**
 * Generates a true multi-station lofted 3D airfoil wing (NACA cambered or S-reflex)
 * with outward normals, smooth rounded tips, and clean chord/span UVs.
 * Aircraft convention: +Z forward (nose), +Y up, +X right wing, -X left wing.
 */
function createLoftedAirfoilWing(opts: LoftedWingOptions): THREE.BufferGeometry {
  const {
    halfSpan,
    rootChord,
    tipChord,
    sweepBack,
    dihedralY,
    rootThick,
    tipThick,
    camber,
    reflex = 0,
    washoutRad = 0,
    roundedTip = true,
    side,
  } = opts;

  const halfPts = 14; // points per surface (upper & lower)
  // Build closed 2D airfoil profile in normalized chord u in [0, 1] (0 = LE, 1 = TE)
  // Walk: TE -> Upper -> LE -> Lower -> TE so T_profile = +Z on upper surface
  const profileU: number[] = [];
  const profileY: number[] = [];

  const nacaThickness = (u: number) =>
    5 * (0.2969 * Math.sqrt(Math.max(0, u)) - 0.126 * u - 0.3516 * u * u + 0.2843 * u * u * u - 0.1015 * u * u * u * u);

  const camberLine = (u: number) => {
    const base = Math.sin(Math.PI * Math.pow(Math.max(0, Math.min(1, u)), 0.85)) * camber;
    const sReflex = reflex !== 0 ? -Math.sin(Math.PI * 2 * u) * reflex * u : 0;
    return base + sReflex;
  };

  // Upper surface: TE (u=1) -> LE (u=0)
  for (let i = 0; i <= halfPts; i++) {
    const t = i / halfPts;
    const u = 0.5 * (1 + Math.cos(Math.PI * t)); // 1 -> 0
    const yt = nacaThickness(u);
    const yc = camberLine(u);
    profileU.push(u);
    profileY.push(yc + yt);
  }
  // Lower surface: LE (u>0) -> TE (u=1)
  for (let i = 1; i <= halfPts; i++) {
    const t = i / halfPts;
    const u = 0.5 * (1 - Math.cos(Math.PI * t)); // 0 -> 1
    const yt = nacaThickness(u);
    const yc = camberLine(u);
    profileU.push(u);
    profileY.push(yc - yt);
  }

  const ringCount = profileU.length;

  // Span stations (with optional smooth elliptical tip pinch)
  const spanFractions = roundedTip
    ? [0, 0.14, 0.32, 0.52, 0.72, 0.88, 0.955, 0.99, 1.0]
    : [0, 0.2, 0.45, 0.7, 0.92, 0.995, 1.0];

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s < spanFractions.length; s++) {
    const f = spanFractions[s];
    const x = f * halfSpan * side;
    let chord = THREE.MathUtils.lerp(rootChord, tipChord, f);
    let thick = THREE.MathUtils.lerp(rootThick, tipThick, f);

    if (roundedTip && f > 0.92) {
      const tf = (f - 0.92) / 0.08;
      const tipScale = Math.sqrt(Math.max(0.0004, 1 - tf * tf * 0.996));
      chord *= 0.35 + 0.65 * tipScale;
      thick *= tipScale;
    } else if (!roundedTip && f >= 0.999) {
      thick *= 0.04;
    }

    const zCenter = -sweepBack * f;
    const yBase = dihedralY * f;
    const twist = washoutRad * f;
    const cosT = Math.cos(twist);
    const sinT = Math.sin(twist);

    for (let p = 0; p < ringCount; p++) {
      const u = profileU[p];
      // zLocal: +0.5*chord at LE (u=0), -0.5*chord at TE (u=1)
      const zLocal = (0.5 - u) * chord;
      const yLocal = profileY[p] * thick;

      const zRot = zLocal * cosT - yLocal * sinT;
      const yRot = zLocal * sinT + yLocal * cosT;

      positions.push(x, yBase + yRot, zCenter + zRot);
      uvs.push(f, u);
    }
  }

  for (let s = 0; s < spanFractions.length - 1; s++) {
    const rowA = s * ringCount;
    const rowB = (s + 1) * ringCount;
    for (let p = 0; p < ringCount - 1; p++) {
      const a = rowA + p;
      const b = rowA + p + 1;
      const c = rowB + p;
      const d = rowB + p + 1;
      if (side === 1) {
        indices.push(a, b, c, b, d, c);
      } else {
        indices.push(a, c, b, b, c, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/* ============================================================================
 * 1903 — Wright Flyer I (Museum-Grade Procedural Biplane)
 * ========================================================================== */

function makeLinenWingTexture(livery?: LiveryPalette): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#efe3c6';
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = 'rgba(130, 96, 54, 0.08)';
  ctx.lineWidth = 1;
  for (let y = 0; y < 256; y += 6) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  for (let x = 16; x < 512; x += 26) {
    ctx.fillStyle = 'rgba(118, 78, 38, 0.26)';
    ctx.fillRect(x, 0, 3, 256);
    ctx.fillStyle = 'rgba(255, 250, 236, 0.24)';
    ctx.fillRect(x + 3, 0, 2, 256);
  }
  ctx.fillStyle = 'rgba(110, 72, 34, 0.24)';
  ctx.fillRect(0, 12, 512, 8);
  ctx.fillRect(0, 236, 512, 6);

  // Restrained commemorative double wingtip rib stripes (~10% outer edges) when festival livery is active
  if (livery?.active) {
    ctx.save();
    ctx.globalAlpha = 0.86;
    ctx.fillStyle = livery.primary;
    ctx.fillRect(14, 0, 14, 256);
    ctx.fillRect(484, 0, 14, 256);
    ctx.fillStyle = livery.foil;
    ctx.fillRect(32, 0, 5, 256);
    ctx.fillRect(475, 0, 5, 256);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createCamberedWingGeometry(span: number, chord: number, camber: number, thickness: number): THREE.BufferGeometry {
  const segX = 24;
  const segZ = 14;
  const geo = new THREE.BoxGeometry(span, thickness, chord, segX, 1, segZ);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const u = (chord / 2 - z) / chord;
    const arch = Math.sin(Math.PI * Math.max(0, Math.min(1, u))) * camber;
    const taperY = 0.45 + 0.55 * Math.sin(Math.PI * Math.max(0.05, Math.min(0.98, u)));
    pos.setY(i, pos.getY(i) * taperY + arch);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createWrightFlyerModel(festival: FestivalId = 'none'): ProceduralAircraftResult {
  const livery = resolveLivery(festival);
  const root = new THREE.Group();
  const textures: THREE.Texture[] = [];
  const linenWingTex = makeLinenWingTexture(livery);
  const linenPlainTex = livery.active ? makeLinenWingTexture() : linenWingTex;
  const linenBumpTex = makeLinenBumpTexture();
  textures.push(linenWingTex, linenBumpTex);
  if (linenPlainTex !== linenWingTex) textures.push(linenPlainTex);

  const wingLinenMat = new THREE.MeshStandardMaterial({
    map: linenWingTex,
    bumpMap: linenBumpTex,
    bumpScale: 0.004,
    roughness: 0.86,
    metalness: 0.02,
  });
  const linenMat =
    linenPlainTex === linenWingTex
      ? wingLinenMat
      : new THREE.MeshStandardMaterial({
          map: linenPlainTex,
          bumpMap: linenBumpTex,
          bumpScale: 0.004,
          roughness: 0.86,
          metalness: 0.02,
        });
  const woodMat = new THREE.MeshStandardMaterial({ color: '#734722', roughness: 0.72, metalness: 0.05 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: '#4e2e14', roughness: 0.65, metalness: 0.08 });
  const metalMat = new THREE.MeshStandardMaterial({ color: '#4a433b', roughness: 0.42, metalness: 0.62 });
  const collarMat = new THREE.MeshStandardMaterial({
    color: livery.active ? livery.foil : '#7c5d36',
    roughness: 0.34,
    metalness: 0.68,
  });
  const wireMat = new THREE.LineBasicMaterial({ color: '#5a442c', transparent: true, opacity: 0.48 });

  const span = 1.62;
  const chord = 0.27;
  const gapY = 0.24;

  const wingUpper = new THREE.Group();
  wingUpper.name = 'wing_upper';
  const upperMesh = new THREE.Mesh(createCamberedWingGeometry(span, chord, 0.026, 0.012), wingLinenMat);
  upperMesh.position.set(0, gapY / 2, 0);
  wingUpper.add(upperMesh);
  root.add(wingUpper);

  const wingLower = new THREE.Group();
  wingLower.name = 'wing_lower';
  const lowerMesh = new THREE.Mesh(createCamberedWingGeometry(span, chord, 0.024, 0.012), wingLinenMat);
  lowerMesh.position.set(0, -gapY / 2, 0);
  wingLower.add(lowerMesh);

  const engineBlock = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.075, 0.12), metalMat);
  engineBlock.position.set(0.11, -gapY / 2 + 0.048, 0.01);
  wingLower.add(engineBlock);

  const radiator = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.14, 0.055), woodMat);
  radiator.position.set(0.16, -gapY / 2 + 0.08, 0.07);
  wingLower.add(radiator);

  const cradle = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.025, 0.20), darkWoodMat);
  cradle.position.set(-0.08, -gapY / 2 + 0.025, 0.02);
  wingLower.add(cradle);
  root.add(wingLower);

  const strutsGroup = new THREE.Group();
  strutsGroup.name = 'struts';
  const strutXPositions = [-0.74, -0.49, -0.24, 0.24, 0.49, 0.74];
  const strutZPositions = [-chord * 0.34, chord * 0.34];
  const strutGeo = new THREE.CylinderGeometry(0.0055, 0.0055, gapY, 8);
  const collarGeo = new THREE.CylinderGeometry(0.0072, 0.0072, 0.014, 8);

  for (const sx of strutXPositions) {
    for (const sz of strutZPositions) {
      const strut = new THREE.Mesh(strutGeo, woodMat);
      strut.position.set(sx, 0, sz);
      strutsGroup.add(strut);
      if (livery.active) {
        const topCollar = new THREE.Mesh(collarGeo, collarMat);
        topCollar.position.set(sx, gapY / 2 - 0.012, sz);
        const botCollar = new THREE.Mesh(collarGeo, collarMat);
        botCollar.position.set(sx, -gapY / 2 + 0.012, sz);
        strutsGroup.add(topCollar, botCollar);
      }
    }
  }
  const wirePoints: THREE.Vector3[] = [];
  for (let i = 0; i < strutXPositions.length - 1; i++) {
    const x0 = strutXPositions[i];
    const x1 = strutXPositions[i + 1];
    for (const sz of strutZPositions) {
      wirePoints.push(
        new THREE.Vector3(x0, -gapY / 2, sz),
        new THREE.Vector3(x1, gapY / 2, sz),
        new THREE.Vector3(x0, gapY / 2, sz),
        new THREE.Vector3(x1, -gapY / 2, sz)
      );
    }
  }
  strutsGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(wirePoints), wireMat));
  root.add(strutsGroup);

  const skidsGroup = new THREE.Group();
  skidsGroup.name = 'skids';
  for (const sx of [-0.17, 0.17]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx, -gapY / 2 - 0.11, -0.18),
      new THREE.Vector3(sx, -gapY / 2 - 0.11, 0.20),
      new THREE.Vector3(sx, -gapY / 2 - 0.05, 0.44),
      new THREE.Vector3(sx, -gapY / 2 + 0.01, 0.56),
    ]);
    skidsGroup.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.007, 8, false), woodMat));
    for (const bz of [-0.08, 0.09]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.11, 8), woodMat);
      post.position.set(sx, -gapY / 2 - 0.055, bz);
      skidsGroup.add(post);
    }
  }
  const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.36, 8), woodMat);
  crossbar.rotation.z = Math.PI / 2;
  crossbar.position.set(0, -gapY / 2 - 0.105, 0.02);
  skidsGroup.add(crossbar);
  root.add(skidsGroup);

  const canardGroup = new THREE.Group();
  canardGroup.name = 'canard';
  const cTop = new THREE.Mesh(createCamberedWingGeometry(0.42, 0.11, 0.009, 0.008), linenMat);
  cTop.position.set(0, -gapY / 2 + 0.04, 0.54);
  const cBot = new THREE.Mesh(createCamberedWingGeometry(0.42, 0.11, 0.009, 0.008), linenMat);
  cBot.position.set(0, -gapY / 2 - 0.035, 0.54);
  canardGroup.add(cTop, cBot);
  for (const cx of [-0.16, 0, 0.16]) {
    const cStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.08, 8), woodMat);
    cStrut.position.set(cx, -gapY / 2 + 0.002, 0.54);
    canardGroup.add(cStrut);
  }
  for (const bx of [-0.15, 0.15]) {
    const boomCurve = new THREE.LineCurve3(
      new THREE.Vector3(bx, gapY / 2, chord * 0.42),
      new THREE.Vector3(bx, -gapY / 2 + 0.04, 0.52)
    );
    canardGroup.add(new THREE.Mesh(new THREE.TubeGeometry(boomCurve, 6, 0.0045, 6, false), woodMat));
  }
  root.add(canardGroup);

  const rudderGroup = new THREE.Group();
  rudderGroup.name = 'rudder';
  const rudderBladeGeo = new THREE.BoxGeometry(0.008, 0.26, 0.11);
  const rLeft = new THREE.Mesh(rudderBladeGeo, linenMat);
  rLeft.position.set(-0.045, 0.01, -0.58);
  const rRight = new THREE.Mesh(rudderBladeGeo, linenMat);
  rRight.position.set(0.045, 0.01, -0.58);
  rudderGroup.add(rLeft, rRight);
  for (const tx of [-0.14, 0.14]) {
    const topBoom = new THREE.LineCurve3(new THREE.Vector3(tx, gapY / 2, -chord * 0.42), new THREE.Vector3(tx * 0.34, 0.09, -0.56));
    const botBoom = new THREE.LineCurve3(new THREE.Vector3(tx, -gapY / 2, -chord * 0.42), new THREE.Vector3(tx * 0.34, -0.08, -0.56));
    rudderGroup.add(new THREE.Mesh(new THREE.TubeGeometry(topBoom, 6, 0.0045, 6, false), woodMat));
    rudderGroup.add(new THREE.Mesh(new THREE.TubeGeometry(botBoom, 6, 0.0045, 6, false), woodMat));
  }
  root.add(rudderGroup);

  const propGroup = new THREE.Group();
  propGroup.name = 'propeller';
  const spinNodes: ProceduralAircraftResult['spinNodes'] = [];
  const createWoodenProp = () => {
    const p = new THREE.Group();
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.022, 12), metalMat);
    hub.rotation.x = Math.PI / 2;
    p.add(hub);
    const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.25, 0.006), darkWoodMat);
    b1.rotation.y = 0.22;
    p.add(b1);
    return p;
  };
  for (const [px, dir] of [[-0.28, 1], [0.28, -1]] as const) {
    const prop = createWoodenProp();
    prop.position.set(px, 0.01, -chord * 0.56);
    propGroup.add(prop);
    spinNodes.push({ node: prop, axis: 'z', speed: 7.5 * dir });
    const chain = new THREE.LineCurve3(new THREE.Vector3(0.08, -gapY / 2 + 0.04, -0.02), new THREE.Vector3(px, 0.01, -chord * 0.48));
    propGroup.add(new THREE.Mesh(new THREE.TubeGeometry(chain, 6, 0.004, 6, false), metalMat));
  }
  root.add(propGroup);

  const parts: Record<string, THREE.Object3D> = {
    wing_upper: wingUpper,
    wing_lower: wingLower,
    struts: strutsGroup,
    skids: skidsGroup,
    canard: canardGroup,
    rudder: rudderGroup,
    propeller: propGroup,
  };
  const basePos: Record<string, THREE.Vector3> = {};
  for (const [k, obj] of Object.entries(parts)) basePos[k] = obj.position.clone();

  return {
    root,
    parts,
    basePos,
    explodeOffsets: {
      wing_upper: [0, 0.22, 0],
      wing_lower: [0, -0.05, 0],
      struts: [0, 0.07, 0],
      skids: [0, -0.22, 0],
      canard: [0, 0, 0.22],
      rudder: [0, 0.04, -0.24],
      propeller: [0, 0, -0.18],
    },
    spinNodes,
    textures,
  };
}

/* ============================================================================
 * 1935 — Golden-Age NACA 2412 Cantilever Stressed-Skin Monoplane
 * (NACA cowling + 7-cyl radial engine, riveted aluminum skin, framed greenhouse
 * canopy, true NACA 2412 tapered wing with ailerons/flaps, spatted landing gear)
 * ========================================================================== */

function makeMonoplaneFuselageTexture(livery: LiveryPalette): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  // Brushed vintage champagne aluminum skin
  ctx.fillStyle = '#e5dcc8';
  ctx.fillRect(0, 0, 512, 1024);

  // Subtle metallic panel tone variation along fuselage stations
  for (let y = 0; y < 1024; y += 96) {
    ctx.fillStyle = (y / 96) % 2 === 0 ? 'rgba(255,250,238,0.22)' : 'rgba(130,104,72,0.08)';
    ctx.fillRect(0, y, 512, 96);
    ctx.strokeStyle = 'rgba(72, 52, 32, 0.24)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();

    // Rivet dots along panel seams
    ctx.fillStyle = 'rgba(65, 45, 28, 0.28)';
    for (let x = 8; x < 512; x += 16) {
      ctx.fillRect(x, y + 3, 2, 2);
      ctx.fillRect(x, y - 5, 2, 2);
    }
  }

  // Longitudinal stringer seams
  ctx.strokeStyle = 'rgba(72, 52, 32, 0.16)';
  ctx.lineWidth = 1;
  for (let x = 0; x < 512; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 1024);
    ctx.stroke();
  }

  // Anti-glare antique panel on upper nose deck (u around 256)
  ctx.fillStyle = livery.active ? livery.secondary : '#3c4734';
  ctx.fillRect(210, 620, 92, 330);

  // Classic Art-Deco speed lightning cheatline along left (128) & right (384) flanks
  for (const fx of [128, 384]) {
    ctx.fillStyle = livery.primary;
    ctx.beginPath();
    ctx.moveTo(fx - 14, 920);
    ctx.lineTo(fx + 14, 920);
    ctx.lineTo(fx + 5, 110);
    ctx.lineTo(fx - 5, 110);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = livery.active ? livery.foil : '#3c4734';
    ctx.fillRect(fx - 3, 140, 6, 760);

    // Vintage NACA side registration markings + commemorative crest
    ctx.save();
    ctx.translate(fx + (fx < 256 ? 26 : -26), 340);
    ctx.rotate(fx < 256 ? Math.PI / 2 : -Math.PI / 2);
    ctx.fillStyle = '#2b1d11';
    ctx.font = 'bold 20px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('NACA · 2412', 0, 0);
    if (livery.active) {
      ctx.fillStyle = livery.primary;
      ctx.beginPath();
      ctx.arc(-84, -6, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = livery.foil;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeMonoplaneWingTexture(livery: LiveryPalette): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Warm stressed-skin aluminum wing
  ctx.fillStyle = '#dfd4bc';
  ctx.fillRect(0, 0, 512, 512);

  // Brushed aluminum leading edge band (v near 0)
  ctx.fillStyle = '#cbbca0';
  ctx.fillRect(0, 0, 512, 86);

  // Spanwise spar rivet lines
  for (const y of [86, 178, 342]) {
    ctx.strokeStyle = 'rgba(72, 52, 32, 0.34)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();

    ctx.fillStyle = 'rgba(65, 45, 28, 0.32)';
    for (let x = 6; x < 512; x += 14) {
      ctx.fillRect(x, y + 4, 2, 2);
    }
  }

  // Chordwise rib lines
  for (let x = 28; x < 512; x += 48) {
    ctx.strokeStyle = 'rgba(72, 52, 32, 0.22)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }

  // Distinct Aileron (outer 50%-92%) & Split Flap (inner 10%-48%) seams
  ctx.strokeStyle = '#3a2717';
  ctx.lineWidth = 3;
  // Flap box
  ctx.strokeRect(48, 354, 194, 146);
  // Aileron box
  ctx.strokeRect(256, 366, 206, 134);

  // Vintage commemorative trim stripe near wingtip
  ctx.fillStyle = livery.primary;
  ctx.fillRect(422, 0, 28, 512);
  ctx.fillStyle = livery.active ? livery.foil : '#3c4734';
  ctx.fillRect(454, 0, 10, 512);

  // Dark walkway mat near wing root
  ctx.fillStyle = 'rgba(43, 29, 17, 0.42)';
  ctx.fillRect(16, 110, 56, 210);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createMonoplane1935Model(festival: FestivalId = 'none'): ProceduralAircraftResult {
  const livery = resolveLivery(festival);
  const root = new THREE.Group();
  const textures: THREE.Texture[] = [];
  const fuseTex = makeMonoplaneFuselageTexture(livery);
  const wingTex = makeMonoplaneWingTexture(livery);
  const aluBumpTex = makeAluminumPanelBumpTexture();
  textures.push(fuseTex, wingTex, aluBumpTex);

  const fuseMat = new THREE.MeshPhysicalMaterial({
    map: fuseTex,
    bumpMap: aluBumpTex,
    bumpScale: 0.0025,
    roughness: 0.36,
    metalness: 0.28,
    clearcoat: 0.22,
    clearcoatRoughness: 0.34,
  });
  const wingMat = new THREE.MeshPhysicalMaterial({
    map: wingTex,
    bumpMap: aluBumpTex,
    bumpScale: 0.0025,
    roughness: 0.38,
    metalness: 0.26,
    clearcoat: 0.22,
    clearcoatRoughness: 0.34,
  });
  const cowlMat = new THREE.MeshStandardMaterial({
    color: livery.primary,
    roughness: 0.34,
    metalness: 0.35,
  });
  const oliveMat = new THREE.MeshStandardMaterial({
    color: livery.active ? livery.secondary : '#3c4734',
    roughness: 0.48,
    metalness: 0.14,
  });
  const chromeMat = new THREE.MeshStandardMaterial({ color: '#cfc4ae', roughness: 0.22, metalness: 0.78 });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#b48341', roughness: 0.28, metalness: 0.74 });
  const ironMat = new THREE.MeshStandardMaterial({ color: '#3b322a', roughness: 0.46, metalness: 0.66 });
  const copperMat = new THREE.MeshStandardMaterial({ color: '#9c5b32', roughness: 0.38, metalness: 0.65 });
  const tireMat = new THREE.MeshStandardMaterial({ color: '#241e19', roughness: 0.88, metalness: 0.05 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#2c3532',
    roughness: 0.14,
    metalness: 0.48,
    transparent: true,
    opacity: 0.82,
  });
  const navRedMat = new THREE.MeshStandardMaterial({ color: '#9e3824', emissive: '#5a1b10', roughness: 0.25 });
  const navGreenMat = new THREE.MeshStandardMaterial({ color: '#3d6b44', emissive: '#1e3c23', roughness: 0.25 });

  // 1. Streamlined Stressed-Skin Fuselage + NACA Cowling + 7-Cylinder Radial Engine
  const fuselageGroup = new THREE.Group();
  fuselageGroup.name = 'fuselage';

  const fusePts: THREE.Vector2[] = [
    new THREE.Vector2(0.002, -0.66),
    new THREE.Vector2(0.022, -0.60),
    new THREE.Vector2(0.044, -0.44),
    new THREE.Vector2(0.072, -0.22),
    new THREE.Vector2(0.098, 0.04),
    new THREE.Vector2(0.106, 0.28),
    new THREE.Vector2(0.102, 0.44),
    new THREE.Vector2(0.088, 0.47),
  ];
  const fuseGeo = new THREE.LatheGeometry(fusePts, 32);
  fuseGeo.rotateX(Math.PI / 2);
  // Slightly oval cross-section (taller than wide, classic 1930s fuselage)
  fuseGeo.scale(0.92, 1.08, 1);
  fuselageGroup.add(new THREE.Mesh(fuseGeo, fuseMat));

  // Authentic NACA Cowling (curved aerodynamic ring around radial engine)
  const cowlPts: THREE.Vector2[] = [
    new THREE.Vector2(0.094, 0.42),
    new THREE.Vector2(0.106, 0.46),
    new THREE.Vector2(0.108, 0.54),
    new THREE.Vector2(0.096, 0.60),
    new THREE.Vector2(0.074, 0.615),
    new THREE.Vector2(0.068, 0.59),
    new THREE.Vector2(0.074, 0.48),
  ];
  const cowlGeo = new THREE.LatheGeometry(cowlPts, 32);
  cowlGeo.rotateX(Math.PI / 2);
  fuselageGroup.add(new THREE.Mesh(cowlGeo, cowlMat));

  // Polished metallic front cowl lip ring
  const cowlLip = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.006, 10, 28), chromeMat);
  cowlLip.position.z = 0.608;
  fuselageGroup.add(cowlLip);

  // Dark engine firewall backing + 7-cylinder finned radial engine visible inside NACA cowl
  const engineBack = new THREE.Mesh(new THREE.CircleGeometry(0.088, 24), ironMat);
  engineBack.position.z = 0.50;
  fuselageGroup.add(engineBack);

  const crankcase = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.065, 16), chromeMat);
  crankcase.rotation.x = Math.PI / 2;
  crankcase.position.z = 0.55;
  fuselageGroup.add(crankcase);

  for (let c = 0; c < 7; c++) {
    const ang = (c / 7) * Math.PI * 2 + Math.PI / 2;
    const cylGroup = new THREE.Group();
    cylGroup.rotation.z = ang;
    cylGroup.position.z = 0.548;

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.011, 0.068, 10), ironMat);
    barrel.position.y = 0.048;
    cylGroup.add(barrel);

    // Cooling fins on each cylinder
    for (let f = 0; f < 4; f++) {
      const fin = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.0035, 10), chromeMat);
      fin.position.y = 0.032 + f * 0.011;
      cylGroup.add(fin);
    }
    // Rocker head
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.012, 0.018), copperMat);
    head.position.y = 0.082;
    cylGroup.add(head);
    fuselageGroup.add(cylGroup);
  }

  // Twin copper exhaust pipes sweeping out below cowling
  for (const sx of [-0.046, 0.046]) {
    const exhCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx, -0.055, 0.50),
      new THREE.Vector3(sx * 1.15, -0.095, 0.42),
      new THREE.Vector3(sx * 1.1, -0.108, 0.28),
    ]);
    fuselageGroup.add(new THREE.Mesh(new THREE.TubeGeometry(exhCurve, 10, 0.0075, 8, false), copperMat));
  }

  // Ventral oil-cooler intake scoop
  const oilScoop = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.026, 0.12), oliveMat);
  oilScoop.position.set(0, -0.105, 0.22);
  fuselageGroup.add(oilScoop);

  // Dorsal radio mast + taut antenna wire to tail fin
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.004, 0.09, 8), ironMat);
  mast.position.set(0, 0.145, -0.08);
  mast.rotation.x = -0.16;
  fuselageGroup.add(mast);

  const wireGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0.186, -0.09),
    new THREE.Vector3(0, 0.215, -0.58),
  ]);
  fuselageGroup.add(new THREE.Line(wireGeo, new THREE.LineBasicMaterial({ color: '#4a3622', transparent: true, opacity: 0.65 })));
  root.add(fuselageGroup);

  // 2. Multi-Pane Framed Greenhouse Canopy (authentic 1930s aluminum ribs)
  const canopyGroup = new THREE.Group();
  canopyGroup.name = 'canopy';

  // Inner cabin floor + pilot seat headrest
  const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.068, 0.018), cowlMat);
  seatBack.position.set(0, 0.095, -0.01);
  seatBack.rotation.x = -0.18;
  canopyGroup.add(seatBack);

  const dash = new THREE.Mesh(new THREE.BoxGeometry(0.086, 0.036, 0.032), ironMat);
  dash.position.set(0, 0.095, 0.18);
  canopyGroup.add(dash);

  // Greenhouse glass enclosure
  const canopyGeo = new THREE.SphereGeometry(0.082, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.56);
  canopyGeo.scale(0.84, 0.92, 2.35);
  const canopyGlass = new THREE.Mesh(canopyGeo, glassMat);
  canopyGlass.position.set(0, 0.084, 0.06);
  canopyGroup.add(canopyGlass);

  // Aluminum greenhouse window frame hoops
  for (const [fz, scaleY, scaleX] of [
    [0.19, 0.72, 0.74],
    [0.11, 0.96, 0.85],
    [0.01, 0.94, 0.84],
    [-0.08, 0.76, 0.72],
  ] as const) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.081, 0.0042, 8, 22, Math.PI), chromeMat);
    hoop.scale.set(scaleX, scaleY, 1);
    hoop.position.set(0, 0.086, fz);
    canopyGroup.add(hoop);
  }
  // Longitudinal canopy spine bar
  const spineBar = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.008, 0.34), chromeMat);
  spineBar.position.set(0, 0.158, 0.055);
  canopyGroup.add(spineBar);
  root.add(canopyGroup);

  // 3. True NACA 2412 Cantilever Tapered Low Wing + Fairings + Pitot + Nav Lights
  const wingGroup = new THREE.Group();
  wingGroup.name = 'wing';

  const halfSpan = 0.78;
  const wingOpts = {
    halfSpan,
    rootChord: 0.28,
    tipChord: 0.135,
    sweepBack: 0.045,
    dihedralY: 0.055,
    rootThick: 0.036,
    tipThick: 0.016,
    camber: 0.22,
    roundedTip: true,
  };
  const leftWing = new THREE.Mesh(createLoftedAirfoilWing({ ...wingOpts, side: -1 }), wingMat);
  const rightWing = new THREE.Mesh(createLoftedAirfoilWing({ ...wingOpts, side: 1 }), wingMat);
  leftWing.position.set(0, -0.055, 0.13);
  rightWing.position.set(0, -0.055, 0.13);
  wingGroup.add(leftWing, rightWing);

  // Wing-root aerodynamic fairings
  for (const side of [-1, 1] as const) {
    const fillet = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.038, 0.27, 12), oliveMat);
    fillet.rotation.x = Math.PI / 2;
    fillet.position.set(side * 0.085, -0.044, 0.12);
    wingGroup.add(fillet);
  }

  // Wingtip navigation lights (red port, green starboard)
  const portLight = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 10), navRedMat);
  portLight.position.set(-halfSpan * 0.985, -0.055 + 0.055, 0.13 - 0.01);
  const stbdLight = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 10), navGreenMat);
  stbdLight.position.set(halfSpan * 0.985, -0.055 + 0.055, 0.13 - 0.01);
  wingGroup.add(portLight, stbdLight);

  // Port-wing brass L-shaped pitot tube
  const pitotStem = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.0035, 0.045, 8), brassMat);
  pitotStem.position.set(-0.46, -0.048, 0.19);
  const pitotProbe = new THREE.Mesh(new THREE.CylinderGeometry(0.0025, 0.0025, 0.085, 8), brassMat);
  pitotProbe.rotation.x = Math.PI / 2;
  pitotProbe.position.set(-0.46, -0.068, 0.225);
  wingGroup.add(pitotStem, pitotProbe);
  root.add(wingGroup);

  // 4. Polished Brass Spinner + Variable-Pitch 2-Blade Metal Propeller
  const propGroup = new THREE.Group();
  propGroup.name = 'propeller';
  propGroup.position.set(0, 0, 0.625);

  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.072, 20), brassMat);
  spinner.rotation.x = Math.PI / 2;
  spinner.position.z = 0.032;
  propGroup.add(spinner);

  for (const dir of [-1, 1] as const) {
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(0, 0.02);
    bladeShape.quadraticCurveTo(0.022, 0.10, 0.016, 0.19);
    bladeShape.quadraticCurveTo(0, 0.215, -0.014, 0.19);
    bladeShape.quadraticCurveTo(-0.016, 0.09, 0, 0.02);
    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.004, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 1 });
    bladeGeo.translate(0, 0, -0.002);
    const blade = new THREE.Mesh(bladeGeo, chromeMat);
    blade.rotation.z = dir === 1 ? 0 : Math.PI;
    blade.rotation.y = 0.24 * dir;
    propGroup.add(blade);

    // Classic yellow-ochre prop warning tip
    const tipBand = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.018, 0.007), brassMat);
    tipBand.position.y = dir * 0.188;
    tipBand.rotation.y = 0.24 * dir;
    propGroup.add(tipBand);
  }
  root.add(propGroup);

  // 5. Classic 1935 Spatted (Wheel-Pants) Main Landing Gear + Tailwheel
  const gearGroup = new THREE.Group();
  gearGroup.name = 'landing_gear';

  for (const side of [-1, 1] as const) {
    // Streamlined fairings strut
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.155, 0.042), oliveMat);
    strut.position.set(side * 0.23, -0.125, 0.20);
    strut.rotation.z = side * 0.14;
    gearGroup.add(strut);

    // Teardrop wheel pant (spat)
    const spatGeo = new THREE.SphereGeometry(0.038, 18, 12);
    spatGeo.scale(0.68, 0.85, 2.35);
    const spat = new THREE.Mesh(spatGeo, cowlMat);
    spat.position.set(side * 0.245, -0.195, 0.20);
    gearGroup.add(spat);

    // Rubber tire peeking out beneath wheel spat
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.022, 18), tireMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(side * 0.245, -0.214, 0.205);
    gearGroup.add(wheel);
  }

  // Rear steerable tailwheel
  const tailStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.055, 8), ironMat);
  tailStrut.position.set(0, -0.04, -0.58);
  tailStrut.rotation.x = 0.28;
  const tailWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.012, 14), tireMat);
  tailWheel.rotation.z = Math.PI / 2;
  tailWheel.position.set(0, -0.068, -0.592);
  gearGroup.add(tailStrut, tailWheel);
  root.add(gearGroup);

  // 6. Cantilever Rounded Horizontal Stabilizer
  const hstabGroup = new THREE.Group();
  hstabGroup.name = 'hstab';
  const hOpts = {
    halfSpan: 0.26,
    rootChord: 0.135,
    tipChord: 0.072,
    sweepBack: 0.022,
    dihedralY: 0,
    rootThick: 0.014,
    tipThick: 0.007,
    camber: 0,
    roundedTip: true,
  };
  const hL = new THREE.Mesh(createLoftedAirfoilWing({ ...hOpts, side: -1 }), wingMat);
  const hR = new THREE.Mesh(createLoftedAirfoilWing({ ...hOpts, side: 1 }), wingMat);
  hL.position.set(0, 0.012, -0.56);
  hR.position.set(0, 0.012, -0.56);
  hstabGroup.add(hL, hR);
  root.add(hstabGroup);

  // 7. Classic Rounded 1930s Vertical Tail Fin & Rudder
  const vstabGroup = new THREE.Group();
  vstabGroup.name = 'vstab';
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(-0.20, 0);
  finShape.quadraticCurveTo(-0.23, 0.11, -0.18, 0.21);
  finShape.quadraticCurveTo(-0.12, 0.23, -0.07, 0.18);
  finShape.lineTo(0, 0);
  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.014,
    bevelEnabled: true,
    bevelSize: 0.004,
    bevelThickness: 0.004,
    bevelSegments: 2,
  });
  // rotateY(-PI/2) maps -X -> -Z (sweeping aft) and +Z depth -> -X
  finGeo.rotateY(-Math.PI / 2);
  finGeo.translate(0.007, 0.018, -0.44);
  vstabGroup.add(new THREE.Mesh(finGeo, oliveMat));

  // Vintage ochre rudder trim tab flush along the trailing edge of the fin
  const rudderStripe = new THREE.Mesh(new THREE.BoxGeometry(0.021, 0.145, 0.044), cowlMat);
  rudderStripe.position.set(0, 0.108, -0.628);
  vstabGroup.add(rudderStripe);
  root.add(vstabGroup);

  const parts: Record<string, THREE.Object3D> = {
    fuselage: fuselageGroup,
    canopy: canopyGroup,
    wing: wingGroup,
    propeller: propGroup,
    landing_gear: gearGroup,
    hstab: hstabGroup,
    vstab: vstabGroup,
  };
  const basePos: Record<string, THREE.Vector3> = {};
  for (const [k, obj] of Object.entries(parts)) basePos[k] = obj.position.clone();

  return {
    root,
    parts,
    basePos,
    explodeOffsets: {
      fuselage: [0, 0, 0],
      canopy: [0, 0.14, 0.04],
      wing: [0, -0.16, 0.02],
      propeller: [0, 0, 0.20],
      landing_gear: [0, -0.24, 0.04],
      hstab: [0, 0, -0.20],
      vstab: [0, 0.16, -0.20],
    },
    spinNodes: [{ node: propGroup, axis: 'z', speed: 12.5 }],
    textures,
  };
}

/* ============================================================================
 * 1968 — Museum-Grade Swept-Wing Twin-Turbofan Jetliner
 * (6-pane angled flight deck, doors & panel seams, lofted supercritical wings,
 * 3 pairs of underwing flap-track canoes, curved lathe turbofan nacelles with
 * 14-blade spinning fans & spiral spinners, VHF antennas, APU exhaust)
 * ========================================================================== */

function makeJetlinerFuselageTexture(livery: LiveryPalette): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  // Lofted Fuselage UV with flipY=true & uniform Z in [-0.82, +0.765]:
  // u (x) wraps circumference (0/512=bottom belly, 128=right flank, 256=top crown, 384=left flank)
  // canvas y=0 -> nose radome tip (+0.765), canvas y=1024 -> APU tailcone (-0.82)
  ctx.fillStyle = '#f5eee0';
  ctx.fillRect(0, 0, 512, 1024);

  // Brushed champagne-aluminum lower belly
  ctx.fillStyle = '#d2c5ad';
  ctx.fillRect(0, 148, 96, 876);
  ctx.fillRect(416, 148, 96, 876);

  // Subtle dielectric radome nose cap ahead of weather-radar bulkhead (z > +0.625 -> canvas y < 90)
  ctx.fillStyle = '#efe5d0';
  ctx.fillRect(0, 0, 512, 88);

  // Subtle metallic circumferential fuselage frame seams
  ctx.strokeStyle = 'rgba(78, 58, 36, 0.13)';
  ctx.lineWidth = 1;
  for (let y = 176; y < 890; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  // Nose radome weather-radar bulkhead seam ring (z = +0.625 -> canvas y ~ 90)
  ctx.strokeStyle = 'rgba(56, 40, 24, 0.34)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 90);
  ctx.lineTo(512, 90);
  ctx.stroke();

  // Authentic commercial 6-pane wrap-around flight-deck windshield across angled windshield slope
  // Spans u = 154..358 (±72° around upper-front nose) at z = +0.50..+0.59 (canvas y = 113..162)
  const drawPane = (pts: [number, number][]) => {
    ctx.fillStyle = '#1f2628';
    ctx.beginPath();
    pts.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(232, 224, 206, 0.72)';
    ctx.lineWidth = 2.2;
    ctx.stroke();
  };

  // Center V-vee front windshields (#1R & #1L)
  drawPane([
    [224, 116],
    [253, 113],
    [253, 152],
    [221, 154],
  ]);
  drawPane([
    [259, 113],
    [288, 116],
    [291, 154],
    [259, 152],
  ]);
  // Mid wrap-around angled panes (#2R & #2L)
  drawPane([
    [188, 124],
    [219, 117],
    [216, 155],
    [186, 159],
  ]);
  drawPane([
    [293, 117],
    [324, 124],
    [326, 159],
    [296, 155],
  ]);
  // Side sliding cockpit windows (#3R & #3L, aligned with cabin window row)
  drawPane([
    [154, 132],
    [183, 125],
    [181, 160],
    [154, 162],
  ]);
  drawPane([
    [329, 125],
    [358, 132],
    [358, 162],
    [331, 160],
  ]);

  // Classic heritage double cheatline along both flanks (u=128 & u=384) with tapered nose swoop
  for (const fx of [128, 384]) {
    const isLeft = fx > 256;
    const towardTop = isLeft ? -1 : 1; // top crown is at u = 256

    ctx.fillStyle = livery.secondary;
    ctx.beginPath();
    ctx.moveTo(fx + towardTop * 2, 136);
    ctx.lineTo(fx + 7, 164);
    ctx.lineTo(fx + 7, 895);
    ctx.lineTo(fx - 7, 895);
    ctx.lineTo(fx - 7, 164);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = livery.primary;
    ctx.fillRect(fx - towardTop * 10 - 2, 162, 5, 733);
    if (livery.active) {
      ctx.fillStyle = livery.foil;
      ctx.fillRect(fx + towardTop * 7 - 1, 162, 2.5, 733);
    }

    // Cabin passenger window row just above cheatline (toward top crown u = 256)
    const wx = fx + towardTop * 18;
    for (let y = 216; y < 790; y += 22) {
      if (y > 462 && y < 514) continue; // overwing emergency exit space
      ctx.fillStyle = '#241a12';
      ctx.beginPath();
      ctx.roundRect(wx - 5, y, 10, 12, 3);
      ctx.fill();
      ctx.strokeStyle = 'rgba(245, 238, 224, 0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // L1 Forward & L2 Aft Cabin Doors + Overwing Emergency Exit Hatch
    ctx.strokeStyle = '#3a2614';
    ctx.lineWidth = 2;
    for (const dy of [172, 804]) {
      ctx.strokeRect(wx - 11, dy, 22, 34);
      ctx.fillStyle = '#241a12';
      ctx.fillRect(wx - 3, dy + 10, 6, 9);
    }
    ctx.strokeRect(wx - 9, 474, 18, 26);
    ctx.fillStyle = '#241a12';
    ctx.fillRect(wx - 3, 482, 6, 8);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeJetlinerWingTexture(livery: LiveryPalette): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#eae0cb';
  ctx.fillRect(0, 0, 512, 512);

  // Polished metallic leading-edge slat strip (v near 0)
  ctx.fillStyle = '#c8bca6';
  ctx.fillRect(0, 0, 512, 68);
  ctx.strokeStyle = 'rgba(65, 48, 30, 0.42)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 68);
  ctx.lineTo(512, 68);
  ctx.stroke();

  // Corogard dark-champagne center wing box panel
  ctx.fillStyle = 'rgba(130, 114, 92, 0.24)';
  ctx.fillRect(24, 90, 390, 230);

  // Wing fuel-tank rib lines & inspection access panels
  ctx.strokeStyle = 'rgba(72, 52, 32, 0.22)';
  ctx.lineWidth = 1.4;
  for (let x = 42; x < 490; x += 56) {
    ctx.beginPath();
    ctx.moveTo(x, 68);
    ctx.lineTo(x, 480);
    ctx.stroke();
  }

  // Spoilers, trailing-edge flaps & outboard ailerons
  ctx.strokeStyle = '#3a2717';
  ctx.lineWidth = 2.4;
  // Flap & spoiler divider line
  ctx.beginPath();
  ctx.moveTo(16, 336);
  ctx.lineTo(486, 356);
  ctx.stroke();
  // Individual flap / spoiler segments
  for (const fx of [120, 224, 330, 412]) {
    ctx.beginPath();
    ctx.moveTo(fx, 340);
    ctx.lineTo(fx, 506);
    ctx.stroke();
  }

  // No-step warning line
  ctx.strokeStyle = livery.primary;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(36, 128, 180, 178);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function drawJetlinerFinCrest(ctx: CanvasRenderingContext2D, livery: LiveryPalette) {
  if (!livery.active) return;
  ctx.save();
  ctx.translate(114, 72);
  ctx.strokeStyle = livery.foil;
  ctx.fillStyle = '#efe5cf';
  ctx.lineWidth = 2.5;

  switch (livery.id) {
    case 'national-day': {
      // 5-chevron ceremonial formation
      for (let i = 0; i < 5; i++) {
        const ox = (i - 2) * 11;
        const oy = Math.abs(i - 2) * 9;
        ctx.fillStyle = i === 2 ? livery.foil : '#efe5cf';
        ctx.beginPath();
        ctx.moveTo(ox, oy - 7);
        ctx.lineTo(ox + 5, oy + 4);
        ctx.lineTo(ox, oy + 1);
        ctx.lineTo(ox - 5, oy + 4);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case 'mid-autumn': {
      // Crescent & blossom dot
      ctx.fillStyle = livery.foil;
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = livery.secondary;
      ctx.beginPath();
      ctx.arc(7, -4, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#efe5cf';
      ctx.beginPath();
      ctx.arc(14, 10, 3.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'spring-festival': {
      // 5-petal plum blossom medallion
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
        ctx.fillStyle = '#efe5cf';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 11, Math.sin(a) * 11, 7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = livery.foil;
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'qingming-kite': {
      // Geometric diamond swallow kite
      ctx.fillStyle = '#efe5cf';
      ctx.beginPath();
      ctx.moveTo(0, -18);
      ctx.lineTo(18, 0);
      ctx.lineTo(0, 18);
      ctx.lineTo(-18, 0);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = livery.foil;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -16);
      ctx.lineTo(0, 16);
      ctx.moveTo(-16, 0);
      ctx.lineTo(16, 0);
      ctx.stroke();
      break;
    }
    case 'winter-holiday': {
      // 8-point Renaissance compass star
      ctx.fillStyle = livery.foil;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const r = i % 2 === 0 ? 20 : 7;
        const a = (i * Math.PI) / 4 - Math.PI / 2;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#efe5cf';
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    default: {
      // Aviation-day winged compass
      ctx.strokeStyle = '#efe5cf';
      ctx.beginPath();
      ctx.arc(0, 2, 12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = livery.foil;
      ctx.beginPath();
      ctx.moveTo(-24, 0);
      ctx.lineTo(0, -8);
      ctx.lineTo(24, 0);
      ctx.lineTo(0, 4);
      ctx.closePath();
      ctx.fill();
      break;
    }
  }
  ctx.restore();
}

function makeJetlinerFinTexture(livery: LiveryPalette): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = livery.secondary;
  ctx.fillRect(0, 0, 256, 256);

  // Diagonal classic retro livery bands
  ctx.fillStyle = livery.primary;
  ctx.beginPath();
  ctx.moveTo(0, 175);
  ctx.lineTo(256, 72);
  ctx.lineTo(256, 118);
  ctx.lineTo(0, 222);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#efe5cf';
  ctx.beginPath();
  ctx.moveTo(0, 222);
  ctx.lineTo(256, 118);
  ctx.lineTo(256, 136);
  ctx.lineTo(0, 240);
  ctx.closePath();
  ctx.fill();

  if (livery.active) {
    ctx.strokeStyle = livery.foil;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 173);
    ctx.lineTo(256, 70);
    ctx.stroke();
    drawJetlinerFinCrest(ctx, livery);
  }

  // Rudder hinge seam
  ctx.strokeStyle = 'rgba(20, 15, 10, 0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(76, 0);
  ctx.lineTo(76, 256);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAirlinerFuselageGeometry(): THREE.BufferGeometry {
  const zMin = -0.82;
  const zMax = 0.765;
  const zSteps = 96;
  const radialSegs = 44;

  const smoothstep = (e0: number, e1: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - e0) / Math.max(1e-6, e1 - e0)));
    return t * t * (3 - 2 * t);
  };

  const evalSection = (z: number) => {
    const R = 0.098;
    if (z < -0.34) {
      const s = Math.max(0, Math.min(1, (z - zMin) / (-0.34 - zMin)));
      const env = Math.pow(Math.sin(s * Math.PI * 0.5), 0.78);
      const yApu = 0.026;
      const yTop = THREE.MathUtils.lerp(yApu + 0.011, R, Math.pow(s, 0.62));
      const yBot = THREE.MathUtils.lerp(yApu - 0.011, -R, Math.pow(s, 1.15));
      const rx = THREE.MathUtils.lerp(0.011, R, env);
      return { yTop, yBot, rx, glassFlat: 0 };
    }
    if (z <= 0.36) {
      return { yTop: R, yBot: -R, rx: R, glassFlat: 0 };
    }
    const tau = Math.max(0, Math.min(1, (z - 0.36) / (zMax - 0.36)));
    const yTip = -0.024;

    // Blunt ellipsoidal lower chin (smooth rounded curve, never a sharp cone!)
    const chinFactor = Math.sqrt(Math.max(0, 1 - Math.pow(tau, 2.05)));
    const yBot = yTip - (R + yTip) * chinFactor;
    const rx = R * Math.pow(Math.max(0, 1 - Math.pow(tau, 2.0)), 0.52);

    // Upper profile: Cab crown (0.36..0.50) -> Angled windshield (0.50..0.605) -> Blunt weather radome (0.605..0.765)
    let yTop: number;
    if (z <= 0.50) {
      yTop = THREE.MathUtils.lerp(R, 0.083, smoothstep(0.36, 0.50, z));
    } else if (z <= 0.605) {
      yTop = THREE.MathUtils.lerp(0.083, 0.031, smoothstep(0.50, 0.605, z));
    } else {
      const rn = Math.max(0, Math.min(1, (z - 0.605) / (zMax - 0.605)));
      yTop = yTip + (0.031 - yTip) * Math.sqrt(Math.max(0, 1 - Math.pow(rn, 1.85)));
    }

    const glassFlat = Math.sin(smoothstep(0.48, 0.54, z) * (1 - smoothstep(0.56, 0.62, z)) * Math.PI * 0.5) * 0.09;
    return { yTop, yBot, rx: Math.max(0.0015, rx), glassFlat };
  };

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= zSteps; i++) {
    const lin = i / zSteps;
    // Dense quadratic ring clustering at the blunt radome tip so the nose hemisphere renders silky-smooth
    const shaped = lin < 0.76 ? lin : 0.76 + 0.24 * (1 - Math.pow(1 - (lin - 0.76) / 0.24, 2.3));
    const z = THREE.MathUtils.lerp(zMin, zMax, shaped);
    const vUv = (z - zMin) / (zMax - zMin);
    const { yTop, yBot, rx, glassFlat } = evalSection(z);
    const yc = 0.5 * (yTop + yBot);
    const ry = Math.max(0.0015, 0.5 * (yTop - yBot));

    for (let j = 0; j <= radialSegs; j++) {
      const uUv = j / radialSegs;
      const phi = uUv * Math.PI * 2;
      const x = rx * Math.sin(phi);
      let yRel = -Math.cos(phi);
      if (glassFlat > 0 && yRel > 0.35) {
        yRel -= glassFlat * Math.pow((yRel - 0.35) / 0.65, 1.4);
      }
      const y = yc + ry * yRel;
      positions.push(x, y, z);
      uvs.push(uUv, vUv);
    }
  }

  const rowStride = radialSegs + 1;
  for (let i = 0; i < zSteps; i++) {
    const rA = i * rowStride;
    const rB = (i + 1) * rowStride;
    for (let j = 0; j < radialSegs; j++) {
      const a = rA + j;
      const b = rB + j;
      const c = rB + j + 1;
      const d = rA + j + 1;
      indices.push(a, d, b, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function createJetlinerModel(festival: FestivalId = 'none'): ProceduralAircraftResult {
  const livery = resolveLivery(festival);
  const root = new THREE.Group();
  const textures: THREE.Texture[] = [];
  const fuseTex = makeJetlinerFuselageTexture(livery);
  const wingTex = makeJetlinerWingTexture(livery);
  const finTex = makeJetlinerFinTexture(livery);
  textures.push(fuseTex, wingTex, finTex);

  const fuseMat = new THREE.MeshPhysicalMaterial({
    map: fuseTex,
    roughness: 0.28,
    metalness: 0.16,
    clearcoat: 0.52,
    clearcoatRoughness: 0.18,
  });
  const wingMat = new THREE.MeshStandardMaterial({ map: wingTex, roughness: 0.38, metalness: 0.22 });
  const finMat = new THREE.MeshPhysicalMaterial({
    map: finTex,
    roughness: 0.34,
    metalness: 0.14,
    clearcoat: 0.36,
    clearcoatRoughness: 0.24,
  });
  const ochreMat = new THREE.MeshStandardMaterial({ color: livery.primary, roughness: 0.40, metalness: 0.18 });
  const nacelleMat = new THREE.MeshPhysicalMaterial({
    color: '#e2d7c1',
    roughness: 0.30,
    metalness: 0.24,
    clearcoat: 0.44,
    clearcoatRoughness: 0.22,
  });
  const metalMat = new THREE.MeshStandardMaterial({ color: '#8c8377', roughness: 0.24, metalness: 0.78 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: '#3b332b', roughness: 0.38, metalness: 0.65 });
  const fanMat = new THREE.MeshStandardMaterial({ color: '#272019', roughness: 0.42, metalness: 0.58 });
  const navRedMat = new THREE.MeshStandardMaterial({ color: '#9e3824', emissive: '#5a1b10', roughness: 0.25 });
  const navGreenMat = new THREE.MeshStandardMaterial({ color: '#3d6b44', emissive: '#1e3c23', roughness: 0.25 });

  // 1. Streamlined Asymmetric Pressurized Airliner Fuselage (blunt drooped radome + flight deck brow + upswept APU tailcone)
  const fuselageGroup = new THREE.Group();
  fuselageGroup.name = 'fuselage';
  const fuseGeo = createAirlinerFuselageGeometry();
  fuselageGroup.add(new THREE.Mesh(fuseGeo, fuseMat));

  // Metallic APU exhaust cone seated coaxially at upswept tailcone tip (y = +0.026)
  const apuPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.011, 0.028, 14), darkMetalMat);
  apuPipe.rotation.x = Math.PI / 2;
  apuPipe.position.set(0, 0.026, -0.824);
  fuselageGroup.add(apuPipe);

  // Flush swept trapezoidal dorsal & ventral VHF blade antennas (base embedded cleanly inside fuselage)
  const makeBladeAntenna = (height: number, chordBase: number, chordTip: number, sweepBack: number) => {
    const sh = new THREE.Shape();
    sh.moveTo(chordBase * 0.5, 0);
    sh.lineTo(-chordBase * 0.5, 0);
    sh.lineTo(-chordBase * 0.5 - sweepBack + (chordBase - chordTip), height);
    sh.lineTo(chordBase * 0.5 - sweepBack, height);
    sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.003, bevelEnabled: false });
    g.rotateY(-Math.PI / 2);
    g.translate(0.0015, 0, 0);
    return g;
  };

  const vhfTop = new THREE.Mesh(makeBladeAntenna(0.026, 0.036, 0.018, 0.016), nacelleMat);
  vhfTop.position.set(0, 0.091, 0.24);
  fuselageGroup.add(vhfTop);

  const satDome = new THREE.Mesh(new THREE.SphereGeometry(0.022, 14, 10), nacelleMat);
  satDome.scale.set(0.9, 0.48, 2.2);
  satDome.position.set(0, 0.095, -0.14);
  fuselageGroup.add(satDome);

  const vhfBot = new THREE.Mesh(makeBladeAntenna(0.026, 0.034, 0.016, 0.015), metalMat);
  vhfBot.scale.y = -1;
  vhfBot.position.set(0, -0.091, -0.22);
  fuselageGroup.add(vhfBot);

  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.008, 10, 10), ochreMat);
  beacon.position.set(0, 0.099, 0.08);
  fuselageGroup.add(beacon);
  root.add(fuselageGroup);

  // 2. Lofted Supercritical 28° Swept Wings + Flap-Track Canoes + Sculpted Winglets
  const wingGroup = new THREE.Group();
  wingGroup.name = 'wing';
  const halfSpan = 0.80;
  const sweep = 0.37;
  const dihedral = 0.062;

  const wingOpts = {
    halfSpan,
    rootChord: 0.27,
    tipChord: 0.082,
    sweepBack: sweep,
    dihedralY: dihedral,
    rootThick: 0.032,
    tipThick: 0.011,
    camber: 0.16,
    roundedTip: false,
  };
  const leftWing = new THREE.Mesh(createLoftedAirfoilWing({ ...wingOpts, side: -1 }), wingMat);
  const rightWing = new THREE.Mesh(createLoftedAirfoilWing({ ...wingOpts, side: 1 }), wingMat);
  leftWing.position.set(0, -0.042, 0.04);
  rightWing.position.set(0, -0.042, 0.04);
  wingGroup.add(leftWing, rightWing);

  // Sculpted aerodynamic wing-to-body belly fairing
  const fairingGeo = new THREE.SphereGeometry(0.095, 20, 14);
  fairingGeo.scale(1.12, 0.56, 2.35);
  const fairing = new THREE.Mesh(fairingGeo, nacelleMat);
  fairing.position.set(0, -0.056, 0.01);
  wingGroup.add(fairing);

  // 3 pairs of authentic underwing flap-track fairings ("canoes")
  const canoeGeo = new THREE.SphereGeometry(0.012, 12, 10);
  canoeGeo.scale(0.68, 0.72, 4.4);
  for (const side of [-1, 1] as const) {
    for (const frac of [0.28, 0.50, 0.70]) {
      const cx = side * halfSpan * frac;
      const cy = -0.042 + dihedral * frac - 0.018;
      const chordAt = THREE.MathUtils.lerp(0.27, 0.082, frac);
      const cz = 0.04 - sweep * frac - chordAt * 0.42;
      const canoe = new THREE.Mesh(canoeGeo, nacelleMat);
      canoe.position.set(cx, cy, cz);
      wingGroup.add(canoe);
    }

    // Swept sculpted blended winglet (rotateY(-PI/2) keeps -X sweeping aft to -Z)
    const wlShape = new THREE.Shape();
    wlShape.moveTo(0.036, 0);
    wlShape.lineTo(-0.042, 0);
    wlShape.lineTo(-0.095, 0.112);
    wlShape.lineTo(-0.056, 0.115);
    wlShape.closePath();
    const wlGeo = new THREE.ExtrudeGeometry(wlShape, {
      depth: 0.008,
      bevelEnabled: true,
      bevelSize: 0.002,
      bevelThickness: 0.002,
      bevelSegments: 2,
    });
    wlGeo.rotateY(-Math.PI / 2);
    wlGeo.translate(0.004, 0, 0);
    const wl = new THREE.Mesh(wlGeo, ochreMat);
    wl.position.set(side * (halfSpan - 0.004), -0.042 + dihedral - 0.002, 0.04 - sweep);
    wl.rotation.z = -side * 0.26;
    wingGroup.add(wl);

    // Wingtip navigation light
    const nav = new THREE.Mesh(new THREE.SphereGeometry(0.007, 10, 10), side === -1 ? navRedMat : navGreenMat);
    nav.position.set(side * halfSpan, -0.042 + dihedral + 0.006, 0.04 - sweep + 0.032);
    wingGroup.add(nav);
  }
  root.add(wingGroup);

  // 3. Sculpted Lathe High-Bypass Turbofan Nacelles + 14-Blade Spinning Fans + Spiral Spinners
  const engineGroup = new THREE.Group();
  engineGroup.name = 'propeller';
  const spinNodes: ProceduralAircraftResult['spinNodes'] = [];

  const cowlProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.038, -0.105),
    new THREE.Vector2(0.048, -0.06),
    new THREE.Vector2(0.056, 0.02),
    new THREE.Vector2(0.055, 0.095),
    new THREE.Vector2(0.047, 0.115),
    new THREE.Vector2(0.042, 0.108),
    new THREE.Vector2(0.044, 0.05),
  ];
  const nacelleGeo = new THREE.LatheGeometry(cowlProfile, 28);
  nacelleGeo.rotateX(Math.PI / 2);

  for (const side of [-1, 1] as const) {
    const eng = new THREE.Group();
    eng.position.set(side * 0.28, -0.095, 0.03);

    // Curved fan cowling
    eng.add(new THREE.Mesh(nacelleGeo, nacelleMat));

    // Metallic anti-ice intake lip ring
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.0475, 0.0052, 12, 28), metalMat);
    lip.position.z = 0.112;
    eng.add(lip);

    // Thrust-reverser dark seam band around mid nacelle
    const revSeam = new THREE.Mesh(new THREE.TorusGeometry(0.0555, 0.0018, 6, 28), darkMetalMat);
    revSeam.position.z = -0.015;
    eng.add(revSeam);

    // Dark recessed inner fan tunnel backing
    const ductBack = new THREE.Mesh(new THREE.CircleGeometry(0.043, 20), fanMat);
    ductBack.position.z = 0.068;
    eng.add(ductBack);

    // Inner core hot-section nozzle + central plug cone
    const hotNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.034, 0.075, 20), darkMetalMat);
    hotNozzle.rotation.x = Math.PI / 2;
    hotNozzle.position.z = -0.125;
    eng.add(hotNozzle);

    const plugCone = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.062, 16), metalMat);
    plugCone.rotation.x = -Math.PI / 2;
    plugCone.position.z = -0.175;
    eng.add(plugCone);

    // Sculpted swept wing-pylon strut tucked cleanly into the underside of the wing
    const pylonShape = new THREE.Shape();
    pylonShape.moveTo(0.045, 0.012);
    pylonShape.lineTo(-0.115, 0.012);
    pylonShape.lineTo(-0.165, 0.068);
    pylonShape.lineTo(-0.02, 0.068);
    pylonShape.closePath();
    const pylonGeo = new THREE.ExtrudeGeometry(pylonShape, { depth: 0.016, bevelEnabled: true, bevelSize: 0.0025, bevelThickness: 0.0025, bevelSegments: 1 });
    pylonGeo.rotateY(-Math.PI / 2);
    pylonGeo.translate(0.008, 0.006, 0);
    eng.add(new THREE.Mesh(pylonGeo, nacelleMat));

    // Spinning 14-blade turbofan rotor + metallic spinner
    const fan = new THREE.Group();
    fan.position.z = 0.088;
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.036, 14), darkMetalMat);
    spinner.rotation.x = Math.PI / 2;
    spinner.position.z = 0.012;
    fan.add(spinner);

    // White-ivory spinner tip accent for visible rotation
    const spinTip = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.004, 0.004), nacelleMat);
    spinTip.position.z = 0.024;
    fan.add(spinTip);

    const bladeGeo = new THREE.BoxGeometry(0.084, 0.009, 0.0035);
    for (let b = 0; b < 7; b++) {
      const blade = new THREE.Mesh(bladeGeo, fanMat);
      blade.rotation.z = (b * Math.PI) / 7;
      blade.rotation.x = 0.35;
      fan.add(blade);
    }
    eng.add(fan);
    spinNodes.push({ node: fan, axis: 'z', speed: 11.0 * side });
    engineGroup.add(eng);
  }
  root.add(engineGroup);

  // 4. Lofted Swept Horizontal Stabilizer
  const hstabGroup = new THREE.Group();
  hstabGroup.name = 'hstab';
  const hOpts = {
    halfSpan: 0.30,
    rootChord: 0.135,
    tipChord: 0.052,
    sweepBack: 0.125,
    dihedralY: 0.022,
    rootThick: 0.015,
    tipThick: 0.007,
    camber: 0,
    roundedTip: false,
  };
  const hLeft = new THREE.Mesh(createLoftedAirfoilWing({ ...hOpts, side: -1 }), wingMat);
  const hRight = new THREE.Mesh(createLoftedAirfoilWing({ ...hOpts, side: 1 }), wingMat);
  hLeft.position.set(0, 0.018, -0.62);
  hRight.position.set(0, 0.018, -0.62);
  hstabGroup.add(hLeft, hRight);
  root.add(hstabGroup);

  // 5. Tall Swept Vertical Fin with Heritage Livery + Dorsal Fillet
  const vstabGroup = new THREE.Group();
  vstabGroup.name = 'vstab';
  const finShape = new THREE.Shape();
  finShape.moveTo(0.08, 0);
  finShape.lineTo(-0.22, 0);
  finShape.lineTo(-0.34, 0.30);
  finShape.lineTo(-0.23, 0.30);
  finShape.lineTo(-0.02, 0.045);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelSize: 0.004,
    bevelThickness: 0.004,
    bevelSegments: 2,
  });
  // Normalize UVs on ExtrudeGeometry so livery texture maps cleanly
  const uvAttr = finGeo.attributes.uv;
  for (let i = 0; i < uvAttr.count; i++) {
    const u = (uvAttr.getX(i) + 0.35) / 0.44;
    const v = uvAttr.getY(i) / 0.31;
    uvAttr.setXY(i, u, v);
  }
  finGeo.rotateY(-Math.PI / 2);
  finGeo.translate(0.008, 0.038, -0.46);
  vstabGroup.add(new THREE.Mesh(finGeo, finMat));
  root.add(vstabGroup);

  const parts: Record<string, THREE.Object3D> = {
    fuselage: fuselageGroup,
    wing: wingGroup,
    propeller: engineGroup,
    hstab: hstabGroup,
    vstab: vstabGroup,
  };
  const basePos: Record<string, THREE.Vector3> = {};
  for (const [k, obj] of Object.entries(parts)) basePos[k] = obj.position.clone();

  return {
    root,
    parts,
    basePos,
    explodeOffsets: {
      fuselage: [0, 0, 0],
      wing: [0, -0.16, 0],
      propeller: [0, -0.26, 0.14],
      hstab: [0, 0, -0.22],
      vstab: [0, 0.18, -0.22],
    },
    spinNodes,
    textures,
  };
}

/* ============================================================================
 * 2005 — Museum-Grade Carbon-Composite Tailless S-Reflex Flying Wing UAV
 * (2x2 woven carbon-fiber texture, true S-reflex swept wing, articulated elevons
 * + servo horns & pushrods, optical FPV gimbal nose dome, GPS mast, brass pitot,
 * copper-stator brushless outrunner motor + CNC firewall + carbon pusher prop)
 * ========================================================================== */

function makeCarbonWingTexture(livery: LiveryPalette): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Warm charcoal-bronze composite base (never cold blue-black, blends with parchment)
  ctx.fillStyle = '#332b24';
  ctx.fillRect(0, 0, 512, 512);

  // Crisp 2x2 twill carbon-fiber weave pattern
  const step = 12;
  for (let y = 0; y < 512; y += step) {
    for (let x = 0; x < 512; x += step) {
      const diag = ((x + y) / step) % 2 === 0;
      ctx.fillStyle = diag ? 'rgba(92, 78, 62, 0.34)' : 'rgba(24, 18, 13, 0.38)';
      ctx.fillRect(x, y, step - 1, step - 1);
    }
  }

  // Parchment-ivory composite leading edge & center aero fairing accent
  ctx.fillStyle = '#d9ccb2';
  ctx.fillRect(0, 0, 512, 52);

  // Subtle spar reinforcement strip along 28% chord
  ctx.fillStyle = livery.primary;
  ctx.globalAlpha = 0.55;
  ctx.fillRect(0, 146, 512, 16);
  ctx.globalAlpha = 1;

  // Servo bay hatch outline & elevon hinge line (trailing 24% of chord)
  ctx.strokeStyle = '#c8b490';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(46, 392);
  ctx.lineTo(476, 392);
  ctx.stroke();

  // Servo pocket inspection hatch
  ctx.strokeStyle = 'rgba(220, 200, 165, 0.65)';
  ctx.lineWidth = 2;
  ctx.strokeRect(184, 276, 56, 74);

  // High-visibility commemorative wingtip stripes
  ctx.fillStyle = livery.primary;
  ctx.fillRect(410, 52, 34, 460);
  ctx.fillStyle = livery.active ? livery.foil : '#e6dac0';
  ctx.fillRect(448, 52, 12, 460);

  // Technical UAV stencil
  ctx.fillStyle = 'rgba(232, 218, 192, 0.72)';
  ctx.font = 'bold 20px monospace';
  ctx.fillText('UAV-05 // REFLEX', 56, 224);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createFlyingWing2005Model(festival: FestivalId = 'none'): ProceduralAircraftResult {
  const livery = resolveLivery(festival);
  const root = new THREE.Group();
  const textures: THREE.Texture[] = [];
  const carbonTex = makeCarbonWingTexture(livery);
  const carbonBumpTex = makeCarbonBumpTexture();
  textures.push(carbonTex, carbonBumpTex);

  const carbonMat = new THREE.MeshPhysicalMaterial({
    map: carbonTex,
    bumpMap: carbonBumpTex,
    bumpScale: 0.003,
    roughness: 0.38,
    metalness: 0.26,
    clearcoat: 0.40,
    clearcoatRoughness: 0.26,
  });
  const darkCarbonMat = new THREE.MeshStandardMaterial({ color: '#2b231c', roughness: 0.36, metalness: 0.32 });
  const podMat = new THREE.MeshStandardMaterial({ color: '#dfd3ba', roughness: 0.38, metalness: 0.16 });
  const oliveMat = new THREE.MeshStandardMaterial({
    color: livery.active ? livery.secondary : '#3f4a36',
    roughness: 0.46,
    metalness: 0.15,
  });
  const ochreMat = new THREE.MeshStandardMaterial({ color: livery.primary, roughness: 0.40, metalness: 0.22 });
  const foilMat = new THREE.MeshStandardMaterial({
    color: livery.active ? livery.foil : livery.primary,
    roughness: 0.32,
    metalness: 0.45,
  });
  const aluMat = new THREE.MeshStandardMaterial({ color: '#b8ac98', roughness: 0.26, metalness: 0.78 });
  const copperMat = new THREE.MeshStandardMaterial({ color: '#b56a36', roughness: 0.32, metalness: 0.75 });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#bd8a42', roughness: 0.28, metalness: 0.76 });
  const lensGlassMat = new THREE.MeshStandardMaterial({
    color: '#1b2626',
    roughness: 0.08,
    metalness: 0.65,
    transparent: true,
    opacity: 0.85,
  });

  // 1. True S-Reflex 28° Swept Tailless Flying Wing + Flush Servo Linkages + Embedded Pitot
  const wingGroup = new THREE.Group();
  wingGroup.name = 'wing';
  const halfSpan = 0.78;
  const sweep = 0.37;
  const dihedral = 0.025;
  const wingZOffset = 0.12;

  const wingOpts = {
    halfSpan,
    rootChord: 0.42,
    tipChord: 0.17,
    sweepBack: sweep,
    dihedralY: dihedral,
    rootThick: 0.044,
    tipThick: 0.017,
    camber: 0.14,
    reflex: 0.09,
    washoutRad: -0.05,
    roundedTip: false,
  };
  const leftWing = new THREE.Mesh(createLoftedAirfoilWing({ ...wingOpts, side: -1 }), carbonMat);
  const rightWing = new THREE.Mesh(createLoftedAirfoilWing({ ...wingOpts, side: 1 }), carbonMat);
  leftWing.position.set(0, 0, wingZOffset);
  rightWing.position.set(0, 0, wingZOffset);
  wingGroup.add(leftWing, rightWing);

  // Exact analytical surface evaluator matching createLoftedAirfoilWing so all wing hardware seats 100% flush
  const evalWingUpperPoint = (side: 1 | -1, f: number, u: number) => {
    const uc = Math.max(0, Math.min(1, u));
    const chord = THREE.MathUtils.lerp(wingOpts.rootChord, wingOpts.tipChord, f);
    const thick = THREE.MathUtils.lerp(wingOpts.rootThick, wingOpts.tipThick, f);
    const yt =
      5 *
      (0.2969 * Math.sqrt(uc) -
        0.126 * uc -
        0.3516 * uc * uc +
        0.2843 * uc * uc * uc -
        0.1015 * uc * uc * uc * uc);
    const yc =
      Math.sin(Math.PI * Math.pow(uc, 0.85)) * wingOpts.camber -
      Math.sin(Math.PI * 2 * uc) * wingOpts.reflex * uc;
    const zLocal = (0.5 - uc) * chord;
    const yLocal = (yc + yt) * thick;
    const twist = wingOpts.washoutRad * f;
    const cosT = Math.cos(twist);
    const sinT = Math.sin(twist);
    return new THREE.Vector3(
      side * f * halfSpan,
      dihedral * f + zLocal * sinT + yLocal * cosT,
      wingZOffset - sweep * f + zLocal * cosT - yLocal * sinT
    );
  };

  // Flush-mounted elevon servo fairings, swept control horns & connected stainless pushrods
  const hornShape = new THREE.Shape();
  hornShape.moveTo(0.010, -0.008);
  hornShape.lineTo(-0.010, -0.008);
  hornShape.lineTo(-0.004, 0.015);
  hornShape.lineTo(0.003, 0.015);
  hornShape.closePath();
  const hornGeo = new THREE.ExtrudeGeometry(hornShape, { depth: 0.0035, bevelEnabled: false });
  hornGeo.rotateY(-Math.PI / 2);
  hornGeo.translate(0.00175, 0, 0);

  for (const side of [-1, 1] as const) {
    const f = 0.44;
    const pFront = evalWingUpperPoint(side, f, 0.44);
    const pMid = evalWingUpperPoint(side, f, 0.53);
    const pRear = evalWingUpperPoint(side, f, 0.61);
    const surfPitch = Math.atan2(pFront.y - pRear.y, pFront.z - pRear.z);
    const surfRoll = side * Math.atan2(dihedral, halfSpan);

    // Streamlined servo cover embedded 7mm into the solid wing and tilted flush to local chord/dihedral slope
    const servoCover = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.014, 0.048), oliveMat);
    servoCover.position.set(pMid.x, pMid.y, pMid.z);
    servoCover.rotation.set(-surfPitch, 0, surfRoll);
    wingGroup.add(servoCover);

    // Servo output arm lug emerging from rear of servo fairing
    const armLug = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.014, 0.010), aluMat);
    armLug.position.set(pRear.x, pRear.y + 0.004, pRear.z);
    wingGroup.add(armLug);
    const armPin = new THREE.Vector3(pRear.x, pRear.y + 0.0095, pRear.z - 0.002);

    // Swept brass control horn rooted 8mm deep inside the elevon surface
    const pHorn = evalWingUpperPoint(side, f, 0.83);
    const horn = new THREE.Mesh(hornGeo, brassMat);
    horn.position.copy(pHorn);
    wingGroup.add(horn);
    const hornPin = new THREE.Vector3(pHorn.x, pHorn.y + 0.013, pHorn.z - 0.001);

    // Direct 3D pushrod connecting servo arm pin straight to elevon horn pin (zero gap)
    const rodCurve = new THREE.LineCurve3(armPin, hornPin);
    wingGroup.add(new THREE.Mesh(new THREE.TubeGeometry(rodCurve, 4, 0.0018, 8, false), aluMat));
  }

  // Port leading-edge pitot airspeed probe socketed 35mm deep into the solid wing leading edge
  const pitotLE = evalWingUpperPoint(-1, 0.30, 0.0);
  const pitotSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.0048, 0.0055, 0.022, 10), aluMat);
  pitotSleeve.rotation.x = Math.PI / 2;
  pitotSleeve.position.set(pitotLE.x, pitotLE.y - 0.001, pitotLE.z - 0.004);
  wingGroup.add(pitotSleeve);

  const pitotTube = new THREE.Mesh(new THREE.CylinderGeometry(0.0026, 0.0034, 0.088, 10), brassMat);
  pitotTube.rotation.x = Math.PI / 2;
  pitotTube.position.set(pitotLE.x, pitotLE.y - 0.001, pitotLE.z + 0.014);
  wingGroup.add(pitotTube);
  root.add(wingGroup);

  // 2. Custom-Mated Center Fuselage Pod (circular front gimbal collar r=0.036 & rear firewall collar r=0.033)
  const fuselageGroup = new THREE.Group();
  fuselageGroup.name = 'fuselage';

  const zPodRear = -0.134;
  const zPodFront = 0.358;
  const yPodAxis = 0.010;
  const evalPodRadii = (z: number) => {
    const s = Math.max(0, Math.min(1, (z - zPodRear) / (zPodFront - zPodRear)));
    const bulge = Math.pow(Math.sin(Math.PI * s), 0.72);
    const endRx = THREE.MathUtils.lerp(0.033, 0.036, s);
    const endRy = THREE.MathUtils.lerp(0.033, 0.036, s);
    return {
      rx: endRx + (0.112 - endRx) * bulge,
      ry: endRy + (0.052 - endRy) * bulge,
    };
  };

  const buildPodGeometry = () => {
    const zSegs = 40;
    const rSegs = 32;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= zSegs; i++) {
      const z = THREE.MathUtils.lerp(zPodRear, zPodFront, i / zSegs);
      const { rx, ry } = evalPodRadii(z);
      for (let j = 0; j <= rSegs; j++) {
        const phi = (j / rSegs) * Math.PI * 2;
        pos.push(rx * Math.sin(phi), yPodAxis - ry * Math.cos(phi), z);
      }
    }
    const stride = rSegs + 1;
    for (let i = 0; i < zSegs; i++) {
      const rA = i * stride;
      const rB = (i + 1) * stride;
      for (let j = 0; j < rSegs; j++) {
        const a = rA + j;
        const b = rB + j;
        const c = rB + j + 1;
        const d = rA + j + 1;
        idx.push(a, d, b, b, d, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  fuselageGroup.add(new THREE.Mesh(buildPodGeometry(), podMat));

  // Front & rear bulkhead caps on center pod
  const rearCap = new THREE.Mesh(new THREE.CircleGeometry(0.033, 24), darkCarbonMat);
  rearCap.rotation.y = Math.PI;
  rearCap.position.set(0, yPodAxis, zPodRear);
  fuselageGroup.add(rearCap);

  // Swept ventral hand-launch keel skid (top edge rooted deep at y = yPodAxis inside pod belly — zero floating corners)
  const skidShape = new THREE.Shape();
  skidShape.moveTo(0.24, yPodAxis);
  skidShape.lineTo(0.17, -0.050);
  skidShape.lineTo(-0.02, -0.052);
  skidShape.lineTo(-0.08, yPodAxis);
  skidShape.closePath();
  const skidGeo = new THREE.ExtrudeGeometry(skidShape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelSize: 0.002,
    bevelThickness: 0.002,
    bevelSegments: 1,
  });
  skidGeo.rotateY(-Math.PI / 2);
  skidGeo.translate(0.009, 0, 0);
  fuselageGroup.add(new THREE.Mesh(skidGeo, darkCarbonMat));

  // Nose FPV optical gimbal camera housing + smoked glass dome (mated flush to r=0.036 front collar)
  const gimbalBezel = new THREE.Mesh(new THREE.TorusGeometry(0.0335, 0.004, 10, 24), aluMat);
  gimbalBezel.position.set(0, yPodAxis, zPodFront);
  fuselageGroup.add(gimbalBezel);

  const gimbalBack = new THREE.Mesh(new THREE.CircleGeometry(0.034, 22), darkCarbonMat);
  gimbalBack.position.set(0, yPodAxis, zPodFront - 0.001);
  fuselageGroup.add(gimbalBack);

  const lensBody = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.024, 16), darkCarbonMat);
  lensBody.rotation.x = Math.PI / 2;
  lensBody.position.set(0, yPodAxis, zPodFront + 0.008);
  fuselageGroup.add(lensBody);

  const lensRing = new THREE.Mesh(new THREE.TorusGeometry(0.0155, 0.0028, 8, 18), copperMat);
  lensRing.position.set(0, yPodAxis, zPodFront + 0.020);
  fuselageGroup.add(lensRing);

  const noseDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.035, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.52),
    lensGlassMat
  );
  noseDome.rotation.x = Math.PI / 2;
  noseDome.position.set(0, yPodAxis, zPodFront - 0.001);
  fuselageGroup.add(noseDome);
  root.add(fuselageGroup);

  // 3. Conformal Carbon Avionics Canopy Hatch + Rooted GPS Mast & Coaxial Telemetry Antenna
  const canopyGroup = new THREE.Group();
  canopyGroup.name = 'canopy';

  const buildConformalCanopy = (offsetR: number, z0: number, z1: number, maxTheta: number) => {
    const zS = 24;
    const tS = 20;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= zS; i++) {
      const fz = i / zS;
      const z = THREE.MathUtils.lerp(z0, z1, fz);
      const { rx, ry } = evalPodRadii(z);
      const archZ = Math.sin(Math.PI * fz);
      const spanTheta = maxTheta * Math.pow(archZ, 0.45);
      for (let j = 0; j <= tS; j++) {
        const ft = (j / tS) * 2 - 1; // -1 .. +1
        const theta = ft * spanTheta;
        const domeLift = offsetR * Math.pow(Math.max(0, archZ * (1 - ft * ft * 0.85)), 0.45);
        // Sink outer boundary edge slightly (-0.0015) into pod so rim has zero floating gap
        const edgeSink = -0.0015 * (1 - archZ * (1 - ft * ft));
        const x = (rx + domeLift + edgeSink) * Math.sin(theta);
        const y = yPodAxis + (ry + domeLift * 1.15 + edgeSink) * Math.cos(theta);
        pos.push(x, y, z);
      }
    }
    const stride = tS + 1;
    for (let i = 0; i < zS; i++) {
      const rA = i * stride;
      const rB = (i + 1) * stride;
      for (let j = 0; j < tS; j++) {
        const a = rA + j;
        const b = rB + j;
        const c = rB + j + 1;
        const d = rA + j + 1;
        // Outward normal (+Y) for theta going -span -> +span (+X) and z going z0 -> z1 (+Z): (+Z) x (+X) = +Y
        idx.push(a, b, d, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };

  // Ochre conformal border collar + raised carbon hatch cover (100% flush on pod curvature)
  canopyGroup.add(new THREE.Mesh(buildConformalCanopy(0.0035, -0.022, 0.278, 0.82), ochreMat));
  canopyGroup.add(new THREE.Mesh(buildConformalCanopy(0.0075, -0.012, 0.268, 0.76), darkCarbonMat));

  // Dorsal GPS mushroom dome mast rooted 15mm inside canopy crown
  const gpsZ = 0.09;
  const gpsCrownY = yPodAxis + evalPodRadii(gpsZ).ry + 0.006;
  const gpsMast = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0055, 0.056, 10), aluMat);
  gpsMast.position.set(0, gpsCrownY + 0.014, gpsZ);
  const gpsDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.027, 0.013, 18), podMat);
  gpsDisc.position.set(0, gpsCrownY + 0.045, gpsZ);
  const gpsCap = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.025, 0.004, 18), oliveMat);
  gpsCap.position.set(0, gpsCrownY + 0.0525, gpsZ);
  canopyGroup.add(gpsMast, gpsDisc, gpsCap);

  // Coaxial angled 5.8GHz VTX antenna rooted 16mm deep inside canopy/pod
  const vtxZ = 0.015;
  const vtxRadii = evalPodRadii(vtxZ);
  const vtxTheta = 0.36;
  const vtxUnit = new THREE.Group();
  vtxUnit.position.set(vtxRadii.rx * Math.sin(vtxTheta), yPodAxis + vtxRadii.ry * Math.cos(vtxTheta), vtxZ);
  vtxUnit.rotation.z = -0.32;
  const vtxStem = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0035, 0.062, 8), darkCarbonMat);
  vtxStem.position.y = 0.016; // extends from -0.015 (deep inside pod) to +0.047
  const vtxTip = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.0068, 0.018, 12), ochreMat);
  vtxTip.position.y = 0.052;
  vtxUnit.add(vtxStem, vtxTip);
  canopyGroup.add(vtxUnit);
  root.add(canopyGroup);

  // 4. Twin Canted Swept Winglets with Exact Conformal Top Foil Cap (zero overhanging corner)
  const vstabGroup = new THREE.Group();
  vstabGroup.name = 'vstab';
  const wlShape = new THREE.Shape();
  wlShape.moveTo(0.085, -0.022);
  wlShape.lineTo(-0.085, -0.022);
  wlShape.lineTo(-0.145, 0.135);
  wlShape.lineTo(-0.055, 0.135);
  wlShape.closePath();
  const wlGeo = new THREE.ExtrudeGeometry(wlShape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelSize: 0.002,
    bevelThickness: 0.002,
    bevelSegments: 2,
  });
  wlGeo.rotateY(-Math.PI / 2);
  wlGeo.translate(0.004, 0, 0);

  // Matching slanted top accent cap aligned strictly to wlShape's front & rear sweep slopes
  const wlCapShape = new THREE.Shape();
  const capFrac = (0.118 - -0.022) / (0.135 - -0.022);
  const capFrontZ = THREE.MathUtils.lerp(0.085, -0.055, capFrac);
  const capRearZ = THREE.MathUtils.lerp(-0.085, -0.145, capFrac);
  wlCapShape.moveTo(capFrontZ, 0.118);
  wlCapShape.lineTo(capRearZ, 0.118);
  wlCapShape.lineTo(-0.145, 0.1355);
  wlCapShape.lineTo(-0.055, 0.1355);
  wlCapShape.closePath();
  const wlCapGeo = new THREE.ExtrudeGeometry(wlCapShape, {
    depth: 0.0096,
    bevelEnabled: true,
    bevelSize: 0.0015,
    bevelThickness: 0.0015,
    bevelSegments: 1,
  });
  wlCapGeo.rotateY(-Math.PI / 2);
  wlCapGeo.translate(0.0048, 0, 0);

  for (const side of [-1, 1] as const) {
    const wlUnit = new THREE.Group();
    wlUnit.position.set(side * (halfSpan - 0.005), dihedral, wingZOffset - sweep);
    wlUnit.rotation.z = -side * 0.14;
    wlUnit.add(new THREE.Mesh(wlGeo, oliveMat));
    wlUnit.add(new THREE.Mesh(wlCapGeo, foilMat));
    vstabGroup.add(wlUnit);
  }
  root.add(vstabGroup);

  // 5. Rear CNC Firewall (flush r=0.033 match to pod rear collar) + Outrunner Motor + Carbon Pusher Prop
  const propGroup = new THREE.Group();
  propGroup.name = 'propeller';
  propGroup.position.set(0, yPodAxis, zPodRear);

  // CNC aluminum motor mount firewall plate mated 100% flush to zPodRear (r = 0.033)
  const firewall = new THREE.Mesh(new THREE.CylinderGeometry(0.0325, 0.033, 0.010, 20), aluMat);
  firewall.rotation.x = Math.PI / 2;
  firewall.position.z = -0.003;
  propGroup.add(firewall);

  // Visible copper-wound stator core inside brushless motor
  const copperStator = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.028, 16), copperMat);
  copperStator.rotation.x = Math.PI / 2;
  copperStator.position.z = -0.020;
  propGroup.add(copperStator);

  // Slotted outer anodized rotor bell + spinning carbon pusher prop
  const rotorNode = new THREE.Group();
  rotorNode.position.z = -0.022;

  const bellFront = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.0045, 8, 18), darkCarbonMat);
  bellFront.position.z = 0.010;
  const bellRear = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.028, 0.013, 18), darkCarbonMat);
  bellRear.rotation.x = Math.PI / 2;
  bellRear.position.z = -0.012;
  rotorNode.add(bellFront, bellRear);

  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.0065, 0.0065, 0.024), darkCarbonMat);
    bar.position.set(Math.cos(a) * 0.028, Math.sin(a) * 0.028, -0.001);
    rotorNode.add(bar);
  }

  const collet = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.026, 14), aluMat);
  collet.rotation.x = -Math.PI / 2;
  collet.position.z = -0.031;
  rotorNode.add(collet);

  for (const dir of [-1, 1] as const) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.21, 0.0045), darkCarbonMat);
    blade.position.set(0, dir * 0.105, -0.022);
    blade.rotation.y = -0.26 * dir;
    rotorNode.add(blade);

    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.018, 0.0055), ochreMat);
    tip.position.set(0, dir * 0.198, -0.022);
    tip.rotation.y = -0.26 * dir;
    rotorNode.add(tip);
  }
  propGroup.add(rotorNode);
  root.add(propGroup);

  const parts: Record<string, THREE.Object3D> = {
    fuselage: fuselageGroup,
    canopy: canopyGroup,
    wing: wingGroup,
    vstab: vstabGroup,
    propeller: propGroup,
  };
  const basePos: Record<string, THREE.Vector3> = {};
  for (const [k, obj] of Object.entries(parts)) basePos[k] = obj.position.clone();

  return {
    root,
    parts,
    basePos,
    explodeOffsets: {
      fuselage: [0, 0, 0],
      canopy: [0, 0.16, 0.04],
      wing: [0, -0.14, 0],
      vstab: [0, 0.16, -0.08],
      propeller: [0, 0, -0.22],
    },
    spinNodes: [{ node: rotorNode, axis: 'z', speed: -15.5 }],
    textures,
  };
}

export function createProceduralAircraft(
  id: ProceduralAircraftId,
  festival: FestivalId = 'none'
): ProceduralAircraftResult {
  switch (id) {
    case 'wright-flyer':
      return createWrightFlyerModel(festival);
    case 'monoplane-1935':
      return createMonoplane1935Model(festival);
    case 'jetliner':
      return createJetlinerModel(festival);
    case 'flying-wing-2005':
      return createFlyingWing2005Model(festival);
  }
}

import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  Euler,
  Group,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Skeleton,
  SkinnedMesh,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type Texture,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { damp, pick, range, type V3 } from '../core/math';
import type { Kit } from '../game/data/teams';
import type { Capsule } from '../physics/ball';
import { kitTexture } from '../world/textures';
import { CLIPS, JOINTS, REST, type Clip, type ClipName, type Joint, type Pose } from './pose';

export type HairStyle = 'short' | 'curly' | 'long' | 'mohawk' | 'bun' | 'bald' | 'flat';

export interface Look {
  kit: Kit;
  number: number;
  skin: string;
  hair: string;
  style: HairStyle;
  beard: boolean;
  headband: string | null;
  boots: string;
  gloves: string | null;
  /** Higher texture resolution for characters near the camera. */
  hero: boolean;
}

const SKINS = ['#ffd2ae', '#f6b98c', '#e09a68', '#b87446', '#8a5232', '#65391f'];
const HAIRS = ['#2a1c18', '#4a2d1c', '#7a4a24', '#1b1b22', '#d9a441', '#b5532a'];
const STYLES: HairStyle[] = ['short', 'short', 'curly', 'long', 'mohawk', 'bun', 'bald', 'flat'];

export function randomLook(kit: Kit, number: number, over: Partial<Look> = {}): Look {
  const style = pick(STYLES);
  const band = style === 'long' || style === 'curly' || style === 'bun';
  return {
    kit,
    number,
    skin: pick(SKINS),
    hair: pick(HAIRS),
    style,
    beard: Math.random() < 0.28,
    headband: band && Math.random() < 0.4 ? '#ffffff' : null,
    boots: pick(['#ff4d4d', '#ffd02e', '#39b6ff', '#20232c', '#b9ff4a', '#ff7fc0']),
    gloves: null,
    hero: false,
    ...over,
  };
}

export const TOY_SCALE = 0.9;
export const HIP_Y = 0.8 * TOY_SCALE;
/** From hips to glove centre with the arms fully stretched overhead. */
export const HIP_TO_HAND = 1.21 * TOY_SCALE;

const EXTRA = ['eyes', 'pupils', 'browL', 'browR', 'smile', 'open', 'sad', 'handL', 'handR'] as const;
type Extra = (typeof EXTRA)[number];
type BoneName = Joint | Extra;

const LAYOUT: [BoneName, BoneName | null, number, number, number][] = [
  ['hips', null, 0, 0.8, 0],
  ['spine', 'hips', 0, 0.08, 0],
  ['head', 'spine', 0, 0.58, 0],
  ['eyes', 'head', 0, 0.36, 0],
  ['pupils', 'eyes', 0, 0, 0],
  ['browL', 'head', 0.135, 0.5, 0.325],
  ['browR', 'head', -0.135, 0.5, 0.325],
  ['smile', 'head', 0, 0.2, 0.335],
  ['open', 'head', 0, 0.185, 0.33],
  ['sad', 'head', 0, 0.175, 0.335],
  ['armL', 'spine', 0.315, 0.45, 0],
  ['foreL', 'armL', 0, -0.27, 0],
  ['handL', 'foreL', 0, -0.27, 0],
  ['armR', 'spine', -0.315, 0.45, 0],
  ['foreR', 'armR', 0, -0.27, 0],
  ['handR', 'foreR', 0, -0.27, 0],
  ['legL', 'hips', 0.135, -0.03, 0],
  ['shinL', 'legL', 0, -0.35, 0],
  ['footL', 'shinL', 0, -0.34, 0],
  ['legR', 'hips', -0.135, -0.03, 0],
  ['shinR', 'legR', 0, -0.35, 0],
  ['footR', 'shinR', 0, -0.34, 0],
];

function makeBones(): Record<BoneName, Bone> {
  const bones = {} as Record<BoneName, Bone>;
  for (const [name, parent, x, y, z] of LAYOUT) {
    const b = new Bone();
    b.name = name;
    b.position.set(x, y, z);
    bones[name] = b;
    if (parent) bones[parent].add(b);
  }
  return bones;
}

/** Collects rounded parts, each glued to one bone, into a single skinned geometry. */
class PartBuilder {
  private readonly parts: BufferGeometry[] = [];
  private readonly order: BoneName[] = LAYOUT.map((l) => l[0]);
  constructor(private readonly bones: Record<BoneName, Bone>) {
    bones.hips.updateMatrixWorld(true);
  }

  add(
    bone: BoneName,
    geo: BufferGeometry,
    color: string,
    at: [number, number, number] = [0, 0, 0],
    scale: [number, number, number] = [1, 1, 1],
    rot: [number, number, number] = [0, 0, 0],
    kitUv = false,
  ): void {
    const g = kitUv && geo.index ? geo.toNonIndexed() : geo;
    if (kitUv) this.projectKit(g);
    const local = new Matrix4().compose(
      new Vector3(...at),
      new Quaternion().setFromEuler(new Euler(...rot)),
      new Vector3(...scale),
    );
    g.applyMatrix4(local);
    g.applyMatrix4(this.bones[bone].matrixWorld);
    const n = g.getAttribute('position').count;
    if (!g.index) g.setIndex(Array.from({ length: n }, (_, i) => i));
    if (!kitUv) {
      const uv = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        uv[i * 2] = 0.5;
        uv[i * 2 + 1] = 0.03;
      }
      g.setAttribute('uv', new BufferAttribute(uv, 2));
    }
    const c = new Color(color);
    const col = new Float32Array(n * 3);
    const si = new Uint16Array(n * 4);
    const sw = new Float32Array(n * 4);
    const idx = this.order.indexOf(bone);
    for (let i = 0; i < n; i++) {
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
      si[i * 4] = idx;
      sw[i * 4] = 1;
    }
    g.setAttribute('color', new BufferAttribute(col, 3));
    g.setAttribute('skinIndex', new BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new BufferAttribute(sw, 4));
    g.clearGroups();
    this.parts.push(g);
  }

  /** Front view on the left half of the atlas, back view on the right half. */
  private projectKit(g: BufferGeometry): void {
    g.computeBoundingBox();
    const box = g.boundingBox!;
    const pos = g.getAttribute('position');
    const uv = new Float32Array(pos.count * 2);
    for (let tri = 0; tri < pos.count; tri += 3) {
      const front = pos.getZ(tri) + pos.getZ(tri + 1) + pos.getZ(tri + 2) >= 0;
      for (let k = tri; k < tri + 3; k++) {
        const u = (pos.getX(k) - box.min.x) / (box.max.x - box.min.x);
        const v = (pos.getY(k) - box.min.y) / (box.max.y - box.min.y);
        const inner = 0.01 + (front ? u : 1 - u) * 0.98;
        uv[k * 2] = (front ? 0 : 0.5) + inner * 0.5;
        uv[k * 2 + 1] = 0.11 + v * 0.885;
      }
    }
    g.setAttribute('uv', new BufferAttribute(uv, 2));
  }

  build(): BufferGeometry {
    const merged = mergeGeometries(this.parts, false);
    if (!merged) throw new Error('No se pudo armar el muñeco');
    return merged;
  }
}

const shade = (hex: string, k: number): string => `#${new Color(hex).multiplyScalar(k).getHexString()}`;

function buildGeometry(bones: Record<BoneName, Bone>, look: Look): BufferGeometry {
  const b = new PartBuilder(bones);
  const { kit, skin, hair } = look;
  const sleeve = kit.pattern === 'solid' || kit.pattern === 'band' || kit.pattern === 'pinstripes' ? kit.base : kit.second;
  const armColor = kit.pattern === 'sash' || kit.pattern === 'chevron' || kit.pattern === 'rays' ? kit.base : sleeve;

  // Body
  b.add('spine', new RoundedBoxGeometry(0.56, 0.6, 0.38, 4, 0.15), '#ffffff', [0, 0.22, 0], [1, 1, 1], [0, 0, 0], true);
  b.add('spine', new CylinderGeometry(0.1, 0.12, 0.14, 12), skin, [0, 0.55, 0]);
  b.add('hips', new RoundedBoxGeometry(0.52, 0.27, 0.36, 3, 0.11), kit.shorts, [0, 0.0, 0]);

  for (const s of ['L', 'R'] as const) {
    const m = s === 'L' ? 1 : -1;
    // Legs
    b.add(`leg${s}`, new CylinderGeometry(0.135, 0.155, 0.24, 14), kit.shorts, [0, -0.07, 0]);
    b.add(`leg${s}`, new CapsuleGeometry(0.1, 0.22, 4, 12), skin, [0, -0.21, 0]);
    b.add(`shin${s}`, new CapsuleGeometry(0.098, 0.2, 4, 12), kit.socks, [0, -0.17, 0]);
    b.add(`shin${s}`, new TorusGeometry(0.093, 0.022, 6, 16), kit.second, [0, -0.04, 0], [1, 1, 1], [Math.PI / 2, 0, 0]);
    b.add(`foot${s}`, new RoundedBoxGeometry(0.19, 0.135, 0.34, 3, 0.062), look.boots, [0, -0.005, 0.07]);
    b.add(`foot${s}`, new RoundedBoxGeometry(0.195, 0.04, 0.345, 2, 0.018), '#ffffff', [0, -0.062, 0.07]);
    b.add(`foot${s}`, new RoundedBoxGeometry(0.075, 0.03, 0.13, 2, 0.012), '#ffffff', [0, 0.062, 0.09], [1, 1, 1], [0.22, 0, 0]);

    // Arms
    b.add(`arm${s}`, new CapsuleGeometry(0.105, 0.12, 4, 12), look.gloves ? kit.base : armColor, [m * 0.01, -0.05, 0]);
    b.add(`arm${s}`, new CapsuleGeometry(0.076, 0.18, 4, 10), look.gloves ? kit.base : skin, [0, -0.16, 0]);
    b.add(`fore${s}`, new CapsuleGeometry(0.074, 0.18, 4, 10), look.gloves ? kit.base : skin, [0, -0.11, 0]);
    if (look.gloves) {
      b.add(`hand${s}`, new RoundedBoxGeometry(0.23, 0.26, 0.13, 3, 0.06), look.gloves, [0, -0.06, 0]);
      b.add(`hand${s}`, new CapsuleGeometry(0.045, 0.08, 3, 8), look.gloves, [-m * 0.12, -0.02, 0.02], [1, 1, 1], [0, 0, -m * 0.6]);
      b.add(`hand${s}`, new CylinderGeometry(0.093, 0.1, 0.08, 12), '#ffffff', [0, 0.06, 0]);
      b.add(`hand${s}`, new RoundedBoxGeometry(0.14, 0.14, 0.05, 2, 0.022), '#ffffff', [0, -0.07, 0.055]);
    } else {
      b.add(`hand${s}`, new SphereGeometry(0.094, 12, 10), skin, [0, -0.02, 0], [1, 1.1, 0.95]);
    }
  }

  // Head
  b.add('head', new RoundedBoxGeometry(0.76, 0.68, 0.68, 6, 0.3), skin, [0, 0.36, 0]);
  b.add('head', new SphereGeometry(0.075, 10, 8), skin, [0.385, 0.32, 0], [0.6, 1, 1]);
  b.add('head', new SphereGeometry(0.075, 10, 8), skin, [-0.385, 0.32, 0], [0.6, 1, 1]);
  b.add('head', new SphereGeometry(0.052, 10, 8), shade(skin, 0.9), [0, 0.29, 0.35], [1, 0.85, 0.8]);
  for (const m of [1, -1]) {
    b.add('head', new SphereGeometry(0.05, 10, 8), '#ff8f7a', [m * 0.245, 0.225, 0.3], [1, 0.62, 0.35], [0, m * 0.55, 0]);
    b.add('eyes', new SphereGeometry(0.088, 14, 12), '#ffffff', [m * 0.135, 0, 0.312], [0.88, 1.16, 0.4], [0, m * 0.16, 0]);
    b.add('pupils', new SphereGeometry(0.054, 12, 10), '#1d1a26', [m * 0.128, -0.004, 0.338], [0.95, 1.22, 0.32], [0, m * 0.16, 0]);
    b.add('pupils', new SphereGeometry(0.017, 8, 6), '#ffffff', [m * 0.128 + 0.018, 0.026, 0.357], [1, 1, 0.4]);
  }
  const browColor = look.style === 'bald' ? shade(skin, 0.45) : shade(hair, 0.8);
  b.add('browL', new CapsuleGeometry(0.021, 0.1, 3, 8), browColor, [0, 0, 0], [1, 1, 0.8], [0, 0.2, Math.PI / 2]);
  b.add('browR', new CapsuleGeometry(0.021, 0.1, 3, 8), browColor, [0, 0, 0], [1, 1, 0.8], [0, -0.2, Math.PI / 2]);
  b.add('smile', new TorusGeometry(0.075, 0.016, 6, 14, Math.PI), '#7a2a2a', [0, 0.02, 0], [1, 0.75, 1], [0, 0, Math.PI]);
  b.add('open', new SphereGeometry(0.085, 14, 10), '#7a1f2b', [0, 0, 0], [1, 0.95, 0.3]);
  b.add('open', new SphereGeometry(0.055, 10, 8), '#ff7a86', [0, -0.03, 0.012], [1, 0.6, 0.32]);
  b.add('open', new RoundedBoxGeometry(0.11, 0.028, 0.03, 2, 0.01), '#ffffff', [0, 0.05, 0.012]);
  b.add('sad', new TorusGeometry(0.06, 0.016, 6, 14, Math.PI), '#7a2a2a', [0, -0.02, 0], [1, 0.7, 1]);

  // Hair. The cap is a sphere cut above the hairline and tipped back.
  const cap = (size: number, cut: number, tilt = -0.32): void =>
    b.add('head', new SphereGeometry(size, 20, 12, 0, Math.PI * 2, 0, cut), hair, [0, 0.38, -0.02], [1.02, 0.98, 0.95], [tilt, 0, 0]);
  switch (look.style) {
    case 'short':
      cap(0.405, 1.36);
      b.add('head', new RoundedBoxGeometry(0.46, 0.13, 0.2, 3, 0.06), hair, [0.04, 0.685, 0.2], [1, 1, 1], [0.3, 0, -0.12]);
      break;
    case 'flat':
      cap(0.4, 1.3);
      b.add('head', new RoundedBoxGeometry(0.62, 0.2, 0.54, 3, 0.08), hair, [0, 0.74, -0.02]);
      break;
    case 'curly':
      cap(0.4, 1.4);
      for (let i = 0; i < 17; i++) {
        const a = (i / 17) * Math.PI * 2 * 2.6;
        const h = 0.52 + (i / 17) * 0.28;
        const r = Math.sqrt(Math.max(0.01, 1 - Math.pow((h - 0.38) / 0.48, 2))) * 0.4;
        const z = Math.sin(a) * r - 0.05;
        if (z > 0.2 && h < 0.66) continue;
        b.add('head', new SphereGeometry(0.125, 9, 7), hair, [Math.cos(a) * r, h, z]);
      }
      break;
    case 'long':
      cap(0.41, 1.4);
      b.add('head', new RoundedBoxGeometry(0.74, 0.5, 0.26, 4, 0.12), hair, [0, 0.22, -0.27]);
      b.add('head', new RoundedBoxGeometry(0.34, 0.11, 0.18, 3, 0.05), hair, [-0.15, 0.66, 0.24], [1, 1, 1], [0.4, 0, 0.3]);
      b.add('head', new RoundedBoxGeometry(0.34, 0.11, 0.18, 3, 0.05), hair, [0.15, 0.66, 0.24], [1, 1, 1], [0.4, 0, -0.3]);
      break;
    case 'mohawk':
      for (let i = 0; i < 6; i++) {
        const a = -0.55 + i * 0.42;
        b.add('head', new SphereGeometry(0.12, 10, 8), hair, [0, 0.4 + Math.cos(a) * 0.38, -Math.sin(a) * 0.36], [0.72, 1.2, 1.05], [-a, 0, 0]);
      }
      break;
    case 'bun':
      cap(0.405, 1.36);
      b.add('head', new SphereGeometry(0.14, 12, 10), hair, [0, 0.76, -0.24]);
      break;
    case 'bald':
      break;
  }
  if (look.beard) {
    b.add('head', new SphereGeometry(0.37, 18, 8, Math.PI * 0.08, Math.PI * 0.84, 2.18, 0.62), shade(hair, 0.95), [0, 0.35, 0.0], [1.02, 0.98, 0.98]);
  }
  if (look.headband) {
    b.add('head', new TorusGeometry(0.375, 0.035, 8, 28), look.headband, [0, 0.57, -0.005], [1, 0.92, 1.5], [Math.PI / 2 - 0.12, 0, 0]);
  }
  return b.build();
}

interface HitDef {
  from: BoneName;
  to: BoneName;
  a: [number, number, number];
  b: [number, number, number];
  r: number;
  tag: Capsule['tag'];
}
const HITS: HitDef[] = [
  { from: 'hips', to: 'spine', a: [0, 0, 0], b: [0, 0.36, 0], r: 0.25, tag: 'body' },
  { from: 'head', to: 'head', a: [0, 0.34, 0], b: [0, 0.4, 0], r: 0.35, tag: 'body' },
  { from: 'legL', to: 'footL', a: [0, 0, 0], b: [0, 0, 0], r: 0.12, tag: 'body' },
  { from: 'legR', to: 'footR', a: [0, 0, 0], b: [0, 0, 0], r: 0.12, tag: 'body' },
  { from: 'armL', to: 'foreL', a: [0, 0, 0], b: [0, -0.2, 0], r: 0.1, tag: 'body' },
  { from: 'armR', to: 'foreR', a: [0, 0, 0], b: [0, -0.2, 0], r: 0.1, tag: 'body' },
];
/** Gloves plus the gap between them, so the ball never slips through the hands. */
const GLOVES: HitDef[] = [
  { from: 'handL', to: 'handL', a: [0, 0, 0], b: [0, -0.1, 0], r: 0.17, tag: 'hand' },
  { from: 'handR', to: 'handR', a: [0, 0, 0], b: [0, -0.1, 0], r: 0.17, tag: 'hand' },
  { from: 'handL', to: 'handR', a: [0, -0.05, 0], b: [0, -0.05, 0], r: 0.13, tag: 'hand' },
];

export type Mood = 'smile' | 'open' | 'sad';

const tmpA = new Vector3();
const tmpB = new Vector3();

export class Toy {
  readonly group = new Group();
  readonly mesh: SkinnedMesh;
  readonly look: Look;
  readonly capsules: Capsule[] = [];
  mood: Mood = 'smile';
  /** Where the pupils point: -1..1, x positive is the character's own left. */
  readonly gaze = { x: 0, y: 0 };
  brow = 0;
  /** Extra hip and spine twist layered over any clip (used for tells). */
  readonly twist = { hips: 0, spine: 0, lean: 0 };
  timeScale = 1;

  private readonly bones: Record<BoneName, Bone>;
  private readonly hits: HitDef[];
  private readonly texture: Texture;
  private readonly material: MeshStandardMaterial;
  private clip: Clip = CLIPS.idle;
  private clipName: ClipName = 'idle';
  private clipTime = Math.random() * 2;
  private stiffness = 16;
  private onDone: (() => void) | null = null;
  private blink = range(1, 4);
  private readonly gazeNow = { x: 0, y: 0 };
  private freshCapsules = true;

  constructor(look: Look, owner = 0) {
    this.look = look;
    this.bones = makeBones();
    const geo = buildGeometry(this.bones, look);
    this.texture = kitTexture(look.kit, look.number, look.hero);
    this.material = new MeshStandardMaterial({
      map: this.texture,
      vertexColors: true,
      roughness: 0.52,
      metalness: 0,
      envMapIntensity: 0.75,
    });
    this.mesh = new SkinnedMesh(geo, this.material);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.add(this.bones.hips);
    this.mesh.bind(new Skeleton(LAYOUT.map((l) => this.bones[l[0]])));
    this.group.add(this.mesh);
    this.group.scale.setScalar(TOY_SCALE);

    this.hits = look.gloves ? [...GLOVES, ...HITS] : HITS;
    for (const h of this.hits) {
      this.capsules.push({
        a: { x: 0, y: -50, z: 0 },
        b: { x: 0, y: -50, z: 0 },
        r: h.r * TOY_SCALE,
        v: { x: 0, y: 0, z: 0 },
        e: h.tag === 'hand' ? 0.32 : 0.42,
        mu: 0.35,
        tag: look.gloves ? h.tag : 'wall',
        owner,
      });
    }
    this.applyPose(this.clip.sample(this.clipTime), 1);
  }

  get playing(): ClipName {
    return this.clipName;
  }

  /** Position inside the current clip, 0..1. */
  get phase(): number {
    return (this.clipTime / this.clip.dur) % 1;
  }

  play(name: ClipName, opts: { at?: number; stiffness?: number; then?: () => void } = {}): this {
    if (this.clipName === name && CLIPS[name].loop && !opts.then) return this;
    this.clip = CLIPS[name];
    this.clipName = name;
    this.clipTime = opts.at ?? 0;
    this.stiffness = opts.stiffness ?? 16;
    this.onDone = opts.then ?? null;
    return this;
  }

  place(x: number, z: number, yaw: number): this {
    this.group.position.set(x, 0, z);
    this.group.rotation.set(0, yaw, 0);
    this.freshCapsules = true;
    return this;
  }

  /** Jumps straight to the current clip, with no blending. */
  snap(): this {
    this.applyPose(this.clip.sample(this.clipTime), 1);
    this.freshCapsules = true;
    return this;
  }

  handWorld(side: 'L' | 'R', out: Vector3): Vector3 {
    return out.set(0, -0.05, 0).applyMatrix4(this.bones[`hand${side}`].matrixWorld);
  }

  headWorld(out: Vector3): Vector3 {
    return out.set(0, 0.36, 0).applyMatrix4(this.bones.head.matrixWorld);
  }

  update(dt: number): void {
    const step = dt * this.timeScale;
    this.clipTime += step;
    if (this.clip.loop) this.clipTime %= this.clip.dur * 2;
    else if (this.clipTime >= this.clip.dur) {
      this.clipTime = this.clip.dur;
      const done = this.onDone;
      this.onDone = null;
      done?.();
    }
    this.applyPose(this.clip.sample(this.clipTime), 1 - Math.exp(-this.stiffness * step));
    this.updateFace(dt);
  }

  private applyPose(pose: Pose, k: number): void {
    const { bones, twist } = this;
    for (const j of JOINTS) {
      const e = pose[j] ?? REST[j];
      const r = bones[j].rotation;
      let x = e?.[0] ?? 0;
      let y = e?.[1] ?? 0;
      const z = e?.[2] ?? 0;
      if (j === 'hips') y += twist.hips;
      if (j === 'spine') {
        y += twist.spine - twist.hips * 0.5;
        x += twist.lean;
      }
      r.x += (x - r.x) * k;
      r.y += (y - r.y) * k;
      r.z += (z - r.z) * k;
    }
    const hips = bones.hips.position;
    hips.y += (0.8 + (pose.up ?? 0) - hips.y) * k;
    hips.z += ((pose.fwd ?? 0) - hips.z) * k;
  }

  private updateFace(dt: number): void {
    const { bones } = this;
    this.blink -= dt;
    if (this.blink < -0.12) this.blink = range(1.4, 4.5);
    bones.eyes.scale.y = this.blink < 0 ? 0.12 : 1;
    this.gazeNow.x = damp(this.gazeNow.x, this.gaze.x, 18, dt);
    this.gazeNow.y = damp(this.gazeNow.y, this.gaze.y, 18, dt);
    bones.pupils.position.set(this.gazeNow.x * 0.036, this.gazeNow.y * 0.04, 0);
    const tilt = this.mood === 'sad' ? -0.35 : this.brow * 0.4;
    const lift = this.mood === 'open' ? 0.045 : 0;
    bones.browL.rotation.z = damp(bones.browL.rotation.z, tilt, 14, dt);
    bones.browR.rotation.z = -bones.browL.rotation.z;
    bones.browL.position.y = bones.browR.position.y = damp(bones.browL.position.y, 0.5 + lift, 14, dt);
    for (const m of ['smile', 'open', 'sad'] as const) {
      const target = this.mood === m ? 1 : 0.001;
      bones[m].scale.setScalar(Math.max(0.001, damp(bones[m].scale.x, target, 20, dt)));
    }
  }

  /** Refreshes hit volumes from the animated bones. Call after `update`. */
  updateCapsules(dt: number): void {
    this.group.updateMatrixWorld(true);
    this.hits.forEach((h, i) => {
      const c = this.capsules[i]!;
      tmpA.set(...h.a).applyMatrix4(this.bones[h.from].matrixWorld);
      tmpB.set(...h.b).applyMatrix4(this.bones[h.to].matrixWorld);
      if (this.freshCapsules || dt <= 0) setV(c.v, 0, 0, 0);
      else {
        // Velocity of the tip end, softened so one odd frame cannot launch the ball.
        const k = 0.5 / dt;
        setV(
          c.v,
          clampV((tmpA.x + tmpB.x - c.a.x - c.b.x) * k),
          clampV((tmpA.y + tmpB.y - c.a.y - c.b.y) * k),
          clampV((tmpA.z + tmpB.z - c.a.z - c.b.z) * k),
        );
      }
      setV(c.a, tmpA.x, tmpA.y, tmpA.z);
      setV(c.b, tmpB.x, tmpB.y, tmpB.z);
    });
    this.freshCapsules = false;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.skeleton.dispose();
    this.material.dispose();
    this.texture.dispose();
  }
}

const clampV = (v: number): number => Math.max(-9, Math.min(9, v));
const setV = (o: V3, x: number, y: number, z: number): void => {
  o.x = x;
  o.y = y;
  o.z = z;
};

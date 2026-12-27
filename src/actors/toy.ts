import { Bone, BufferAttribute, BufferGeometry, Color, Group, MeshBasicMaterial, MeshStandardMaterial, Quaternion, Skeleton, SkinnedMesh, Vector3 } from 'three';
import { clamp, damp, pick, range, type V3 } from '../core/math';
import type { Kit } from '../game/data/teams';
import type { Capsule } from '../physics/ball';
import { ATLAS, kitTexture, type Region } from '../world/kits';
import { FACE_Z, headQuads, type BeardStyle, type HairStyle } from './head';
import { CLIPS, JOINTS, POSE_SIZE, Track, type Clip, type ClipName, type Joint } from './pose';
import { Shelf } from '../core/shelf';
import { blend, block, boxQuads, shade, type Quad } from '../core/voxel';

export type { BeardStyle, HairStyle } from './head';

export interface Look {
  kit: Kit;
  number: number;
  skin: string;
  hair: string;
  style: HairStyle;
  beard: BeardStyle | null;
  headband: string | null;
  boots: string;
  gloves: string | null;
  /** Higher texture resolution for characters near the camera. */
  hero: boolean;
}

const SKINS = ['#f7cfab', '#eab68b', '#d69b6c', '#b57a4d', '#8a5735', '#64402a'];
const HAIRS = ['#2a1d18', '#46301f', '#6d472a', '#17171c', '#c08f45', '#96502c'];
const STYLES: HairStyle[] = ['corto', 'corto', 'jopo', 'jopo', 'raya', 'rulos', 'largo', 'cresta', 'rodete', 'rapado', 'rapado', 'pelado'];
const BEARDS: BeardStyle[] = ['barba', 'sombra', 'sombra', 'chiva', 'bigote'];

type Person = Pick<Look, 'skin' | 'hair' | 'style' | 'beard' | 'headband' | 'boots'>;
/** Everybody seen since the game was opened: the number 7 of a team is always the same person. */
const squad = new Map<string, Person>();

export function randomLook(kit: Kit, number: number, over: Partial<Look> = {}): Look {
  const key = `${number}|${over.gloves ? 'arco' : ''}|${JSON.stringify(kit)}`;
  let person = squad.get(key);
  if (!person) squad.set(key, (person = randomPerson(kit, !!over.gloves)));
  return { kit, number, ...person, gloves: null, hero: false, ...over };
}

function randomPerson(kit: Kit, keeper: boolean): Person {
  const style = keeper && Math.random() < 0.22 ? 'gorra' : pick(STYLES);
  const band = style === 'largo' || style === 'rulos';
  const skin = pick(SKINS);
  // Fair hair only on fair skin: keeps every face believable.
  const dark = SKINS.indexOf(skin) >= 3;
  return {
    skin,
    hair: dark ? pick([HAIRS[0]!, HAIRS[3]!]) : pick(HAIRS),
    style,
    beard: Math.random() < 0.36 ? pick(BEARDS) : null,
    headband: band && Math.random() < 0.45 ? kit.trim : null,
    boots: pick(['#e5534b', '#f2c230', '#3f9fdc', '#1d1e24', '#f3f3ef', '#7cc75a']),
  };
}

export const TOY_SCALE = 0.9;
export const HIP_Y = 0.8 * TOY_SCALE;
/** From hips to glove centre with the arms fully stretched overhead. */
export const HIP_TO_HAND = 1.27 * TOY_SCALE;

const EXTRA = ['eyes', 'pupils', 'browL', 'browR', 'smile', 'open', 'sad', 'handL', 'handR', 'upperL', 'upperR', 'lowerL', 'lowerR'] as const;
type Extra = (typeof EXTRA)[number];
type BoneName = Joint | Extra;

/** Centre of the head above the neck joint. */
const HC = 0.3;
const EYE = { x: 0.105, y: 0.025 };
const BROW_Y = 0.1;
const MOUTH_Y = -0.15;
const SHOULDER = { x: 0.29, y: 0.44 };
const ARM = 0.272;
const THIGH = 0.35;
const SHIN = 0.34;
/** Sole of the boot under the ankle, and how far heel and toe reach. */
const SOLE = { y: -0.082, heel: -0.1, toe: 0.2 };

const LAYOUT: [BoneName, BoneName | null, number, number, number][] = [
  ['hips', null, 0, 0.8, 0],
  ['spine', 'hips', 0, 0.08, 0],
  ['head', 'spine', 0, 0.58, 0],
  ['eyes', 'head', 0, HC + EYE.y, 0],
  ['pupils', 'eyes', 0, 0, 0],
  ['browL', 'head', EYE.x, HC + BROW_Y, FACE_Z],
  ['browR', 'head', -EYE.x, HC + BROW_Y, FACE_Z],
  ['smile', 'head', 0, HC + MOUTH_Y, FACE_Z],
  ['open', 'head', 0, HC + MOUTH_Y, FACE_Z],
  ['sad', 'head', 0, HC + MOUTH_Y, FACE_Z],
  ['armL', 'spine', SHOULDER.x, SHOULDER.y, 0],
  ['foreL', 'armL', 0, -ARM, 0],
  ['handL', 'foreL', 0, -ARM, 0],
  ['armR', 'spine', -SHOULDER.x, SHOULDER.y, 0],
  ['foreR', 'armR', 0, -ARM, 0],
  ['handR', 'foreR', 0, -ARM, 0],
  // Only the look of each half of the arm: these stretch without bending what hangs below.
  ['upperL', 'armL', 0, 0, 0],
  ['lowerL', 'foreL', 0, 0, 0],
  ['upperR', 'armR', 0, 0, 0],
  ['lowerR', 'foreR', 0, 0, 0],
  ['legL', 'hips', 0.11, -0.03, 0],
  ['shinL', 'legL', 0, -THIGH, 0],
  ['footL', 'shinL', 0, -SHIN, 0],
  ['legR', 'hips', -0.11, -0.03, 0],
  ['shinR', 'legR', 0, -THIGH, 0],
  ['footR', 'shinR', 0, -SHIN, 0],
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

/** Collects flat faces, each glued to one bone, into a single skinned geometry. */
class PartBuilder {
  private readonly pos: number[] = [];
  private readonly normal: number[] = [];
  private readonly uv: number[] = [];
  private readonly color: number[] = [];
  private readonly bone: number[] = [];
  private readonly index: number[] = [];
  private readonly order: BoneName[] = LAYOUT.map((l) => l[0]);
  private readonly c = new Color();
  private readonly at = new Vector3();

  constructor(private readonly bones: Record<BoneName, Bone>) {
    bones.hips.updateMatrixWorld(true);
  }

  add(bone: BoneName, quads: readonly Quad[]): void {
    // Nobody is turned while being built, so a bone is just an offset.
    const o = this.at.setFromMatrixPosition(this.bones[bone].matrixWorld);
    const id = this.order.indexOf(bone);
    const [wx, wy, ww, wh] = ATLAS.white;
    const white: [number, number] = [(wx + ww / 2) / ATLAS.w, 1 - (wy + wh / 2) / ATLAS.h];
    for (const q of quads) {
      const first = this.pos.length / 3;
      this.c.set(q.color);
      q.p.forEach((p, i) => {
        this.pos.push(p[0] + o.x, p[1] + o.y, p[2] + o.z);
        this.normal.push(...q.n);
        this.uv.push(...(q.uv?.[i] ?? white));
        this.color.push(this.c.r, this.c.g, this.c.b);
        this.bone.push(id, 0, 0, 0);
      });
      this.index.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    const n = this.pos.length / 3;
    const f = (list: number[], size: number): BufferAttribute => new BufferAttribute(new Float32Array(list), size);
    g.setAttribute('position', f(this.pos, 3));
    g.setAttribute('normal', f(this.normal, 3));
    g.setAttribute('uv', f(this.uv, 2));
    g.setAttribute('color', f(this.color, 3));
    g.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(this.bone), 4));
    g.setAttribute('skinWeight', f(Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1)), 4));
    g.setIndex(this.index);
    return g;
  }
}

/** Dresses a face with its piece of the kit. The corners of a face always start at the bottom left. */
function dress(q: Quad, [x, y, w, h]: Region): Quad {
  const e = 0.05;
  const [l, r] = [(x + e) / ATLAS.w, (x + w - e) / ATLAS.w];
  const [top, low] = [1 - (y + e) / ATLAS.h, 1 - (y + h - e) / ATLAS.h];
  return { ...q, color: '#ffffff', uv: [[l, low], [r, low], [r, top], [l, top]] };
}

/** Everything below the neck: straight boxes that overlap at the joints and never share a plane. */
function buildBody(b: PartBuilder, look: Look): void {
  const { kit, skin, gloves, boots } = look;
  const second = (of: string, k: number): string => (kit.trim === of ? shade(of, k) : kit.trim);

  const chest = boxQuads([-0.222, -0.075, -0.135], [0.222, 0.53, 0.135], kit.base);
  const [left, right, top, bottom, front, back] = chest as [Quad, Quad, Quad, Quad, Quad, Quad];
  b.add('spine', [dress(left, ATLAS.left), dress(right, ATLAS.right), top, bottom, dress(front, ATLAS.front), dress(back, ATLAS.back)]);
  b.add('spine', block(0, 0.555, 0, 0.18, 0.13, 0.16, shade(skin, 0.94)));
  // Narrow on purpose: it only fills the waist, so a twist never pushes it through the shirt.
  b.add('hips', block(0, 0, 0, 0.3, 0.2, 0.18, kit.shorts));

  for (const s of ['L', 'R'] as const) {
    const m = s === 'L' ? 1 : -1;
    // Shorts, thigh, knee, sock and boot.
    b.add(`leg${s}`, block(0, -0.09, 0, 0.206, 0.22, 0.238, kit.shorts));
    b.add(`leg${s}`, block(0, -0.21, 0, 0.21, 0.026, 0.242, second(kit.shorts, 0.82)));
    b.add(`leg${s}`, block(0, -0.29, 0, 0.158, 0.2, 0.172, skin));
    b.add(`shin${s}`, block(0, -0.025, 0, 0.148, 0.12, 0.162, skin));
    b.add(`shin${s}`, block(0, -0.2, 0, 0.166, 0.21, 0.18, kit.socks));
    b.add(`shin${s}`, block(0, -0.085, 0, 0.174, 0.04, 0.188, second(kit.socks, 0.84)));
    b.add(`foot${s}`, block(0, 0.002, -0.005, 0.18, 0.116, 0.19, boots));
    b.add(`foot${s}`, block(0, -0.018, 0.143, 0.18, 0.076, 0.114, boots));
    b.add(`foot${s}`, block(0, -0.069, 0.05, 0.188, 0.026, 0.306, blend('#ffffff', boots, 0.1)));
    if (look.hero) for (const z of [0.108, 0.142]) b.add(`foot${s}`, block(0, 0.022, z, 0.092, 0.012, 0.016, '#ffffff'));

    // Arms. Keepers wear long sleeves down to the glove.
    const sleeve = boxQuads([-0.064, -0.155, -0.08], [0.064, 0.07, 0.08], kit.base);
    b.add(`upper${s}`, sleeve.map((q) => (q.n[1] ? q : dress(q, ATLAS.sleeve))));
    const arm = gloves ? shade(kit.base, 0.92) : skin;
    b.add(`upper${s}`, block(0, -0.23, 0, 0.108, 0.17, 0.134, arm));
    b.add(`lower${s}`, block(0, -0.1, 0, 0.1, 0.27, 0.124, arm));
    if (gloves) {
      b.add(`hand${s}`, block(0, -0.08, 0, 0.178, 0.2, 0.13, gloves));
      b.add(`hand${s}`, block(-m * 0.112, -0.055, 0.012, 0.05, 0.1, 0.09, gloves));
      b.add(`hand${s}`, block(0, 0.045, 0, 0.142, 0.054, 0.15, kit.trim));
      b.add(`hand${s}`, block(0, -0.085, 0.066, 0.124, 0.12, 0.012, shade(gloves, 0.82)));
    } else b.add(`hand${s}`, block(0, -0.025, 0, 0.116, 0.12, 0.142, skin));
  }
}

function buildHead(b: PartBuilder, look: Look): void {
  b.add('head', headQuads({ ...look, trim: look.kit.trim }, HC));
  // The face lies on the front of the head: thin tiles, one in front of the other.
  for (const m of [1, -1]) {
    b.add('eyes', block(m * EYE.x, 0, FACE_Z + 0.004, 0.1, 0.1, 0.01, '#ffffff'));
    b.add('pupils', block(m * EYE.x, 0, FACE_Z + 0.011, 0.054, 0.076, 0.008, '#231c22'));
    b.add('pupils', block(m * EYE.x + 0.013, 0.022, FACE_Z + 0.016, 0.018, 0.018, 0.004, '#ffffff'));
  }
  const brow = look.style === 'pelado' || look.style === 'gorra' ? blend(look.hair, look.skin, 0.1) : shade(look.hair, 0.86);
  for (const s of ['L', 'R'] as const) b.add(`brow${s}`, block(0, 0, 0.007, 0.112, 0.026, 0.02, brow));
  const lip = '#7a302e';
  b.add('smile', block(0, -0.008, 0.004, 0.13, 0.024, 0.01, lip));
  for (const m of [1, -1]) b.add('smile', block(m * 0.077, 0.014, 0.004, 0.024, 0.024, 0.0098, lip));
  b.add('open', block(0, 0, 0.003, 0.13, 0.078, 0.01, '#64202a'));
  b.add('open', block(0, 0.026, 0.0075, 0.106, 0.018, 0.006, '#ffffff'));
  b.add('open', block(0, -0.025, 0.0075, 0.07, 0.02, 0.005, '#e8707a'));
  b.add('sad', block(0, 0.008, 0.004, 0.11, 0.024, 0.01, lip));
  for (const m of [1, -1]) b.add('sad', block(m * 0.067, -0.014, 0.004, 0.024, 0.024, 0.0098, lip));
}

function buildGeometry(bones: Record<BoneName, Bone>, look: Look): BufferGeometry {
  const b = new PartBuilder(bones);
  buildBody(b, look);
  buildHead(b, look);
  return b.build();
}

/** Bodies and shirts outlive their players: the next one who looks the same puts them on at once. */
const bodies = new Shelf<BufferGeometry>(36, (g) => g.dispose());
const cloths = new Shelf<MeshStandardMaterial>(36, (m) => {
  m.map?.dispose();
  m.dispose();
});

const cloth = (look: Look): MeshStandardMaterial =>
  new MeshStandardMaterial({
    map: kitTexture(look.kit, look.number, look.hero),
    vertexColors: true,
    roughness: 0.85,
    metalness: 0,
    envMapIntensity: 0.6,
  });

const tracks = new Map<Clip, Track>();
const trackOf = (clip: Clip): Track => {
  let t = tracks.get(clip);
  if (!t) tracks.set(clip, (t = new Track(clip)));
  return t;
};
/** The pose being applied right now. One is enough: toys move one at a time. */
const now = new Float32Array(POSE_SIZE);
const SIDES = ['L', 'R'] as const;
const MOODS = ['smile', 'open', 'sad'] as const;

interface HitDef {
  from: BoneName;
  to: BoneName;
  a: [number, number, number];
  b: [number, number, number];
  r: number;
  tag: Capsule['tag'];
}
const HITS: HitDef[] = [
  { from: 'hips', to: 'spine', a: [0, 0, 0], b: [0, 0.36, 0], r: 0.235, tag: 'body' },
  { from: 'head', to: 'head', a: [0, 0.27, 0], b: [0, 0.34, 0], r: 0.3, tag: 'body' },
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
const qA = new Quaternion();
const qB = new Quaternion();

export class Toy {
  readonly group = new Group();
  readonly mesh: SkinnedMesh;
  readonly look: Look;
  readonly capsules: Capsule[] = [];
  mood: Mood = 'smile';
  /** Where the pupils point: -1..1, x positive is the character's own left. */
  readonly gaze = { x: 0, y: 0 };
  brow = 0;
  /** Extra turn of hips, spine and head layered over any clip (used for tells). */
  readonly twist = { hips: 0, spine: 0, lean: 0, head: 0 };
  timeScale = 1;

  private readonly bones: Record<BoneName, Bone>;
  private readonly hits: HitDef[];
  private readonly bodyKey: string;
  private readonly clothKey: string;
  private readonly material: MeshStandardMaterial;
  private clip: Clip = CLIPS.idle;
  private track = trackOf(CLIPS.idle);
  private clipName: ClipName = 'idle';
  private clipTime = Math.random() * 2;
  private stiffness = 16;
  private onDone: (() => void) | null = null;
  private blink = range(1, 4);
  private readonly gazeNow = { x: 0, y: 0 };
  private freshCapsules = true;
  private stretch = 0;

  constructor(look: Look, owner = 0) {
    this.look = look;
    this.bones = makeBones();
    const { number, ...shape } = look;
    this.bodyKey = JSON.stringify(shape);
    this.clothKey = `${number}|${look.hero}|${JSON.stringify(look.kit)}`;
    this.material = cloths.take(this.clothKey, () => cloth(look));
    this.mesh = new SkinnedMesh(
      bodies.take(this.bodyKey, () => buildGeometry(this.bones, look)),
      this.material,
    );
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.add(this.bones.hips);
    this.mesh.bind(new Skeleton(LAYOUT.map((l) => this.bones[l[0]])));
    // Only after binding: one mouth at a time from the very first frame.
    this.bones.open.scale.setScalar(0.001);
    this.bones.sad.scale.setScalar(0.001);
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
    this.applyPose(1);
  }

  get playing(): ClipName {
    return this.clipName;
  }

  /**
   * See-through, for whoever stands between the camera and what matters. The
   * depth goes first and paints nothing, so only the outside of the body shows.
   */
  fade(opacity: number): void {
    const solid = opacity > 0.99;
    if (!solid && !this.veil) {
      this.veil = new SkinnedMesh(this.mesh.geometry, new MeshBasicMaterial({ colorWrite: false, transparent: true }));
      this.veil.frustumCulled = false;
      this.veil.renderOrder = 1;
      this.veil.bind(this.mesh.skeleton, this.mesh.bindMatrix);
      this.group.add(this.veil);
    }
    if (this.veil) this.veil.visible = !solid;
    // The shirt may be somebody else's too, so the see-through one is a copy.
    if (solid) this.mesh.material = this.material;
    else {
      if (!this.sheer) {
        this.sheer = this.material.clone();
        this.sheer.transparent = true;
      }
      this.sheer.opacity = opacity;
      this.mesh.material = this.sheer;
    }
    this.mesh.renderOrder = solid ? 0 : 2;
  }
  private veil: SkinnedMesh<BufferGeometry, MeshBasicMaterial> | null = null;
  private sheer: MeshStandardMaterial | null = null;

  /** Position inside the current clip, 0..1. */
  get phase(): number {
    return (this.clipTime / this.clip.dur) % 1;
  }

  play(name: ClipName, opts: { at?: number; stiffness?: number; then?: () => void } = {}): this {
    if (this.clipName === name && CLIPS[name].loop && !opts.then) return this;
    this.clip = CLIPS[name];
    this.track = trackOf(this.clip);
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
    this.applyPose(1);
    this.freshCapsules = true;
    return this;
  }

  handWorld(side: 'L' | 'R', out: Vector3): Vector3 {
    return out.set(0, -0.05, 0).applyMatrix4(this.bones[`hand${side}`].matrixWorld);
  }

  headWorld(out: Vector3): Vector3 {
    return out.set(0, HC, 0).applyMatrix4(this.bones.head.matrixWorld);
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
    this.applyPose(1 - Math.exp(-this.stiffness * step));
    this.updateFace(dt);
  }

  /** Moves the bones towards the clip, a share `k` of the way. */
  private applyPose(k: number): void {
    const { bones, twist } = this;
    this.track.read(this.clipTime, now);
    for (let i = 0; i < JOINTS.length; i++) {
      const j = JOINTS[i]!;
      const r = bones[j].rotation;
      let x = now[i * 3]!;
      let y = now[i * 3 + 1]!;
      const z = now[i * 3 + 2]!;
      if (j === 'hips') y += twist.hips;
      else if (j === 'spine') {
        y += twist.spine - twist.hips * 0.5;
        x += twist.lean;
      } else if (j === 'head') y += twist.head;
      // One change event per joint, not three.
      r.set(r.x + (x - r.x) * k, r.y + (y - r.y) * k, r.z + (z - r.z) * k);
    }
    const up = now[POSE_SIZE - 3]!;
    const fwd = now[POSE_SIZE - 2]!;
    this.stretch += (now[POSE_SIZE - 1]! - this.stretch) * k;
    this.lengthen();
    const hips = bones.hips.position;
    // Planted clips stand on whichever sole is lower, so nobody floats or sinks.
    const stand = this.clip.plant ? this.standing() : 0.8;
    hips.y += (stand + up - hips.y) * (this.clip.plant ? Math.min(1, k * 1.6) : k);
    hips.z += (fwd - hips.z) * k;
  }

  private lengthen(): void {
    const { bones } = this;
    const long = 1 + this.stretch;
    for (const s of SIDES) {
      bones[`upper${s}`].scale.y = bones[`lower${s}`].scale.y = long;
      bones[`fore${s}`].position.y = bones[`hand${s}`].position.y = -ARM * long;
    }
  }

  /** Numbers that hold a whole stance: place, turn, hips, arms and three per joint. */
  static readonly STANCE = 9 + JOINTS.length * 3;

  /** Writes the stance of this moment in a table. */
  record(out: Float32Array, at: number): void {
    const { position: p, rotation: r } = this.group;
    const hips = this.bones.hips.position;
    out[at] = p.x;
    out[at + 1] = p.y;
    out[at + 2] = p.z;
    out[at + 3] = r.x;
    out[at + 4] = r.y;
    out[at + 5] = r.z;
    out[at + 6] = hips.y;
    out[at + 7] = hips.z;
    out[at + 8] = this.stretch;
    for (let i = 0; i < JOINTS.length; i++) {
      const b = this.bones[JOINTS[i]!].rotation;
      out[at + 9 + i * 3] = b.x;
      out[at + 10 + i * 3] = b.y;
      out[at + 11 + i * 3] = b.z;
    }
  }

  /** Takes the stance between two of the table, `k` of the way from `a` to `b`. */
  recall(d: Float32Array, a: number, b: number, k: number, dt: number): void {
    const m = (j: number): number => d[a + j]! + (d[b + j]! - d[a + j]!) * k;
    const turn = d[b + 4]! - d[a + 4]!;
    this.group.position.set(m(0), m(1), m(2));
    // Always the short way round.
    this.group.rotation.set(m(3), d[a + 4]! + Math.atan2(Math.sin(turn), Math.cos(turn)) * k, m(5));
    const hips = this.bones.hips.position;
    hips.y = m(6);
    hips.z = m(7);
    this.stretch = m(8);
    this.lengthen();
    for (let i = 0; i < JOINTS.length; i++) this.bones[JOINTS[i]!].rotation.set(m(9 + i * 3), m(10 + i * 3), m(11 + i * 3));
    this.freshCapsules = true;
    this.updateFace(dt);
  }

  /** Height of the hips that leaves the lowest sole on the grass. */
  private standing(): number {
    let low = 0;
    const hips = qA.setFromEuler(this.bones.hips.rotation);
    for (const s of SIDES) {
      const leg = this.bones[`leg${s}`];
      const shin = this.bones[`shin${s}`];
      const foot = this.bones[`foot${s}`];
      for (let end = 0; end < 2; end++) {
        tmpA.set(0, SOLE.y, end ? SOLE.toe : SOLE.heel).applyQuaternion(qB.setFromEuler(foot.rotation));
        tmpA.y -= SHIN;
        tmpA.applyQuaternion(qB.setFromEuler(shin.rotation));
        tmpA.y -= THIGH;
        tmpA.applyQuaternion(qB.setFromEuler(leg.rotation)).add(leg.position).applyQuaternion(hips);
        low = Math.min(low, tmpA.y);
      }
    }
    return -low;
  }

  private updateFace(dt: number): void {
    const { bones } = this;
    this.blink -= dt;
    if (this.blink < -0.12) this.blink = range(1.4, 4.5);
    bones.eyes.scale.y = this.blink < 0 ? 0.06 : 1;
    this.gazeNow.x = damp(this.gazeNow.x, this.gaze.x, 18, dt);
    this.gazeNow.y = damp(this.gazeNow.y, this.gaze.y, 18, dt);
    // Never past the edge of the white.
    bones.pupils.position.set(clamp(this.gazeNow.x, -1, 1) * 0.021, clamp(this.gazeNow.y, -1, 1) * 0.011, 0);
    const tilt = this.mood === 'sad' ? -0.2 : this.brow * 0.18;
    const lift = this.mood === 'open' ? 0.006 : 0;
    bones.browL.rotation.z = damp(bones.browL.rotation.z, tilt, 14, dt);
    bones.browR.rotation.z = -bones.browL.rotation.z;
    bones.browL.position.y = bones.browR.position.y = damp(bones.browL.position.y, HC + BROW_Y + lift, 14, dt);
    for (const m of MOODS) {
      const target = this.mood === m ? 1 : 0.001;
      bones[m].scale.setScalar(Math.max(0.001, damp(bones[m].scale.x, target, 20, dt)));
    }
  }

  /** Refreshes hit volumes from the animated bones. Call after `update`. */
  updateCapsules(dt: number): void {
    this.group.updateMatrixWorld(true);
    for (let i = 0; i < this.hits.length; i++) {
      const h = this.hits[i]!;
      const c = this.capsules[i]!;
      tmpA.fromArray(h.a).applyMatrix4(this.bones[h.from].matrixWorld);
      tmpB.fromArray(h.b).applyMatrix4(this.bones[h.to].matrixWorld);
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
    }
    this.freshCapsules = false;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.mesh.skeleton.dispose();
    this.veil?.material.dispose();
    this.sheer?.dispose();
    bodies.giveBack(this.bodyKey);
    cloths.giveBack(this.clothKey);
  }
}

const clampV = (v: number): number => Math.max(-9, Math.min(9, v));
const setV = (o: V3, x: number, y: number, z: number): void => {
  o.x = x;
  o.y = y;
  o.z = z;
};

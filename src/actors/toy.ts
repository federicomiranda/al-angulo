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
import { clamp, damp, pick, range, smooth, type V3 } from '../core/math';
import type { Kit } from '../game/data/teams';
import type { Capsule } from '../physics/ball';
import { ATLAS, kitTexture } from '../world/textures';
import { CLIPS, JOINTS, REST, type Clip, type ClipName, type Joint, type Pose } from './pose';
import { CAP, bandMould, beardMoulds, faceZ, hairMould, headShell, loft, mould, stubble, type BeardStyle, type HairStyle, type Moulding, type Slice } from './sculpt';

export type { BeardStyle, HairStyle } from './sculpt';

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

export function randomLook(kit: Kit, number: number, over: Partial<Look> = {}): Look {
  const style = over.gloves && Math.random() < 0.22 ? 'gorra' : pick(STYLES);
  const band = style === 'largo' || style === 'rulos';
  const skin = pick(SKINS);
  // Fair hair only on fair skin: keeps every face believable.
  const dark = SKINS.indexOf(skin) >= 3;
  return {
    kit,
    number,
    skin,
    hair: dark ? pick([HAIRS[0]!, HAIRS[3]!]) : pick(HAIRS),
    style,
    beard: Math.random() < 0.36 ? pick(BEARDS) : null,
    headband: band && Math.random() < 0.45 ? kit.trim : null,
    boots: pick(['#e5534b', '#f2c230', '#3f9fdc', '#1d1e24', '#f3f3ef', '#7cc75a']),
    gloves: null,
    hero: false,
    ...over,
  };
}

export const TOY_SCALE = 0.9;
export const HIP_Y = 0.8 * TOY_SCALE;
/** From hips to glove centre with the arms fully stretched overhead. */
export const HIP_TO_HAND = 1.2 * TOY_SCALE;

const EXTRA = ['eyes', 'pupils', 'browL', 'browR', 'smile', 'open', 'sad', 'handL', 'handR'] as const;
type Extra = (typeof EXTRA)[number];
type BoneName = Joint | Extra;

/** Centre of the head above the neck joint. */
const HC = 0.345;
const EYE = { x: 0.112, y: 0.012 };
const BROW_Y = 0.112;
const MOUTH_Y = -0.158;
const SHOULDER = { x: 0.256, y: 0.426 };
const ARM = 0.272;
const THIGH = 0.35;
const SHIN = 0.34;
/** Sole of the boot under the ankle, and how far heel and toe reach. */
const SOLE = { y: -0.082, heel: -0.075, toe: 0.2 };

const LAYOUT: [BoneName, BoneName | null, number, number, number][] = [
  ['hips', null, 0, 0.8, 0],
  ['spine', 'hips', 0, 0.08, 0],
  ['head', 'spine', 0, 0.58, 0],
  ['eyes', 'head', 0, HC + EYE.y, 0],
  ['pupils', 'eyes', 0, 0, 0],
  ['browL', 'head', EYE.x + 0.004, HC + BROW_Y, faceZ(EYE.x, BROW_Y)],
  ['browR', 'head', -EYE.x - 0.004, HC + BROW_Y, faceZ(EYE.x, BROW_Y)],
  ['smile', 'head', 0, HC + MOUTH_Y, faceZ(0, MOUTH_Y)],
  ['open', 'head', 0, HC + MOUTH_Y, faceZ(0, MOUTH_Y)],
  ['sad', 'head', 0, HC + MOUTH_Y, faceZ(0, MOUTH_Y)],
  ['armL', 'spine', SHOULDER.x, SHOULDER.y, 0],
  ['foreL', 'armL', 0, -ARM, 0],
  ['handL', 'foreL', 0, -ARM, 0],
  ['armR', 'spine', -SHOULDER.x, SHOULDER.y, 0],
  ['foreR', 'armR', 0, -ARM, 0],
  ['handR', 'foreR', 0, -ARM, 0],
  ['legL', 'hips', 0.122, -0.03, 0],
  ['shinL', 'legL', 0, -THIGH, 0],
  ['footL', 'shinL', 0, -SHIN, 0],
  ['legR', 'hips', -0.122, -0.03, 0],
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

type T3 = [number, number, number];
/** How a part takes its colour from the kit atlas. */
type Skinning = 'flat' | 'shirt' | 'sleeveL' | 'sleeveR';

interface PartOptions {
  scale?: T3;
  rot?: T3;
  paint?: Skinning;
  /** Shares the part with a second bone, so it bends like cloth or skin instead of splitting. */
  bend?: { to: BoneName; w: (x: number, y: number, z: number) => number };
  /** Second colour, mixed in by the given amount. */
  tint?: { color: string; k: (x: number, y: number, z: number) => number }[];
}

/** Collects rounded parts, each glued to one bone, into a single skinned geometry. */
class PartBuilder {
  private readonly parts: BufferGeometry[] = [];
  private readonly order: BoneName[] = LAYOUT.map((l) => l[0]);
  constructor(private readonly bones: Record<BoneName, Bone>) {
    bones.hips.updateMatrixWorld(true);
  }

  add(bone: BoneName, geo: BufferGeometry, color: string, at: T3 = [0, 0, 0], o: PartOptions = {}): void {
    const paint = o.paint ?? 'flat';
    const g = paint === 'shirt' && geo.index ? geo.toNonIndexed() : geo;
    if (paint === 'shirt') this.projectShirt(g);
    else if (paint !== 'flat') this.wrapSleeve(g, paint === 'sleeveL');
    const n = g.getAttribute('position').count;
    const shape = g.getAttribute('position').clone();
    const local = new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...(o.rot ?? [0, 0, 0]))), new Vector3(...(o.scale ?? [1, 1, 1])));
    g.applyMatrix4(local);
    g.applyMatrix4(this.bones[bone].matrixWorld);
    if (!g.index) g.setIndex(Array.from({ length: n }, (_, i) => i));
    if (paint === 'flat') {
      const uv = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        uv[i * 2] = 0.5;
        uv[i * 2 + 1] = ATLAS.white;
      }
      g.setAttribute('uv', new BufferAttribute(uv, 2));
    }
    const c = new Color(color);
    const col = new Float32Array(n * 3);
    const si = new Uint16Array(n * 4);
    const sw = new Float32Array(n * 4);
    const idx = this.order.indexOf(bone);
    const other = o.bend ? this.order.indexOf(o.bend.to) : 0;
    const tints = (o.tint ?? []).map((t) => ({ c: new Color(t.color), k: t.k }));
    const mix = new Color();
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [shape.getX(i), shape.getY(i), shape.getZ(i)];
      mix.copy(c);
      for (const t of tints) mix.lerp(t.c, t.k(x, y, z));
      col[i * 3] = mix.r;
      col[i * 3 + 1] = mix.g;
      col[i * 3 + 2] = mix.b;
      const w = o.bend ? clamp(o.bend.w(x, y, z)) : 0;
      si[i * 4] = idx;
      si[i * 4 + 1] = other;
      sw[i * 4] = 1 - w;
      sw[i * 4 + 1] = w;
    }
    g.setAttribute('color', new BufferAttribute(col, 3));
    g.setAttribute('skinIndex', new BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new BufferAttribute(sw, 4));
    g.clearGroups();
    this.parts.push(g);
  }

  /** Front view on the left half of the atlas, back view on the right half. */
  private projectShirt(g: BufferGeometry): void {
    g.computeBoundingBox();
    const box = g.boundingBox!;
    const pos = g.getAttribute('position');
    const uv = new Float32Array(pos.count * 2);
    const { shirt } = ATLAS;
    for (let tri = 0; tri < pos.count; tri += 3) {
      const front = pos.getZ(tri) + pos.getZ(tri + 1) + pos.getZ(tri + 2) >= 0;
      for (let k = tri; k < tri + 3; k++) {
        const u = (pos.getX(k) - box.min.x) / (box.max.x - box.min.x);
        const v = (pos.getY(k) - box.min.y) / (box.max.y - box.min.y);
        const inner = 0.01 + (front ? u : 1 - u) * 0.98;
        uv[k * 2] = (front ? 0 : 0.5) + inner * 0.5;
        uv[k * 2 + 1] = shirt[0] + 0.004 + v * (shirt[1] - shirt[0] - 0.008);
      }
    }
    g.setAttribute('uv', new BufferAttribute(uv, 2));
  }

  private wrapSleeve(g: BufferGeometry, left: boolean): void {
    const uv = g.getAttribute('uv');
    const { sleeve } = ATLAS;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (left ? 0 : 0.5) + 0.01 + uv.getX(i) * 0.48, sleeve[0] + 0.006 + uv.getY(i) * (sleeve[1] - sleeve[0] - 0.012));
  }

  build(): BufferGeometry {
    const merged = mergeGeometries(this.parts, false);
    if (!merged) throw new Error('No se pudo armar el muñeco');
    return merged;
  }
}

const shade = (hex: string, k: number): string => `#${new Color(hex).multiplyScalar(k).getHexString()}`;
const blend = (a: string, b: string, k: number): string => `#${new Color(a).lerp(new Color(b), k).getHexString()}`;

/** 0 above `from`, 1 below `to`: how a part hands over from one bone to the next. */
const below = (from: number, to: number) => (_x: number, y: number): number => smooth(clamp((from - y) / (from - to)));

/** Facets for a part that would take `n` up close: players in the background get fewer. */
const roundness = (look: Look) => (n: number): number => Math.max(8, Math.round(n * (look.hero ? 0.9 : 0.6)));

function buildBody(b: PartBuilder, look: Look): void {
  const { kit, skin, gloves } = look;
  const seg = roundness(look);
  const between = look.hero ? 4 : 2;
  /** Band of trim around a hem, a hair wider than the cloth. */
  const hem = (r: Slice, tall: number, out: number, power: number): BufferGeometry =>
    loft(
      [
        { ...r, y: r.y - 0.003, rx: r.rx - 0.012, rz: r.rz - 0.012 },
        { ...r, y: r.y - 0.003, rx: r.rx + out, rz: r.rz + out },
        { ...r, y: r.y + tall, rx: r.rx + out, rz: r.rz + out },
        { ...r, y: r.y + tall, rx: r.rx - 0.012, rz: r.rz - 0.012 },
      ],
      { around: seg(28), between: 1, power },
    );

  // Shirt: broad shoulders, narrow waist, worn over the shorts.
  b.add(
    'spine',
    loft(
      [
        { y: -0.064, rx: 0.2, rz: 0.14 },
        { y: -0.062, rx: 0.228, rz: 0.168 },
        { y: -0.05, rx: 0.236, rz: 0.174 },
        { y: 0.05, rx: 0.226, rz: 0.163 },
        { y: 0.17, rx: 0.229, rz: 0.16 },
        { y: 0.3, rx: 0.257, rz: 0.168 },
        { y: 0.4, rx: 0.277, rz: 0.162 },
        { y: 0.455, rx: 0.264, rz: 0.147 },
        { y: 0.503, rx: 0.205, rz: 0.127 },
        { y: 0.54, rx: 0.135, rz: 0.108 },
        { y: 0.556, rx: 0.098, rz: 0.092 },
      ],
      { around: seg(40), between, power: 2.45 },
    ),
    '#ffffff',
    [0, 0, 0],
    { paint: 'shirt', bend: { to: 'hips', w: (_x, y) => 0.85 * smooth(clamp((0.12 - y) / 0.17)) } },
  );
  // Neck and a ribbed collar around it.
  b.add('spine', new CylinderGeometry(0.082, 0.094, 0.18, seg(20)), skin, [0, 0.6, 0]);
  b.add('spine', new TorusGeometry(0.1, 0.019, 10, seg(32)), kit.trim, [0, 0.549, 0.003], { rot: [Math.PI / 2 + 0.1, 0, 0], scale: [1, 0.94, 1] });

  for (const s of ['L', 'R'] as const) {
    const m = s === 'L' ? 1 : -1;
    // Each half of the shorts hangs from the waist and follows its own leg.
    const cuff: Slice = { y: -0.236, x: m * 0.139, rx: 0.121, rz: 0.145 };
    b.add(
      'hips',
      loft(
        [
          { y: -0.222, x: m * 0.139, rx: 0.1, rz: 0.122 },
          cuff,
          { y: -0.13, x: m * 0.128, rx: 0.124, rz: 0.152 },
          { y: -0.04, x: m * 0.114, rx: 0.12, rz: 0.15 },
          { y: 0.015, x: m * 0.106, rx: 0.104, rz: 0.132 },
          { y: 0.1, x: m * 0.095, rx: 0.092, rz: 0.12 },
        ],
        { around: seg(26), between: look.hero ? 4 : 3, power: 2.35 },
      ),
      kit.shorts,
      [0, 0, 0],
      { bend: { to: `leg${s}`, w: below(0.03, -0.12) } },
    );
    b.add('hips', hem(cuff, 0.018, 0.0045, 2.35), kit.trim === kit.shorts ? shade(kit.shorts, 0.84) : kit.trim, [0, 0, 0], { bend: { to: `leg${s}`, w: () => 1 } });
    // Thigh, knee and shin in one piece: the knee bends instead of splitting.
    b.add(
      `leg${s}`,
      loft(
        [
          { y: -0.455, rx: 0.056, rz: 0.06 },
          { y: -0.41, rx: 0.063, rz: 0.066 },
          { y: -0.35, rx: 0.069, rz: 0.072 },
          { y: -0.29, rx: 0.071, rz: 0.075 },
          { y: -0.2, rx: 0.081, rz: 0.088 },
          { y: -0.1, rx: 0.088, rz: 0.094 },
        ],
        { around: seg(20), between: look.hero ? 4 : 3, power: 2 },
      ),
      skin,
      [0, 0, 0],
      { bend: { to: `shin${s}`, w: below(-0.29, -0.41) } },
    );
    b.add(`shin${s}`, new SphereGeometry(0.066, seg(14), seg(10)), skin, [0, 0.0, 0.004]);
    b.add(
      `shin${s}`,
      loft(
        [
          { y: -0.335, rx: 0.052, rz: 0.057 },
          { y: -0.25, rx: 0.058, rz: 0.064, z: -0.004 },
          { y: -0.16, rx: 0.074, rz: 0.081, z: -0.013 },
          { y: -0.09, rx: 0.077, rz: 0.081, z: -0.01 },
          { y: -0.072, rx: 0.077, rz: 0.08, z: -0.009 },
        ],
        { around: seg(20), power: 2 },
      ),
      kit.socks,
    );
    b.add(`shin${s}`, hem({ y: -0.106, rx: 0.077, rz: 0.081, z: -0.009 }, 0.046, 0.0045, 2), kit.trim === kit.socks ? shade(kit.socks, 0.88) : kit.trim);

    // Boots: heel, instep and toe in one piece over a pale sole.
    const boot = loft(
      [
        { y: -0.085, rx: 0.045, rz: 0.04, z: 0.012 },
        { y: -0.055, rx: 0.062, rz: 0.062, z: 0.002 },
        { y: 0.02, rx: 0.064, rz: 0.068, z: -0.004 },
        { y: 0.1, rx: 0.07, rz: 0.05, z: 0.018 },
        { y: 0.17, rx: 0.062, rz: 0.038, z: 0.03 },
        { y: 0.205, rx: 0.036, rz: 0.022, z: 0.04 },
      ],
      { around: seg(18), power: 2.5 },
    );
    boot.rotateX(Math.PI / 2);
    b.add(`foot${s}`, boot, look.boots, [0, -0.012, 0]);
    b.add(`foot${s}`, new RoundedBoxGeometry(0.128, 0.024, 0.285, 2, 0.011), blend('#ffffff', look.boots, 0.12), [0, -0.07, 0.06]);
    if (look.hero) {
      for (const [z, y] of [
        [0.055, 0.044],
        [0.088, 0.032],
        [0.12, 0.019],
      ] as const)
        b.add(`foot${s}`, new CapsuleGeometry(0.006, 0.045, 2, 6), '#ffffff', [0, y, z], { rot: [0, 0, Math.PI / 2] });
    }

    // Arms. Keepers wear long sleeves down to the glove.
    const long = !!gloves;
    const sleeve = long ? shade(kit.base, 0.94) : kit.trim;
    b.add(
      `arm${s}`,
      loft(
        [
          { y: -0.186, rx: 0.062, rz: 0.066 },
          { y: -0.185, rx: 0.081, rz: 0.086 },
          { y: -0.1, rx: 0.083, rz: 0.09 },
          { y: -0.02, rx: 0.084, rz: 0.093 },
          { y: 0.03, rx: 0.074, rz: 0.082, x: m * -0.005 },
          { y: 0.062, rx: 0.05, rz: 0.056, x: m * -0.012 },
          { y: 0.074, rx: 0.014, rz: 0.016, x: m * -0.02 },
        ],
        { around: seg(24), between, power: 2.1 },
      ),
      '#ffffff',
      [0, 0, 0],
      { paint: s === 'L' ? 'sleeveL' : 'sleeveR' },
    );
    b.add(`arm${s}`, hem({ y: -0.187, rx: 0.081, rz: 0.086 }, 0.017, 0.004, 2.1), sleeve);
    const arm = long ? shade(kit.base, 0.94) : skin;
    b.add(
      `arm${s}`,
      loft(
        [
          { y: -ARM - 0.268, rx: 0.034, rz: 0.037 },
          { y: -ARM - 0.22, rx: 0.036, rz: 0.04 },
          { y: -ARM - 0.13, rx: 0.046, rz: 0.05 },
          { y: -ARM - 0.05, rx: 0.053, rz: 0.055 },
          { y: -ARM, rx: 0.051, rz: 0.053 },
          { y: -ARM + 0.06, rx: 0.054, rz: 0.057 },
          { y: -0.12, rx: 0.06, rz: 0.064 },
        ],
        { around: seg(18), between: look.hero ? 4 : 3, power: 2 },
      ),
      arm,
      [0, 0, 0],
      { bend: { to: `fore${s}`, w: below(-ARM + 0.05, -ARM - 0.05) } },
    );
    b.add(`fore${s}`, new SphereGeometry(0.049, seg(14), seg(10)), arm);
    if (gloves) {
      b.add(`hand${s}`, new RoundedBoxGeometry(0.2, 0.235, 0.105, 4, 0.05), gloves, [0, -0.07, 0]);
      b.add(`hand${s}`, new CapsuleGeometry(0.036, 0.075, 4, 10), gloves, [-m * 0.108, -0.03, 0.014], { rot: [0, 0, -m * 0.55] });
      b.add(`hand${s}`, new CylinderGeometry(0.066, 0.074, 0.075, seg(18)), kit.trim, [0, 0.055, 0]);
      b.add(`hand${s}`, new RoundedBoxGeometry(0.135, 0.13, 0.03, 2, 0.014), shade(gloves, 0.84), [0, -0.08, 0.043]);
      if (look.hero) for (const o of [-0.045, 0, 0.045]) b.add(`hand${s}`, new RoundedBoxGeometry(0.009, 0.075, 0.012, 1, 0.004), shade(gloves, 0.72), [o, -0.145, 0.048]);
    } else {
      // A mitten hand: the wrist goes into it, so the join is always a clean line.
      b.add(
        `hand${s}`,
        loft(
          [
            { y: -0.1, rx: 0.012, rz: 0.018, z: 0.006 },
            { y: -0.088, rx: 0.03, rz: 0.04, z: 0.004 },
            { y: -0.05, rx: 0.042, rz: 0.055 },
            { y: -0.008, rx: 0.042, rz: 0.053 },
            { y: 0.014, rx: 0.035, rz: 0.042 },
            { y: 0.022, rx: 0.018, rz: 0.022 },
          ],
          { around: seg(18), power: 2.2 },
        ),
        skin,
      );
      b.add(`hand${s}`, new CapsuleGeometry(0.0165, 0.034, 4, 10), skin, [-m * 0.022, -0.03, 0.05], { rot: [0.5, 0, -m * 0.3] });
    }
  }
}

function buildHead(b: PartBuilder, look: Look): void {
  const seg = roundness(look);
  const { skin, hair, kit } = look;
  const shaved = look.beard === 'sombra';
  // Blush and stubble are colour on the skin itself: nothing to poke through.
  b.add('head', headShell(look.hero ? 54 : 32), skin, [0, HC, 0], {
    tint: [
      { color: blend(hair, skin, 0.35), k: (x, y, z) => (shaved && z > -0.1 ? 0.5 * stubble(x, y, z) : 0) },
      { color: blend(skin, '#f4604d', 0.55), k: (x, y, z) => (z > 0 ? 0.62 * Math.exp(-(((Math.abs(x) - 0.188) / 0.052) ** 2) - ((y + 0.082) / 0.04) ** 2) : 0) },
    ],
  });
  for (const m of [1, -1]) {
    b.add('head', new SphereGeometry(0.058, seg(14), seg(12)), shade(skin, 0.95), [m * 0.314, HC - 0.02, -0.012], { scale: [0.5, 1.12, 0.86], rot: [0, m * 0.32, 0] });
    b.add('head', new SphereGeometry(0.03, seg(12), seg(9)), shade(skin, 0.8), [m * 0.337, HC - 0.02, 0.004], { scale: [0.36, 1.1, 0.8], rot: [0, m * 0.32, 0] });
    // Eyes set into the face, not stuck on it.
    const z = faceZ(EYE.x, EYE.y);
    b.add('eyes', new SphereGeometry(0.066, seg(22), seg(16)), '#ffffff', [m * EYE.x, 0, z - 0.012], { scale: [0.8, 1.08, 0.4], rot: [0, m * 0.26, 0] });
    b.add('pupils', new SphereGeometry(0.043, seg(18), seg(11)), '#2a2026', [m * (EYE.x - 0.004), -0.002, z + 0.0095], { scale: [0.84, 1.08, 0.24], rot: [0, m * 0.24, 0] });
    b.add('pupils', new SphereGeometry(0.0125, 8, 5), '#ffffff', [m * (EYE.x - 0.004) + 0.013, 0.02, z + 0.0195], { scale: [1, 1, 0.4] });
  }
  b.add('head', new SphereGeometry(0.034, seg(16), seg(12)), shade(skin, 0.94), [0, HC - 0.05, faceZ(0, -0.05) + 0.004], { scale: [1, 0.8, 0.74] });

  const browColor = look.style === 'pelado' || look.style === 'gorra' ? blend(hair, skin, 0.1) : shade(hair, 0.9);
  for (const s of ['L', 'R'] as const) {
    const m = s === 'L' ? 1 : -1;
    b.add(`brow${s}`, new CapsuleGeometry(0.0145, 0.076, 4, 10), browColor, [0, 0, 0.001], { scale: [1, 1, 0.7], rot: [0, m * 0.36, Math.PI / 2 - m * 0.06] });
  }
  b.add('smile', new TorusGeometry(0.056, 0.0105, 8, 20, Math.PI * 0.86), '#7c3230', [0, 0.034, 0.001], { scale: [1, 0.66, 0.8], rot: [0, 0, Math.PI * 1.07] });
  b.add('open', new SphereGeometry(0.064, seg(18), 8), '#6e1f28', [0, -0.002, -0.004], { scale: [1.05, 0.7, 0.2] });
  b.add('open', new SphereGeometry(0.04, seg(12), 6), '#e8707a', [0, -0.024, 0.003], { scale: [1, 0.5, 0.2] });
  b.add('open', new RoundedBoxGeometry(0.084, 0.02, 0.014, 2, 0.006), '#ffffff', [0, 0.024, 0.005]);
  b.add('sad', new TorusGeometry(0.046, 0.0105, 8, 18, Math.PI * 0.86), '#7c3230', [0, -0.03, 0.001], { scale: [1, 0.62, 0.8], rot: [0, 0, Math.PI * 0.07] });

  // Hair, cap, band and beard are layers moulded over the same head.
  const detail = look.hero ? 0.9 : 0.55;
  const layer = (m: Moulding, color: string, tint?: PartOptions['tint']): void => b.add('head', mould({ ...m, detail }), color, [0, HC, 0], { tint });
  const banded = !!look.headband && look.style !== 'gorra';
  const cut = hairMould(look.style, banded);
  if (cut) {
    const close = blend(hair, skin, 0.3);
    if (look.style === 'cresta') layer(cut, close, [{ color: hair, k: (x) => smooth(clamp((0.105 - Math.abs(x)) / 0.05)) }]);
    else layer(cut, look.style === 'rapado' ? close : hair);
  }
  if (look.style === 'gorra') {
    layer(CAP, kit.trim);
    b.add('head', new SphereGeometry(0.022, 12, 8), shade(kit.trim, 0.86), [0, HC + 0.367, 0], { scale: [1, 0.5, 1] });
    // The brim grows out of the front of the cap.
    const brim = loft([{ y: 0, rx: 0.17, rz: 0.012 }, { y: 0.07, rx: 0.165, rz: 0.012 }, { y: 0.13, rx: 0.125, rz: 0.011 }, { y: 0.155, rx: 0.07, rz: 0.008 }], { around: 24, power: 2.3 });
    brim.rotateX(Math.PI / 2 + 0.2);
    b.add('head', brim, shade(kit.trim, 0.86), [0, HC + 0.172, 0.2]);
  }
  if (look.style === 'rodete') {
    b.add('head', new SphereGeometry(0.085, 20, 16), hair, [0, HC + 0.315, -0.15], { scale: [1, 0.92, 1] });
    b.add('head', new TorusGeometry(0.052, 0.015, 8, 20), kit.trim, [0, HC + 0.277, -0.128], { rot: [Math.PI / 2 - 0.42, 0, 0] });
  }
  if (look.beard) for (const piece of beardMoulds(look.beard)) layer(piece, shade(hair, 0.94));
  if (banded) layer(bandMould(look.style), look.headband!);
}

function buildGeometry(bones: Record<BoneName, Bone>, look: Look): BufferGeometry {
  const b = new PartBuilder(bones);
  buildBody(b, look);
  buildHead(b, look);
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
  { from: 'hips', to: 'spine', a: [0, 0, 0], b: [0, 0.36, 0], r: 0.235, tag: 'body' },
  { from: 'head', to: 'head', a: [0, 0.3, 0], b: [0, 0.36, 0], r: 0.32, tag: 'body' },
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
      roughness: 0.62,
      metalness: 0,
      envMapIntensity: 0.6,
    });
    this.mesh = new SkinnedMesh(geo, this.material);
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
    // Planted clips stand on whichever sole is lower, so nobody floats or sinks.
    const stand = this.clip.plant ? this.standing() : 0.8;
    hips.y += (stand + (pose.up ?? 0) - hips.y) * (this.clip.plant ? Math.min(1, k * 1.6) : k);
    hips.z += ((pose.fwd ?? 0) - hips.z) * k;
  }

  /** Height of the hips that leaves the lowest sole on the grass. */
  private standing(): number {
    let low = 0;
    const hips = qA.setFromEuler(this.bones.hips.rotation);
    for (const s of ['L', 'R'] as const) {
      const leg = this.bones[`leg${s}`];
      const shin = this.bones[`shin${s}`];
      const foot = this.bones[`foot${s}`];
      for (const z of [SOLE.heel, SOLE.toe]) {
        tmpA.set(0, SOLE.y, z).applyQuaternion(qB.setFromEuler(foot.rotation));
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
    bones.pupils.position.set(this.gazeNow.x * 0.026, this.gazeNow.y * 0.03, -Math.abs(this.gazeNow.x) * 0.006);
    const tilt = this.mood === 'sad' ? -0.3 : this.brow * 0.3;
    const lift = this.mood === 'open' ? 0.026 : 0;
    bones.browL.rotation.z = damp(bones.browL.rotation.z, tilt, 14, dt);
    bones.browR.rotation.z = -bones.browL.rotation.z;
    bones.browL.position.y = bones.browR.position.y = damp(bones.browL.position.y, HC + BROW_Y + lift, 14, dt);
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

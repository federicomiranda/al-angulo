import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { damp, makeRng, pick, range, shuffle } from '../core/math';
import { block, quadsGeometry } from '../core/voxel';
import { Batch } from './batch';
import { Papelitos } from './papelitos';
import { PITCH_HALF_W, PITCH_LEN } from './pitch';
import { ADS, TRAPOS, adsTexture, softDot, traposTexture } from './textures';
import type { StadiumSpec, Theme } from './themes';

interface StandSpec {
  cx: number;
  cz: number;
  len: number;
  yaw: number;
  rows: number;
  trapos?: number[];
  cover?: number;
}
interface Seat {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

const ROW_H = 0.55;
const ROW_D = 0.95;
const TRAPO_ROW = 3;
const COVER_ROWS = 4;
/** Length of one board. The next one starts right after it. */
const AD_W = 7.06;
const FAN_SKINS = ['#c9ab97', '#b8937b', '#9c7a65', '#725747'];
/** Everything in the stands is pulled towards this grey-blue. */
const HAZE = new Color('#63727d');
const DUSK = new Color('#36425f');
const hush = (hex: string, k: number, dim = 1, haze = HAZE): Color => new Color(hex).lerp(haze, k).multiplyScalar(dim);
/** Made the first time it is asked for, and then shared by every ground. */
const once = <T>(make: () => T): (() => T) => {
  let made: T | undefined;
  return () => (made ??= make());
};
const paint = once(() => new MeshLambertMaterial({ vertexColors: true }));
const adsPaint = once(() => new MeshLambertMaterial({ map: adsTexture() }));
const traposPaint = once(() => new MeshLambertMaterial({ map: traposTexture(), side: DoubleSide }));
/** The halo of a floodlight at night. */
export const glow = once(() => new SpriteMaterial({ map: softDot('rgba(255,255,255,.55)'), color: '#cfdcff', blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.75 }));
const hushed = (hex: string, k: number, dim = 1): string => `#${hush(hex, k, dim).getHexString()}`;

/** A torso and a head: two blocks, without the back and the bottom that nobody on the pitch can see. */
function fanGeometry(): BufferGeometry {
  const parts = [block(0, 0.25, 0, 0.46, 0.5, 0.3, '#fff'), block(0, 0.65, 0, 0.32, 0.3, 0.3, '#fff')].map((quads, i) => {
    const g = quadsGeometry(quads.filter((q) => q.n[1] >= 0 && q.n[2] >= 0));
    g.deleteAttribute('color');
    g.setAttribute('aHead', new BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(i), 1));
    return g;
  });
  const g = mergeGeometries(parts);
  if (!g) throw new Error('No se pudo armar la hinchada');
  return g;
}

/** What moves the fans. Every stand of every ground dances to it. */
const beat = { uTime: { value: 0 }, uJump: { value: 0 } };

const fanMaterial = once(() => {
  const mat = new MeshLambertMaterial();
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, beat);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aHead; attribute float aPhase; attribute vec3 aSkin;
        uniform float uTime; uniform float uJump;`,
      )
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
        vColor.rgb = mix(vColor.rgb, aSkin, aHead);`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float beat = uTime * (5.2 + sin(aPhase * 3.0) * 1.3) + aPhase;
        transformed.y += abs(sin(beat)) * (0.02 + uJump * 0.42);
        transformed.x += sin(beat * 0.5) * (0.012 + uJump * 0.05) * position.y;`,
      );
  };
  return mat;
});

/** The fans of one stand. One mesh each, so the stands out of the picture cost nothing. */
class Crowd {
  readonly mesh: InstancedMesh<BufferGeometry, MeshLambertMaterial>;
  private readonly seats: number;

  constructor(
    seats: Seat[],
    /** Fans under the roof behind the goal sit in the shade. */
    private readonly dim: number,
    private readonly haze: Color,
  ) {
    const rng = makeRng(99);
    const geo = fanGeometry();
    const n = (this.seats = seats.length);
    const phase = new Float32Array(n);
    const skin = new Float32Array(n * 3);
    const c = new Color();
    for (let i = 0; i < n; i++) {
      phase[i] = rng() * Math.PI * 2;
      c.copy(hush(pick(FAN_SKINS, rng), haze === DUSK ? 0.78 : 0.74, dim, haze));
      c.toArray(skin, i * 3);
    }
    geo.setAttribute('aPhase', new InstancedBufferAttribute(phase, 1));
    geo.setAttribute('aSkin', new InstancedBufferAttribute(skin, 3));
    this.mesh = new InstancedMesh(geo, fanMaterial(), n);
    const o = new Object3D();
    seats.forEach((s, i) => {
      o.position.set(s.x, s.y, s.z);
      o.rotation.y = s.yaw;
      o.scale.setScalar(range(0.95, 1.12, rng));
      o.updateMatrix();
      this.mesh.setMatrixAt(i, o.matrix);
    });
    this.mesh.computeBoundingSphere();
    // Room for a jump.
    this.mesh.boundingSphere!.radius += 1;
  }

  paint(colors: readonly string[]): void {
    const rng = makeRng(5);
    const c = new Color();
    const inks = colors.map((h) => hush(h, 0.86, this.dim, this.haze));
    for (let i = 0; i < this.seats; i++) this.mesh.setColorAt(i, c.copy(pick(inks, rng)).multiplyScalar(range(0.92, 1.05, rng)));
    this.mesh.instanceColor!.needsUpdate = true;
  }

  /** Share of the fans that is drawn. They sit in no order, so nobody sees a gap. */
  thin(k: number): void {
    this.mesh.count = Math.floor(this.seats * k);
  }
}

function sky(theme: Theme): Mesh {
  const mat = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new Color(theme.skyTop) },
      mid: { value: new Color(theme.skyMid) },
      low: { value: new Color(theme.horizon) },
      sun: { value: new Color(theme.sun) },
      night: { value: theme.night ? 1 : 0 },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform vec3 top, mid, low, sun; uniform float night; varying vec3 vDir;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      void main(){
        vec3 d = normalize(vDir);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 c = mix(low, mid, smoothstep(0.0, 0.2, h));
        c = mix(c, top, smoothstep(0.16, 0.72, h));
        // A square sun with a faint square halo.
        vec3 s = normalize(vec3(-0.5, 0.36, -0.79));
        vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), s));
        float side = max(abs(dot(d, r)), abs(dot(d, cross(s, r)))) + step(dot(d, s), 0.0);
        c = mix(c, sun, (1.0 - step(0.085, side)) * 0.22 * (1.0 - night * 0.5));
        c = mix(c, sun, (1.0 - step(0.055, side)) * 0.85);
        if (night > 0.5) {
          vec2 g = floor(vec2(atan(d.z, d.x) * 90.0, d.y * 120.0));
          c += vec3(step(0.9955, hash(g))) * smoothstep(0.12, 0.4, h) * 0.8;
        }
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const m = new Mesh(new BoxGeometry(280, 280, 280), mat);
  m.frustumCulled = false;
  m.renderOrder = -10;
  return m;
}

/** Half sizes of the ground, stands included, that the houses leave free. */
const HOUSES_X = 39;
const HOUSES_Z = 47;

export class Stadium {
  readonly group = new Group();
  /** Everything behind the goal line: hidden when the camera sits there. */
  readonly behindGoal = new Group();
  readonly spec: StadiumSpec;
  private readonly crowds: { crowd: Crowd; behind: boolean }[] = [];
  private readonly clouds: Mesh;
  private readonly papers: Papelitos | null = null;
  private time = 0;
  private party = 0;
  private level = 0;
  private painted = '';

  /** `density` is the share of the seats that are taken. */
  constructor(spec: StadiumSpec, density: number) {
    this.spec = spec;
    const { theme } = spec;
    this.group.add(sky(theme), this.behindGoal);

    const front = new Batch();
    const behind = new Batch();
    const [rowsBack, rowsSide, rowsFar] = spec.rows;
    const rng = makeRng(3);
    const haze = theme.night ? DUSK : HAZE;
    const stand = (b: Batch, o: StandSpec): void => {
      const seats = shuffle(this.stand(b, o), rng);
      const crowd = new Crowd(seats.slice(0, Math.round(seats.length * density)), b === behind ? 0.8 : 1, haze);
      this.crowds.push({ crowd, behind: b === behind });
      (b === behind ? this.behindGoal : this.group).add(crowd.mesh);
    };
    stand(behind, { cx: 0, cz: -9.6, len: 50, yaw: 0, rows: rowsBack, trapos: rowsBack > 6 ? [-14.5, 14.5] : [], cover: 7.4 });
    stand(front, { cx: -PITCH_HALF_W - 5.2, cz: 33, len: 66, yaw: Math.PI / 2, rows: rowsSide });
    stand(front, { cx: PITCH_HALF_W + 5.2, cz: 33, len: 66, yaw: -Math.PI / 2, rows: rowsSide });
    stand(front, { cx: 0, cz: PITCH_LEN + 7, len: 50, yaw: Math.PI, rows: rowsFar });
    this.setFans(['#9fb4c0', '#8a97a5', '#c2c8c8']);
    this.farGoal(front);
    this.surroundings(front, spec);
    this.behindGoal.add(this.shadowless(new Mesh(behind.build(), paint())));
    this.group.add(this.shadowless(new Mesh(front.build(), paint())));

    this.adBoards();
    this.banners(rowsBack);
    this.floodlights(theme);

    this.clouds = this.makeClouds(theme);
    this.group.add(this.clouds);
    if (spec.papelitos) {
      this.papers = new Papelitos(density);
      this.group.add(this.papers.mesh);
    }
  }

  private shadowless(m: Mesh): Mesh {
    m.castShadow = false;
    m.receiveShadow = false;
    return m;
  }

  /** Builds a stand and returns its seats. */
  private stand(b: Batch, o: StandSpec): Seat[] {
    const { spec } = this;
    const seats: Seat[] = [];
    const cos = Math.cos(o.yaw);
    const sin = Math.sin(o.yaw);
    // Local frame: x along the stand, z away from the pitch is negative.
    const at = (x: number, y: number, z: number): [number, number, number] => [
      o.cx + x * cos + z * sin,
      y,
      o.cz - x * sin + z * cos,
    ];
    const rot: [number, number, number] = [0, o.yaw, 0];
    const sections = Math.max(3, Math.round(o.len / 9));
    const secW = o.len / sections;
    const base = 0.9;

    b.box(o.len + 1.2, base + 0.35, 0.4, spec.walls, at(0, (base + 0.35) / 2, 0.35), rot);
    for (let r = 0; r < o.rows; r++) {
      const y = base + r * ROW_H;
      const z = -r * ROW_D - ROW_D / 2;
      // One long bench per row: two close tones, no patchwork.
      b.box(o.len, ROW_H + 0.1, ROW_D, spec.seats[r % 2]!, at(0, y - ROW_H / 2, z), rot);
      // Right behind the goal the seats are covered: a plain, dark backdrop for the net.
      const covered = o.cover && r < COVER_ROWS ? o.cover : 0;
      if (covered) b.box(covered * 2, ROW_H + 0.12, ROW_D + 0.04, hushed(spec.seats[1], 0.1, 0.62), at(0, y - ROW_H / 2, z), rot);
      const step = 0.92;
      for (let x = -o.len / 2 + 0.6; x < o.len / 2 - 0.4; x += step) {
        const inSection = (((x + o.len / 2) % secW) + secW) % secW;
        if (inSection < 0.5 || inSection > secW - 0.5) continue;
        if (Math.abs(x) < covered + 0.35) continue;
        // Leaves room for the banners hanging over these rows.
        if (o.trapos?.some((t) => Math.abs(x - t) < 4.4) && r >= TRAPO_ROW && r < TRAPO_ROW + 4) continue;
        const [sx, sy, sz] = at(x, y, z + 0.1);
        seats.push({ x: sx, y: sy, z: sz, yaw: o.yaw });
      }
    }
    const top = base + o.rows * ROW_H;
    const depth = o.rows * ROW_D;
    if (spec.barrio) return seats;
    // Plain side walls, a back wall and a thin roof that hangs from behind.
    for (const s of [-1, 1]) b.box(0.5, top + 0.4, depth + 0.4, spec.walls, at(s * (o.len / 2 + 0.4), (top + 0.4) / 2, -depth / 2), rot);
    const roofY = top + 2.7;
    b.box(o.len + 1.3, roofY, 0.4, hushed(spec.walls, 0.35, 0.82), at(0, roofY / 2, -depth - 0.3), rot);
    // Lighter than its edge: it is only ever seen from below, in its own shade.
    b.box(o.len + 2, 0.28, depth + 1.4, hushed(spec.roof, 0, 2.1), at(0, roofY, -depth / 2 - 0.2), rot);
    b.box(o.len + 2, 0.5, 0.18, hushed(spec.roof, 0.1, 1.12), at(0, roofY - 0.05, 0.42), rot);
    return seats;
  }

  private farGoal(b: Batch): void {
    for (const s of [-1, 1]) b.box(0.15, 2.6, 0.15, '#ffffff', [s * 3.74, 1.3, PITCH_LEN]);
    b.box(7.4, 0.15, 0.15, '#ffffff', [0, 2.52, PITCH_LEN]);
    for (const x of [-PITCH_HALF_W, PITCH_HALF_W])
      for (const z of [0, PITCH_LEN]) {
        b.box(0.06, 1.5, 0.06, '#ffffff', [x, 0.75, z]);
        b.box(0.48, 0.32, 0.04, '#c9564c', [x + 0.27, 1.32, z]);
      }
  }

  /** Stepped hills, square trees and the painted houses of the neighbourhood. */
  private surroundings(b: Batch, spec: StadiumSpec): void {
    const rng = makeRng(41);
    const { theme } = spec;
    const night = theme.night;
    const mul = (hex: string): string => hushed(hex, night ? 0.5 : 0.8, night ? 0.45 : 1.25);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + range(-0.1, 0.1, rng);
      const r = range(105, 125, rng);
      const w = range(26, 44, rng);
      const x = Math.cos(a) * r;
      const z = 40 + Math.sin(a) * r;
      const step = range(4, 6, rng);
      for (let k = 0; k < 3; k++) b.box(w * (1 - k * 0.28), step, w * (1 - k * 0.28), theme.far, [x, step * (k + 0.5), z]);
    }
    const houseColors = ['#ff8a7a', '#ffd166', '#6cc5f5', '#8fdc8a', '#c9a2ff', '#fff3df', '#ff9f5a'];
    const houses = spec.barrio ? 34 : 26;
    const near = spec.barrio ? 40 : 58;
    for (let i = 0; i < houses; i++) {
      const a = (i / houses) * Math.PI * 2;
      const r = near + range(0, 12, rng);
      let x = Math.cos(a) * r * 1.02;
      let z = 38 + Math.sin(a) * (r + 18);
      const w = Math.round(range(5, 8, rng));
      // None of them stands where the camera goes for a corner kick.
      const inX = HOUSES_X + w / 2 - Math.abs(x);
      const inZ = HOUSES_Z + w / 2 - Math.abs(z - 32);
      if (inX > 0 && inZ > 0) {
        if (inX < inZ) x += Math.sign(x) * inX;
        else z += Math.sign(z - 32) * inZ;
      }
      const h = Math.round(range(4.5, spec.barrio ? 8 : 13, rng));
      b.box(w, h, w, mul(pick(houseColors, rng)), [x, h / 2, z]);
      const roof = mul('#b5604c');
      b.box(w + 0.8, 0.8, w + 0.8, roof, [x, h + 0.4, z]);
      b.box(w * 0.62, 0.8, w * 0.62, roof, [x, h + 1.2, z]);
      // Windows on the wall that looks at the pitch.
      const sideways = Math.abs(x) > Math.abs(z - 38);
      const fx = sideways ? -Math.sign(x) : 0;
      const fz = sideways ? 0 : -Math.sign(z - 38);
      for (let wy = 1.7; wy < h - 0.8; wy += 2.1)
        for (const o of [-1, 1])
          b.box(sideways ? 0.2 : 1, 1, sideways ? 1 : 0.2, night ? '#c9ae74' : '#bccace', [x + (fx * w) / 2 + (sideways ? 0 : o * w * 0.24), wy, z + (fz * w) / 2 + (sideways ? o * w * 0.24 : 0)]);
    }
    const treeColors = ['#3d7a50', '#4c8757', '#35704c', '#5f8f55'];
    const tree = (x: number, z: number, s: number): void => {
      b.box(0.55 * s, 1.6 * s, 0.55 * s, mul('#8a5a3a'), [x, 0.8 * s, z]);
      const leaf = pick(treeColors, rng);
      b.box(2.3 * s, 1.5 * s, 2.3 * s, mul(leaf), [x, 2.2 * s, z]);
      b.box(1.5 * s, 1.1 * s, 1.5 * s, hushed(leaf, night ? 0.5 : 0.76, night ? 0.5 : 1.4), [x, 3.5 * s, z]);
    };
    // Corners, where the stands leave a gap.
    for (const [cx, cz] of [
      [-32, -7],
      [32, -7],
      [-34, 76],
      [34, 76],
    ] as const) {
      for (let i = 0; i < 4; i++) tree(cx + range(-5, 5, rng), cz + range(-5, 4, rng), range(1.1, 1.9, rng));
    }
    if (spec.barrio) for (let i = 0; i < 16; i++) tree((i % 2 ? 1 : -1) * range(40, 46, rng), range(-6, 80, rng), range(1.2, 2, rng));
  }

  private adBoards(): void {
    const make = (list: { x: number; z: number; yaw: number }[], offset: number, blank = -1): Mesh => {
      const parts = list.map((p, i) => {
        const g = new BoxGeometry(AD_W, 0.92, 0.2);
        const uv = g.getAttribute('uv');
        const pos = g.getAttribute('position');
        const ad = blank === i ? 0 : 1 + ((i + offset) % (ADS.length - 1));
        for (let k = 0; k < uv.count; k++) {
          const u = pos.getX(k) / AD_W + 0.5;
          const v = pos.getY(k) / 0.92 + 0.5;
          uv.setXY(k, u, 1 - (ad + 1 - v) / ADS.length);
        }
        g.rotateY(p.yaw);
        g.translate(p.x, 0.5, p.z);
        g.clearGroups();
        return g;
      });
      const merged = mergeGeometries(parts);
      if (!merged) throw new Error('No se pudieron armar los carteles');
      return new Mesh(merged, adsPaint());
    };
    const back: { x: number; z: number; yaw: number }[] = [];
    for (let i = -3; i <= 3; i++) back.push({ x: i * 7.1, z: -6.4, yaw: 0 });
    // Nothing to read right behind the net.
    this.behindGoal.add(make(back, 0, 3));
    const rest: { x: number; z: number; yaw: number }[] = [];
    for (let i = 0; i < 9; i++) {
      rest.push({ x: -PITCH_HALF_W - 2.6, z: 3 + i * 7.1, yaw: Math.PI / 2 });
      rest.push({ x: PITCH_HALF_W + 2.6, z: 3 + i * 7.1, yaw: -Math.PI / 2 });
    }
    for (let i = -3; i <= 3; i++) rest.push({ x: i * 7.1, z: PITCH_LEN + 3.4, yaw: Math.PI });
    this.group.add(make(rest, 2));
  }

  private banners(rowsBack: number): void {
    const place = (i: number, x: number, y: number, z: number, yaw: number, w: number, parent: Group): void => {
      const g = new PlaneGeometry(w, w * 0.25);
      const uv = g.getAttribute('uv');
      for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - (i + 1 - uv.getY(k)) / TRAPOS.length);
      const m = new Mesh(g, traposPaint());
      m.position.set(x, y, z);
      m.rotation.y = yaw;
      parent.add(m);
    };
    if (rowsBack > 6) {
      const y = 0.9 + (TRAPO_ROW + 1.6) * ROW_H + 0.35;
      const z = -9.6 - TRAPO_ROW * ROW_D - 0.3;
      place(0, -14.5, y, z, 0, 8, this.behindGoal);
      place(1, 14.5, y, z, 0, 8, this.behindGoal);
    } else {
      place(0, -11, 1.0, -9.1, 0, 7, this.behindGoal);
      place(1, 11, 1.0, -9.1, 0, 7, this.behindGoal);
    }
    place(2, -PITCH_HALF_W - 5.1, 1.5, 20, Math.PI / 2, 8, this.group);
    place(3, PITCH_HALF_W + 5.1, 1.5, 24, -Math.PI / 2, 8, this.group);
  }

  private floodlights(theme: Theme): void {
    const b = new Batch();
    const lamps: [number, number, number][] = [];
    for (const [x, z] of [
      [-31, -12],
      [31, -12],
      [-38, 74],
      [38, 74],
    ] as const) {
      const h = 21;
      b.box(0.7, h, 0.7, hushed(this.spec.walls, 0.3), [x, h / 2, z]);
      const yaw = Math.atan2(-x, 25 - z);
      b.box(5, 3, 0.6, this.spec.roof, [x, h + 1, z], [0, yaw, 0]);
      lamps.push([x + Math.sin(yaw) * 0.6, h + 1, z + Math.cos(yaw) * 0.6]);
    }
    this.group.add(new Mesh(b.build(), paint()));
    const bulb = new Batch();
    for (const [x, y, z] of lamps) {
      const yaw = Math.atan2(-x, 25 - z);
      for (let i = -1; i <= 1; i++)
        for (const j of [-0.65, 0.65])
          bulb.box(1.05, 1.05, 0.2, '#ffffff', [x + Math.cos(yaw) * i * 1.5, y + j, z - Math.sin(yaw) * i * 1.5], [0, yaw, 0]);
    }
    this.group.add(new Mesh(bulb.build(), new MeshBasicMaterial({ color: theme.night ? '#ffffff' : '#d9ddd6' })));
    if (!theme.night) return;
    for (const [x, y, z] of lamps) {
      const s = new Sprite(glow());
      s.position.set(x, y, z);
      s.scale.setScalar(17);
      this.group.add(s);
    }
  }

  /** Flat slabs, barely lighter than the sky. */
  private makeClouds(theme: Theme): Mesh {
    const b = new Batch();
    const rng = makeRng(17);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      const r = range(95, 125, rng);
      const x = Math.cos(a) * r;
      const y = range(36, 58, rng);
      const z = 30 + Math.sin(a) * r;
      const s = range(5, 9, rng);
      b.box(s * 3.2, s * 0.5, s * 1.6, theme.cloud, [x, y, z]);
      b.box(s * 1.8, s * 0.5, s * 1.1, theme.cloud, [x + s * range(-0.5, 0.5, rng), y + s * 0.5, z]);
    }
    const mat = new MeshLambertMaterial({ vertexColors: true, emissive: new Color(theme.cloud), emissiveIntensity: theme.night ? 0.08 : 0.5, fog: false });
    return new Mesh(b.build(), mat);
  }

  setFans(colors: readonly string[]): void {
    const key = colors.join();
    if (key === this.painted) return;
    this.painted = key;
    const mixed = [...colors, '#9fb4c0', '#8a97a5'];
    for (const { crowd, behind } of this.crowds) crowd.paint(behind ? colors : mixed);
  }

  /** Share of the fans that is drawn. */
  thin(k: number): void {
    for (const { crowd } of this.crowds) crowd.thin(k);
  }

  /** 0 calm, 1 madness. */
  set excitement(v: number) {
    this.party = v;
  }

  update(dt: number): void {
    this.time += dt;
    this.level = damp(this.level, this.party, this.party > this.level ? 9 : 1.6, dt);
    beat.uTime.value += dt;
    beat.uJump.value = this.level;
    this.clouds.position.x = Math.sin(this.time * 0.012) * 14;
    this.papers?.update(dt, this.party);
  }
}

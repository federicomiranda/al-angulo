import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { damp, makeRng, pick, range } from '../core/math';
import { Batch } from './batch';
import { PITCH_HALF_W, PITCH_LEN } from './pitch';
import { ADS, TRAPOS, adsTexture, softDot, traposTexture } from './textures';
import type { StadiumSpec, Theme } from './themes';

interface Seat {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

const ROW_H = 0.55;
const ROW_D = 0.95;
const TRAPO_ROW = 3;
const FAN_SKINS = ['#ffd2ae', '#e9ae80', '#c98a5a', '#8a5232'];

function fanGeometry(): BufferGeometry {
  const body = new CylinderGeometry(0.13, 0.25, 0.52, 6, 1, true);
  body.translate(0, 0.26, 0);
  const shoulders = new SphereGeometry(0.16, 6, 2, 0, Math.PI * 2, 0, Math.PI / 2);
  shoulders.translate(0, 0.5, 0);
  const head = new SphereGeometry(0.2, 7, 5);
  head.translate(0, 0.76, 0);
  const parts = [body, shoulders, head].map((g, i) => {
    const flat = g.index ? g.toNonIndexed() : g;
    flat.deleteAttribute('uv');
    const n = flat.getAttribute('position').count;
    flat.setAttribute('aHead', new BufferAttribute(new Float32Array(n).fill(i === 2 ? 1 : 0), 1));
    return flat;
  });
  const g = mergeGeometries(parts);
  if (!g) throw new Error('No se pudo armar la hinchada');
  return g;
}

/** Instanced fans that bob all the time and go wild after a goal. */
class Crowd {
  readonly mesh: InstancedMesh<BufferGeometry, MeshLambertMaterial>;
  excitement = 0;
  private level = 0;
  private readonly uniforms = { uTime: { value: 0 }, uJump: { value: 0 } };

  constructor(seats: Seat[], colors: readonly string[]) {
    const rng = makeRng(99);
    const geo = fanGeometry();
    const n = seats.length;
    const phase = new Float32Array(n);
    const skin = new Float32Array(n * 3);
    const c = new Color();
    for (let i = 0; i < n; i++) {
      phase[i] = rng() * Math.PI * 2;
      c.set(pick(FAN_SKINS, rng));
      skin.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('aPhase', new InstancedBufferAttribute(phase, 1));
    geo.setAttribute('aSkin', new InstancedBufferAttribute(skin, 3));
    const mat = new MeshLambertMaterial();
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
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
          transformed.y += abs(sin(beat)) * (0.035 + uJump * 0.42);
          transformed.x += sin(beat * 0.5) * (0.03 + uJump * 0.08) * position.y;`,
        );
    };
    this.mesh = new InstancedMesh(geo, mat, n);
    const o = new Object3D();
    seats.forEach((s, i) => {
      o.position.set(s.x + range(-0.08, 0.08, rng), s.y, s.z);
      o.rotation.y = s.yaw + range(-0.25, 0.25, rng);
      o.scale.setScalar(range(1.0, 1.25, rng));
      o.updateMatrix();
      this.mesh.setMatrixAt(i, o.matrix);
    });
    this.mesh.frustumCulled = false;
    this.paint(colors);
  }

  paint(colors: readonly string[]): void {
    const rng = makeRng(5);
    const c = new Color();
    for (let i = 0; i < this.mesh.instanceMatrix.count; i++) {
      c.set(pick(colors, rng)).multiplyScalar(range(0.88, 1.06, rng));
      this.mesh.setColorAt(i, c);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    this.uniforms.uTime.value += dt;
    this.level = damp(this.level, this.excitement, this.excitement > this.level ? 9 : 1.6, dt);
    this.uniforms.uJump.value = this.level;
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
        vec3 s = normalize(vec3(-0.42, 0.3, -0.86));
        float k = max(dot(d, s), 0.0);
        c += sun * (pow(k, 420.0) * 1.4 + pow(k, 14.0) * 0.16) * (1.0 - night * 0.55);
        if (night > 0.5) {
          vec2 g = floor(vec2(atan(d.z, d.x) * 90.0, d.y * 120.0));
          c += vec3(step(0.9955, hash(g))) * smoothstep(0.12, 0.4, h) * 0.8;
        }
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const m = new Mesh(new SphereGeometry(240, 32, 20), mat);
  m.frustumCulled = false;
  m.renderOrder = -10;
  return m;
}

export class Stadium {
  readonly group = new Group();
  /** Everything behind the goal line: hidden when the camera sits there. */
  readonly behindGoal = new Group();
  readonly spec: StadiumSpec;
  readonly crowd: Crowd;
  private readonly clouds: Mesh;
  private readonly blimp: Group;
  private time = 0;

  constructor(spec: StadiumSpec, crowdDensity: number) {
    this.spec = spec;
    const { theme } = spec;
    this.group.add(sky(theme), this.behindGoal);

    const lambert = new MeshLambertMaterial({ vertexColors: true });
    const front = new Batch();
    const behind = new Batch();
    const seats: Seat[] = [];
    const behindSeats: Seat[] = [];
    const [rowsBack, rowsSide, rowsFar] = spec.rows;

    this.stand(behind, behindSeats, { cx: 0, cz: -8.6, len: 50, yaw: 0, rows: rowsBack, trapos: rowsBack > 6 ? [-13.5, 13.5] : [] });
    this.stand(front, seats, { cx: -PITCH_HALF_W - 5.2, cz: 33, len: 66, yaw: Math.PI / 2, rows: rowsSide });
    this.stand(front, seats, { cx: PITCH_HALF_W + 5.2, cz: 33, len: 66, yaw: -Math.PI / 2, rows: rowsSide });
    this.stand(front, seats, { cx: 0, cz: PITCH_LEN + 7, len: 50, yaw: Math.PI, rows: rowsFar });
    this.farGoal(front);
    this.surroundings(front, spec);
    this.behindGoal.add(this.shadowless(new Mesh(behind.build(), lambert)));
    this.group.add(this.shadowless(new Mesh(front.build(), lambert)));

    this.adBoards();
    this.banners(rowsBack);
    this.floodlights(theme);

    const rng = makeRng(3);
    const colors = [...spec.seats, '#ffffff'];
    const keep = (list: Seat[]): Seat[] => list.filter(() => rng() < crowdDensity);
    // One mesh per side of the pitch, so hiding the near stand hides its fans.
    this.crowd = new Crowd(keep(behindSeats), colors);
    this.sideCrowd = new Crowd(keep(seats), colors);
    this.behindGoal.add(this.crowd.mesh);
    this.group.add(this.sideCrowd.mesh);

    this.clouds = this.makeClouds(theme);
    this.group.add(this.clouds);
    this.blimp = this.makeBlimp();
    this.group.add(this.blimp);
  }

  private readonly sideCrowd: Crowd;

  private shadowless(m: Mesh): Mesh {
    m.castShadow = false;
    m.receiveShadow = false;
    return m;
  }

  private stand(
    b: Batch,
    seats: Seat[],
    o: { cx: number; cz: number; len: number; yaw: number; rows: number; trapos?: number[] },
  ): void {
    const { spec } = this;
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

    b.add(new RoundedBoxGeometry(o.len + 1.4, base + 0.5, 0.5, 2, 0.16), '#ffffff', at(0, (base + 0.5) / 2, 0.35), rot);
    for (let r = 0; r < o.rows; r++) {
      const y = base + r * ROW_H;
      const z = -r * ROW_D - ROW_D / 2;
      for (let s = 0; s < sections; s++) {
        const color = spec.seats[(s + (r >= o.rows / 2 ? 1 : 0)) % spec.seats.length]!;
        const x = -o.len / 2 + secW * (s + 0.5);
        b.add(new BoxGeometry(secW - 0.7, ROW_H + 0.1, ROW_D), color, at(x, y - ROW_H / 2, z), rot);
      }
      b.add(new BoxGeometry(o.len + 0.6, ROW_H, ROW_D), '#e9eef5', at(0, y - ROW_H / 2 - 0.05, z - 0.02), rot);
      const step = 0.78;
      for (let x = -o.len / 2 + 0.6; x < o.len / 2 - 0.4; x += step) {
        const inSection = (((x + o.len / 2) % secW) + secW) % secW;
        if (inSection < 0.55 || inSection > secW - 0.55) continue;
        // Leaves room for the banners hanging over these rows.
        if (o.trapos?.some((t) => Math.abs(x - t) < 4.4) && r >= TRAPO_ROW && r < TRAPO_ROW + 4) continue;
        const [sx, sy, sz] = at(x, y, z + 0.1);
        seats.push({ x: sx, y: sy, z: sz, yaw: o.yaw });
      }
    }
    // Side walls and the roof.
    const top = base + o.rows * ROW_H;
    const depth = o.rows * ROW_D;
    if (spec.barrio) return;
    for (const s of [-1, 1]) {
      b.add(new RoundedBoxGeometry(0.6, top + 0.8, depth + 0.6, 2, 0.2), '#ffffff', at(s * (o.len / 2 + 0.45), (top + 0.8) / 2, -depth / 2), rot);
    }
    const roofY = top + 2.5;
    b.add(new BoxGeometry(o.len + 1.4, roofY, 0.5), '#ffffff', at(0, roofY / 2, -depth - 0.3), rot);
    for (let s = 0; s < sections * 2; s++) {
      const x = -o.len / 2 + (secW / 2) * (s + 0.5);
      b.add(new RoundedBoxGeometry(secW / 2 - 0.9, 1.1, 0.3, 2, 0.14), spec.seats[s % spec.seats.length]!, at(x, top + 1.25, -depth), rot);
    }
    b.add(new RoundedBoxGeometry(o.len + 2.4, 0.5, depth + 1.8, 3, 0.24), spec.roof, at(0, roofY, -depth / 2 - 0.3), [0.07, o.yaw, 0].map((v, i) => (i === 0 && o.yaw !== 0 ? 0 : v)) as [number, number, number]);
    for (let s = 0; s <= sections; s += 2) {
      const x = -o.len / 2 + secW * s;
      b.add(new CylinderGeometry(0.13, 0.13, roofY - base, 8), '#ffffff', at(x, base + (roofY - base) / 2, 0), rot);
    }
    // Bunting along the edge of the roof.
    const n = Math.floor(o.len / 1.5);
    for (let i = 0; i < n; i++) {
      const x = -o.len / 2 + 0.75 + i * 1.5;
      const color = spec.seats[i % spec.seats.length]!;
      b.add(new ConeGeometry(0.4, 0.75, 3), color, at(x, roofY - 0.6, 0.58), [Math.PI, o.yaw, 0], [1, 1, 0.25]);
    }
  }

  private farGoal(b: Batch): void {
    for (const s of [-1, 1]) b.add(new CylinderGeometry(0.08, 0.08, 2.5, 10), '#ffffff', [s * 3.74, 1.25, PITCH_LEN]);
    b.add(new CylinderGeometry(0.08, 0.08, 7.6, 10), '#ffffff', [0, 2.5, PITCH_LEN], [0, 0, Math.PI / 2]);
    for (const x of [-PITCH_HALF_W, PITCH_HALF_W])
      for (const z of [0, PITCH_LEN]) {
        b.add(new CylinderGeometry(0.03, 0.03, 1.5, 6), '#ffffff', [x, 0.75, z]);
        b.add(new BoxGeometry(0.5, 0.34, 0.03), '#ff4d4d', [x + 0.26, 1.32, z]);
      }
  }

  /** Hills, trees and the painted houses of the neighbourhood. */
  private surroundings(b: Batch, spec: StadiumSpec): void {
    const rng = makeRng(41);
    const { theme } = spec;
    const night = theme.night;
    const mul = (hex: string): string => (night ? `#${new Color(hex).multiplyScalar(0.42).getHexString()}` : hex);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + range(-0.1, 0.1, rng);
      const r = range(120, 150, rng);
      const s = range(22, 38, rng);
      b.add(new SphereGeometry(1, 14, 8), theme.far, [Math.cos(a) * r, -6, 40 + Math.sin(a) * r], [0, 0, 0], [s, s * range(0.45, 0.7, rng), s]);
    }
    const houseColors = ['#ff8a7a', '#ffd166', '#6cc5f5', '#8fdc8a', '#c9a2ff', '#fff3df', '#ff9f5a'];
    const houses = spec.barrio ? 34 : 26;
    const near = spec.barrio ? 40 : 58;
    for (let i = 0; i < houses; i++) {
      const a = (i / houses) * Math.PI * 2;
      const r = near + range(0, 12, rng);
      const x = Math.cos(a) * r * 1.02;
      const z = 38 + Math.sin(a) * (r + 18);
      const w = range(5, 8, rng);
      const h = range(4.5, spec.barrio ? 8 : 13, rng);
      const yaw = Math.atan2(-x, 38 - z);
      const color = mul(pick(houseColors, rng));
      b.add(new RoundedBoxGeometry(w, h, w, 2, 0.35), color, [x, h / 2, z], [0, yaw, 0]);
      b.add(new ConeGeometry(w * 0.82, 2.4, 4), mul('#d9543f'), [x, h + 1.1, z], [0, yaw + Math.PI / 4, 0]);
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      for (let wy = 1.7; wy < h - 0.8; wy += 2.1) {
        for (const o of [-1, 1]) {
          b.add(
            new BoxGeometry(1, 1.1, 0.2),
            night ? '#ffe08a' : '#fdfdff',
            [x + fx * (w / 2) + fz * o * w * 0.24, wy, z + fz * (w / 2) - fx * o * w * 0.24],
            [0, yaw, 0],
          );
        }
      }
    }
    const treeColors = ['#3fae5a', '#58c05c', '#2f9a5a', '#7ccf57'];
    const tree = (x: number, z: number, s: number): void => {
      b.add(new CylinderGeometry(0.22 * s, 0.32 * s, 2.2 * s, 7), mul('#8a5a3a'), [x, 1.1 * s, z]);
      const col = mul(pick(treeColors, rng));
      b.add(new IcosahedronGeometry(1.5 * s, 2), col, [x, 3.1 * s, z], [0, 0, 0], [1, 1.08, 1]);
      b.add(new IcosahedronGeometry(1.0 * s, 2), col, [x + 0.95 * s, 2.6 * s, z + 0.3 * s]);
      b.add(new IcosahedronGeometry(0.9 * s, 2), col, [x - 0.9 * s, 2.7 * s, z - 0.2 * s]);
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
    const mat = new MeshLambertMaterial({ map: adsTexture() });
    const make = (list: { x: number; z: number; yaw: number }[], offset: number): Mesh => {
      const parts = list.map((p, i) => {
        const g = new RoundedBoxGeometry(6.9, 0.92, 0.2, 2, 0.08);
        const uv = g.getAttribute('uv');
        const pos = g.getAttribute('position');
        const ad = (i + offset) % ADS.length;
        for (let k = 0; k < uv.count; k++) {
          const u = pos.getX(k) / 6.9 + 0.5;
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
      const m = new Mesh(merged, mat);
      m.castShadow = true;
      return m;
    };
    const back: { x: number; z: number; yaw: number }[] = [];
    for (let i = -3; i <= 3; i++) back.push({ x: i * 7.1, z: -5.6, yaw: 0 });
    this.behindGoal.add(make(back, 0));
    const rest: { x: number; z: number; yaw: number }[] = [];
    for (let i = 0; i < 9; i++) {
      rest.push({ x: -PITCH_HALF_W - 2.6, z: 3 + i * 7.1, yaw: Math.PI / 2 });
      rest.push({ x: PITCH_HALF_W + 2.6, z: 3 + i * 7.1, yaw: -Math.PI / 2 });
    }
    for (let i = -3; i <= 3; i++) rest.push({ x: i * 7.1, z: PITCH_LEN + 3.4, yaw: Math.PI });
    this.group.add(make(rest, 2));
  }

  private banners(rowsBack: number): void {
    const mat = new MeshLambertMaterial({ map: traposTexture(), side: 2 });
    const place = (i: number, x: number, y: number, z: number, yaw: number, w: number, parent: Group): void => {
      const g = new PlaneGeometry(w, w * 0.25, 12, 1);
      const uv = g.getAttribute('uv');
      const pos = g.getAttribute('position');
      for (let k = 0; k < uv.count; k++) {
        uv.setY(k, 1 - (i + 1 - uv.getY(k)) / TRAPOS.length);
        // Hangs a little, like a real sheet tied at both ends.
        pos.setY(k, pos.getY(k) - 0.22 * (1 - Math.pow((pos.getX(k) / w) * 2, 2)));
      }
      g.computeVertexNormals();
      const m = new Mesh(g, mat);
      m.position.set(x, y, z);
      m.rotation.y = yaw;
      parent.add(m);
    };
    if (rowsBack > 6) {
      const y = 0.9 + (TRAPO_ROW + 1.6) * ROW_H + 0.35;
      const z = -8.6 - TRAPO_ROW * ROW_D - 0.3;
      place(0, -13.5, y, z, 0, 8, this.behindGoal);
      place(1, 13.5, y, z, 0, 8, this.behindGoal);
    } else {
      place(0, -9, 1.0, -8.2, 0, 7, this.behindGoal);
      place(1, 9, 1.0, -8.2, 0, 7, this.behindGoal);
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
      b.add(new CylinderGeometry(0.28, 0.5, h, 10), '#e4ebf3', [x, h / 2, z]);
      const yaw = Math.atan2(-x, 25 - z);
      b.add(new RoundedBoxGeometry(5, 3, 0.6, 2, 0.2), '#ffffff', [x, h + 1, z], [0.25, yaw, 0]);
      lamps.push([x + Math.sin(yaw) * 0.6, h + 1, z + Math.cos(yaw) * 0.6]);
    }
    this.group.add(new Mesh(b.build(), new MeshLambertMaterial({ vertexColors: true })));
    const bulb = new Batch();
    for (const [x, y, z] of lamps) {
      const yaw = Math.atan2(-x, 25 - z);
      for (let i = -1; i <= 1; i++)
        for (const j of [-0.65, 0.65])
          bulb.add(new CylinderGeometry(0.55, 0.55, 0.2, 14), '#ffffff', [x + Math.cos(yaw) * i * 1.5, y + j, z - Math.sin(yaw) * i * 1.5], [Math.PI / 2 + 0.25, 0, -yaw]);
    }
    this.group.add(new Mesh(bulb.build(), new MeshBasicMaterial({ color: theme.night ? '#ffffff' : '#fff6cf' })));
    if (!theme.night) return;
    const glow = new SpriteMaterial({ map: softDot('rgba(255,255,255,.55)'), color: '#cfdcff', blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.75 });
    for (const [x, y, z] of lamps) {
      const s = new Sprite(glow);
      s.position.set(x, y, z);
      s.scale.setScalar(17);
      this.group.add(s);
    }
  }

  private makeClouds(theme: Theme): Mesh {
    const b = new Batch();
    const rng = makeRng(17);
    for (let i = 0; i < 13; i++) {
      const a = (i / 13) * Math.PI * 2;
      const r = range(105, 150, rng);
      const cx = Math.cos(a) * r;
      const cz = 30 + Math.sin(a) * r;
      const cy = range(38, 66, rng);
      const s = range(4, 7.5, rng);
      for (let k = 0; k < 5; k++) {
        const o = (k - 2) * s * 0.85;
        const size = s * (1.1 - Math.abs(k - 2) * 0.24);
        b.add(new IcosahedronGeometry(size, 2), theme.cloud, [cx - Math.sin(a) * o, cy + range(0, s * 0.3, rng), cz + Math.cos(a) * o], [0, 0, 0], [1, 0.72, 1]);
      }
    }
    const mat = new MeshLambertMaterial({ vertexColors: true, emissive: new Color(theme.cloud), emissiveIntensity: theme.night ? 0.1 : 0.55, fog: false });
    return new Mesh(b.build(), mat);
  }

  private makeBlimp(): Group {
    const g = new Group();
    const b = new Batch();
    b.add(new SphereGeometry(1, 24, 16), '#ffd02e', [0, 0, 0], [0, 0, 0], [7, 2.6, 2.6]);
    b.add(new SphereGeometry(1, 24, 16, 0, Math.PI * 2, 0, 0.9), '#ff4d4d', [0, 0, 0], [0, 0, -Math.PI / 2], [2.64, 7.05, 2.64]);
    b.add(new RoundedBoxGeometry(2.4, 0.9, 1, 2, 0.3), '#ffffff', [0, -2.8, 0]);
    for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      b.add(new RoundedBoxGeometry(2, 1.8, 0.25, 2, 0.1), '#ff4d4d', [-6, Math.cos(r) * 1.9, Math.sin(r) * 1.9], [r, 0, 0]);
    }
    g.add(new Mesh(b.build(), new MeshLambertMaterial({ vertexColors: true, fog: false })));
    return g;
  }

  setFans(colors: readonly string[]): void {
    this.crowd.paint(colors);
    this.sideCrowd.paint([...colors, ...this.spec.seats]);
  }

  /** 0 calm, 1 madness. */
  set excitement(v: number) {
    this.crowd.excitement = v;
    this.sideCrowd.excitement = v;
  }

  update(dt: number): void {
    this.time += dt;
    this.crowd.update(dt);
    this.sideCrowd.update(dt);
    this.clouds.rotation.y = this.time * 0.0025;
    const a = this.time * 0.02 - 2.1;
    this.blimp.position.set(Math.cos(a) * 78, 36 + Math.sin(this.time * 0.4) * 0.8, 10 + Math.sin(a) * 78);
    this.blimp.rotation.y = -a - Math.PI / 2;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.group.traverse((o) => {
      if (o instanceof Mesh || o instanceof Sprite) {
        if (o instanceof Mesh) o.geometry.dispose();
        const m = o.material as MeshBasicMaterial;
        m.map?.dispose();
        m.dispose();
      }
    });
  }
}

import {
  BufferAttribute,
  BufferGeometry,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  RingGeometry,
  type Texture,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeRng, range } from '../core/math';
import { block, quadsGeometry } from '../core/voxel';
import { GRASS_TILE, grassTexture } from './textures';
import type { Theme } from './themes';

export const PITCH_HALF_W = 28;
export const PITCH_LEN = 80;
const LINE = 0.13;
const HALF_LINE = LINE / 2;

type Seg = { x: number; z: number; w: number; d: number };
type Arc = { x: number; z: number; r: number; from: number; to: number };

const segs: Seg[] = [];
const arcs: Arc[] = [];
const dots: { x: number; z: number; r: number }[] = [];
const rect = (x0: number, z0: number, x1: number, z1: number): void => {
  segs.push({
    x: (x0 + x1) / 2,
    z: (z0 + z1) / 2,
    w: Math.abs(x1 - x0) + LINE,
    d: Math.abs(z1 - z0) + LINE,
  });
};
const ARC_HALF = Math.acos(5.5 / 9.15);
for (const far of [false, true]) {
  const z = (v: number): number => (far ? PITCH_LEN - v : v);
  rect(-PITCH_HALF_W, z(0), PITCH_HALF_W, z(0));
  rect(-20.16, z(0), -20.16, z(16.5));
  rect(20.16, z(0), 20.16, z(16.5));
  rect(-20.16, z(16.5), 20.16, z(16.5));
  rect(-9.16, z(0), -9.16, z(5.5));
  rect(9.16, z(0), 9.16, z(5.5));
  rect(-9.16, z(5.5), 9.16, z(5.5));
  dots.push({ x: 0, z: z(11), r: 0.17 });
  const mid = far ? -Math.PI / 2 : Math.PI / 2;
  arcs.push({ x: 0, z: z(11), r: 9.15, from: mid - ARC_HALF, to: mid + ARC_HALF });
}
rect(-PITCH_HALF_W, 0, -PITCH_HALF_W, PITCH_LEN);
rect(PITCH_HALF_W, 0, PITCH_HALF_W, PITCH_LEN);
rect(-PITCH_HALF_W, PITCH_LEN / 2, PITCH_HALF_W, PITCH_LEN / 2);
arcs.push({ x: 0, z: PITCH_LEN / 2, r: 9.15, from: 0, to: Math.PI * 2 });
dots.push({ x: 0, z: PITCH_LEN / 2, r: 0.2 });
arcs.push({ x: -PITCH_HALF_W, z: 0, r: 1, from: 0, to: Math.PI / 2 });
arcs.push({ x: PITCH_HALF_W, z: 0, r: 1, from: Math.PI / 2, to: Math.PI });

/** Room a clump takes around its centre. */
const CLUMP = 0.1;

function onLine(x: number, z: number): boolean {
  for (const s of segs) if (Math.abs(x - s.x) <= s.w / 2 + CLUMP && Math.abs(z - s.z) <= s.d / 2 + CLUMP) return true;
  for (const a of arcs) {
    const dx = x - a.x;
    const dz = z - a.z;
    if (Math.abs(Math.hypot(dx, dz) - a.r) > HALF_LINE + CLUMP) continue;
    const ang = Math.atan2(dz, dx);
    if (ang >= a.from && ang <= a.to) return true;
    if (a.to - a.from > 6) return true;
  }
  for (const d of dots) if (Math.max(Math.abs(x - d.x), Math.abs(z - d.z)) <= d.r + CLUMP) return true;
  return false;
}

function linesGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (const s of segs) {
    const g = new PlaneGeometry(s.w, s.d);
    g.rotateX(-Math.PI / 2);
    g.translate(s.x, 0, s.z);
    parts.push(g);
  }
  for (const a of arcs) {
    const g = new RingGeometry(a.r - HALF_LINE, a.r + HALF_LINE, 72, 1, -a.to, a.to - a.from);
    g.rotateX(-Math.PI / 2);
    g.translate(a.x, 0, a.z);
    parts.push(g);
  }
  for (const d of dots) {
    const g = new PlaneGeometry(d.r * 1.8, d.r * 1.8);
    g.rotateX(-Math.PI / 2);
    g.translate(d.x, 0, d.z);
    parts.push(g);
  }
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error('No se pudieron armar las líneas');
  return merged;
}

const PATCH = 9.5;
const CELL = 0.125;

/** Ground, painted lines and little clumps of grass near the action. */
export class Pitch {
  readonly group = new Group();
  private readonly ground: Mesh<PlaneGeometry, MeshStandardMaterial>;
  private readonly tufts: InstancedMesh<BufferGeometry, MeshStandardMaterial>;
  private readonly local: Float32Array;
  private readonly painted: InstancedBufferAttribute;
  private readonly uniforms = {
    uTime: { value: 0 },
    uGround: { value: null as Texture | null },
    uCenter: { value: { x: 0, y: 0 } },
    uSway: { value: 0.35 },
  };

  constructor(theme: Theme, tufts: number) {
    const map = grassTexture(theme.grassLight, theme.grassDark);
    const W = 150;
    const L = 170;
    map.repeat.set(1, 1);
    const plane = new PlaneGeometry(W, L);
    plane.rotateX(-Math.PI / 2);
    plane.translate(0, 0, 40);
    // World-space UVs so the clumps can sample exactly the same colour.
    const pos = plane.getAttribute('position');
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uv[i * 2] = pos.getX(i) / GRASS_TILE;
      uv[i * 2 + 1] = pos.getZ(i) / GRASS_TILE;
    }
    plane.setAttribute('uv', new BufferAttribute(uv, 2));
    this.ground = new Mesh(plane, new MeshStandardMaterial({ map, roughness: 0.95, envMapIntensity: 0.25 }));
    this.ground.receiveShadow = true;
    this.group.add(this.ground);

    const lines = new Mesh(
      linesGeometry(),
      new MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.9,
        envMapIntensity: 0.4,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }),
    );
    lines.position.y = 0.012;
    lines.receiveShadow = true;
    this.group.add(lines);

    this.uniforms.uGround.value = map;
    this.local = new Float32Array(tufts * 2);
    this.painted = new InstancedBufferAttribute(new Float32Array(tufts), 1);
    this.tufts = this.buildTufts(tufts);
    this.group.add(this.tufts);
    this.focus(0, 10);
  }

  private buildTufts(count: number): InstancedMesh<BufferGeometry, MeshStandardMaterial> {
    // A clump of three little blocks, without the faces nobody sees.
    const clump = [
      ...block(0, 0.045, 0, 0.034, 0.09, 0.034, '#fff'),
      ...block(0.045, 0.026, 0.02, 0.034, 0.052, 0.034, '#fff'),
      ...block(-0.02, 0.032, 0.05, 0.034, 0.064, 0.034, '#fff'),
    ].filter((q) => q.n[1] >= 0);
    const geo = quadsGeometry(clump);
    geo.deleteAttribute('color');
    geo.setAttribute('aPainted', this.painted);

    // Same finish as the ground, so only the shape stands out.
    const mat = new MeshStandardMaterial({ roughness: 0.95, envMapIntensity: 0.25 });
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute float aPainted;
          uniform float uTime; uniform float uSway; uniform vec2 uCenter;
          varying vec2 vGrass; varying float vTip;`,
        )
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
        .replace(
          '#include <begin_vertex>',
          `vec3 transformed = vec3(position);
          vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          float edge = 1.0 - smoothstep(${(PATCH * 0.6).toFixed(2)}, ${PATCH.toFixed(2)}, distance(root.xz, uCenter));
          // Nothing grows on the painted lines: they stay crisp.
          transformed *= edge * (1.0 - aPainted);
          vTip = clamp(position.y / 0.09, 0.0, 1.0);
          float wave = sin(uTime * 2.1 + root.x * 0.9 + root.z * 0.6) + 0.5 * sin(uTime * 4.3 + root.x * 2.1);
          transformed.x += wave * vTip * 0.02 * uSway * edge;
          vGrass = root.xz / ${GRASS_TILE.toFixed(1)};`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uGround;
          varying vec2 vGrass; varying float vTip;`,
        )
        .replace(
          '#include <map_fragment>',
          `vec3 g = texture2D(uGround, vGrass).rgb;
          diffuseColor.rgb = g * mix(0.96, 1.2, vTip);`,
        );
    };

    const mesh = new InstancedMesh(geo, mat, count);
    const o = new Object3D();
    const place = makeRng(23);
    for (let i = 0; i < count; i++) {
      const r = Math.sqrt(place()) * PATCH;
      const a = place() * Math.PI * 2;
      // On the same squares as the ground, always square to the pitch.
      const x = Math.round((Math.cos(a) * r) / CELL) * CELL;
      const z = Math.round((Math.sin(a) * r) / CELL) * CELL;
      this.local[i * 2] = x;
      this.local[i * 2 + 1] = z;
      o.position.set(x, 0, z);
      o.rotation.y = Math.floor(place() * 4) * (Math.PI / 2);
      o.scale.setScalar(range(0.7, 1.15, place));
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    }
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  }

  /** Moves the clumps around a point and hides the ones that sit on a line. */
  focus(x: number, z: number): void {
    this.tufts.position.set(x, 0, z);
    this.uniforms.uCenter.value.x = x;
    this.uniforms.uCenter.value.y = z;
    for (let i = 0; i < this.painted.count; i++) {
      this.painted.setX(i, onLine(x + this.local[i * 2]!, z + this.local[i * 2 + 1]!) ? 1 : 0);
    }
    this.painted.needsUpdate = true;
  }

  setWind(strength: number): void {
    this.uniforms.uSway.value = 0.35 + strength * 0.22;
  }

  setDensity(k: number): void {
    this.tufts.count = Math.floor(this.painted.count * k);
  }

  update(dt: number): void {
    this.uniforms.uTime.value += dt;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.uniforms.uGround.value?.dispose();
    this.group.traverse((o) => {
      if (o instanceof Mesh) {
        o.geometry.dispose();
        (o.material as MeshStandardMaterial).dispose();
      }
    });
    this.tufts.dispose();
  }
}

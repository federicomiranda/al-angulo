import { BoxGeometry, BufferAttribute, BufferGeometry, Color, Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type T3 = [number, number, number];

/** Merges many coloured primitives into one draw call. */
export class Batch {
  private readonly parts: BufferGeometry[] = [];

  add(geo: BufferGeometry, color: string, at: T3 = [0, 0, 0], rot: T3 = [0, 0, 0], scale: T3 = [1, 1, 1]): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.applyMatrix4(
      new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...rot)), new Vector3(...scale)),
    );
    const n = g.getAttribute('position').count;
    const c = new Color(color);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new BufferAttribute(col, 3));
    g.deleteAttribute('uv');
    g.clearGroups();
    this.parts.push(g);
    return this;
  }

  /** A block by its size and centre: what nearly everything here is made of. */
  box(w: number, h: number, d: number, color: string, at: T3, rot: T3 = [0, 0, 0]): this {
    return this.add(new BoxGeometry(w, h, d), color, at, rot);
  }

  get empty(): boolean {
    return this.parts.length === 0;
  }

  build(): BufferGeometry {
    const g = mergeGeometries(this.parts, false);
    if (!g) throw new Error('No se pudo unir la geometría');
    return g;
  }
}

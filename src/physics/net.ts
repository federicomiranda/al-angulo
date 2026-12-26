import { BAR_Y, NET_BOTTOM_D, NET_TOP_D, POST_X } from './constants';
import type { NetPush } from './ball';

/**
 * Goal net as a Verlet cloth. Nodes are welded across panels, pinned to the
 * frame and to the ground, and softly pulled back to their resting shape.
 */
export class NetCloth {
  readonly positions: Float32Array;
  readonly uvs: Float32Array;
  readonly indices: Uint16Array;
  readonly count: number;
  awake = 0;

  private readonly prev: Float32Array;
  private readonly rest: Float32Array;
  private readonly pinned: Uint8Array;
  private readonly links: Uint16Array;
  private readonly lengths: Float32Array;

  constructor() {
    const pos: number[] = [];
    const uv: number[] = [];
    const pin: number[] = [];
    const idx: number[] = [];
    const weld = new Map<string, number>();
    const links = new Map<string, [number, number]>();

    const node = (x: number, y: number, z: number, u: number, v: number, pinned: boolean): number => {
      const key = `${Math.round(x * 200)}|${Math.round(y * 200)}|${Math.round(z * 200)}`;
      const found = weld.get(key);
      if (found !== undefined) {
        if (pinned) pin[found] = 1;
        return found;
      }
      const i = pos.length / 3;
      weld.set(key, i);
      pos.push(x, y, z);
      uv.push(u, v);
      pin.push(pinned ? 1 : 0);
      return i;
    };
    const link = (a: number, b: number): void => {
      if (a !== b) links.set(a < b ? `${a}-${b}` : `${b}-${a}`, [a, b]);
    };
    const panel = (
      nu: number,
      nv: number,
      at: (u: number, v: number) => [number, number, number],
      uvAt: (x: number, y: number, z: number) => [number, number],
      isPinned: (u: number, v: number) => boolean,
    ): void => {
      const grid: number[][] = [];
      for (let j = 0; j <= nv; j++) {
        const row: number[] = [];
        for (let i = 0; i <= nu; i++) {
          const [x, y, z] = at(i / nu, j / nv);
          const [tu, tv] = uvAt(x, y, z);
          row.push(node(x, y, z, tu, tv, isPinned(i / nu, j / nv)));
        }
        grid.push(row);
      }
      for (let j = 0; j <= nv; j++) {
        for (let i = 0; i <= nu; i++) {
          const a = grid[j]![i]!;
          if (i < nu) link(a, grid[j]![i + 1]!);
          if (j < nv) link(a, grid[j + 1]![i]!);
          if (i < nu && j < nv) {
            const b = grid[j]![i + 1]!;
            const c = grid[j + 1]![i]!;
            const d = grid[j + 1]![i + 1]!;
            idx.push(a, b, d, a, d, c);
          }
        }
      }
    };

    const NX = 26;
    const NY = 10;
    const NZ = 6;
    const depthAt = (y: number): number => NET_BOTTOM_D + (NET_TOP_D - NET_BOTTOM_D) * (y / BAR_Y);
    // Texture coordinates are continuous in metres across the welded edges.
    panel(
      NX,
      NY,
      (u, v) => [-POST_X + 2 * POST_X * u, BAR_Y * v, -depthAt(BAR_Y * v)],
      (x, y) => [x, y],
      (u, v) => v === 0 || (v === 1 && (u === 0 || u === 1)),
    );
    panel(
      NX,
      NZ,
      (u, v) => [-POST_X + 2 * POST_X * u, BAR_Y, -NET_TOP_D * (1 - v)],
      (x, y, z) => [x, y + (NET_TOP_D + z)],
      (_u, v) => v === 1,
    );
    for (const s of [-1, 1]) {
      panel(
        NZ,
        NY,
        (u, v) => [s * POST_X, BAR_Y * v, -depthAt(BAR_Y * v) * (1 - u)],
        (x, y, z) => [x + s * (depthAt(y) + z), y],
        (u, v) => u === 1 || v === 0,
      );
    }

    this.count = pos.length / 3;
    this.positions = new Float32Array(pos);
    this.prev = new Float32Array(pos);
    this.rest = new Float32Array(pos);
    this.uvs = new Float32Array(uv);
    this.pinned = new Uint8Array(pin);
    this.indices = new Uint16Array(idx);
    const flat = [...links.values()];
    this.links = new Uint16Array(flat.flat());
    this.lengths = new Float32Array(
      flat.map(([a, b]) =>
        Math.hypot(pos[a * 3]! - pos[b * 3]!, pos[a * 3 + 1]! - pos[b * 3 + 1]!, pos[a * 3 + 2]! - pos[b * 3 + 2]!),
      ),
    );
  }

  /** Returns true when the mesh moved and needs uploading. */
  update(dt: number, push: NetPush): boolean {
    if (push.active) this.awake = 2.6;
    if (this.awake <= 0) return false;
    this.awake -= dt;
    const steps = Math.max(1, Math.min(4, Math.round(dt * 180)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) this.step(h, push);
    if (this.awake <= 0) {
      this.positions.set(this.rest);
      this.prev.set(this.rest);
    }
    return true;
  }

  reset(): void {
    this.positions.set(this.rest);
    this.prev.set(this.rest);
    this.awake = 0;
  }

  private step(dt: number, push: NetPush): void {
    const { positions: p, prev, rest, pinned, links, lengths } = this;
    const damping = Math.exp(-3.2 * dt);
    // The pull home grows as the net falls asleep, so it never snaps.
    const home = 1 - Math.exp(-(this.awake < 0.8 ? 9 : 2.2) * dt);
    const gravity = -3 * dt * dt;
    for (let i = 0; i < this.count; i++) {
      if (pinned[i]) continue;
      const k = i * 3;
      for (let a = 0; a < 3; a++) {
        const cur = p[k + a]!;
        let next = cur + (cur - prev[k + a]!) * damping + (a === 1 ? gravity : 0);
        next += (rest[k + a]! - next) * home;
        prev[k + a] = cur;
        p[k + a] = next;
      }
    }
    if (push.active) this.applyPush(push);
    for (let iter = 0; iter < 3; iter++) {
      for (let l = 0; l < lengths.length; l++) {
        const a = links[l * 2]!;
        const b = links[l * 2 + 1]!;
        const ka = a * 3;
        const kb = b * 3;
        const dx = p[kb]! - p[ka]!;
        const dy = p[kb + 1]! - p[ka + 1]!;
        const dz = p[kb + 2]! - p[ka + 2]!;
        const d = Math.hypot(dx, dy, dz) || 1e-6;
        // Slack string: only resists being stretched beyond a little give.
        const max = lengths[l]! * 1.12;
        if (d <= max) continue;
        const f = ((d - max) / d) * 0.5;
        const wa = pinned[a] ? 0 : pinned[b] ? 2 : 1;
        const wb = pinned[b] ? 0 : pinned[a] ? 2 : 1;
        p[ka] = p[ka]! + dx * f * wa;
        p[ka + 1] = p[ka + 1]! + dy * f * wa;
        p[ka + 2] = p[ka + 2]! + dz * f * wa;
        p[kb] = p[kb]! - dx * f * wb;
        p[kb + 1] = p[kb + 1]! - dy * f * wb;
        p[kb + 2] = p[kb + 2]! - dz * f * wb;
      }
    }
    if (push.active) this.applyPush(push);
  }

  private applyPush(push: NetPush): void {
    const { positions: p, rest, pinned } = this;
    const spread = 0.42 + push.depth * 0.5;
    for (let i = 0; i < this.count; i++) {
      if (pinned[i]) continue;
      const k = i * 3;
      const rx = rest[k]! - push.p.x;
      const ry = rest[k + 1]! - push.p.y;
      const rz = rest[k + 2]! - push.p.z;
      const along = rx * push.n.x + ry * push.n.y + rz * push.n.z;
      if (Math.abs(along) > push.depth + 0.5) continue;
      const lx = rx - along * push.n.x;
      const ly = ry - along * push.n.y;
      const lz = rz - along * push.n.z;
      const lateral2 = lx * lx + ly * ly + lz * lz;
      if (lateral2 > spread * spread * 6) continue;
      const want = push.depth * Math.exp(-lateral2 / (spread * spread));
      const cur =
        (p[k]! - rest[k]!) * push.n.x + (p[k + 1]! - rest[k + 1]!) * push.n.y + (p[k + 2]! - rest[k + 2]!) * push.n.z;
      if (cur >= want) continue;
      const add = want - cur;
      p[k] = p[k]! + push.n.x * add;
      p[k + 1] = p[k + 1]! + push.n.y * add;
      p[k + 2] = p[k + 2]! + push.n.z * add;
    }
  }
}

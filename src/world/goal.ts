import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
} from 'three';
import type { NetPush } from '../physics/ball';
import { BAR_Y, NET_BOTTOM_D, NET_TOP_D, POST_R, POST_X } from '../physics/constants';
import { NetCloth } from '../physics/net';
import { Batch } from './batch';
import { netTexture } from './textures';

export class Goal {
  readonly group = new Group();
  readonly cloth = new NetCloth();
  private readonly frame: Mesh<BufferGeometry, MeshStandardMaterial>;
  private readonly net: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly netPos: BufferAttribute;
  private shake = 0;
  private shakeTime = 0;

  constructor() {
    const b = new Batch();
    const white = '#ffffff';
    const w = POST_R * 2;
    for (const s of [-1, 1]) b.box(w, BAR_Y + POST_R, w, white, [s * POST_X, (BAR_Y + POST_R) / 2, 0]);
    b.box(POST_X * 2 - w, w, w, white, [0, BAR_Y, 0]);
    this.frame = new Mesh(b.build(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.45, envMapIntensity: 1.1, emissive: '#ffffff', emissiveIntensity: 0.12 }));
    this.frame.castShadow = true;
    this.frame.receiveShadow = true;
    this.group.add(this.frame);

    const back = new Batch();
    const grey = '#c3ccd2';
    const r = 0.06;
    const dz = NET_BOTTOM_D - NET_TOP_D;
    for (const s of [-1, 1]) {
      back.box(r, r, NET_TOP_D, grey, [s * POST_X, BAR_Y, -NET_TOP_D / 2]);
      back.box(r, Math.hypot(dz, BAR_Y), r, grey, [s * POST_X, BAR_Y / 2, -(NET_TOP_D + NET_BOTTOM_D) / 2], [Math.atan2(dz, BAR_Y), 0, 0]);
      back.box(r, r, NET_BOTTOM_D, grey, [s * POST_X, r / 2, -NET_BOTTOM_D / 2]);
    }
    back.box(POST_X * 2, r, r, grey, [0, r / 2, -NET_BOTTOM_D]);
    const support = new Mesh(back.build(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
    support.castShadow = true;
    this.group.add(support);

    const geo = new BufferGeometry();
    this.netPos = new BufferAttribute(this.cloth.positions, 3);
    geo.setAttribute('position', this.netPos);
    geo.setAttribute('uv', new BufferAttribute(this.cloth.uvs, 2));
    geo.setIndex(new BufferAttribute(this.cloth.indices, 1));
    this.net = new Mesh(
      geo,
      // In two passes, Three would look its shader up again twice per frame, and nobody can tell.
      new MeshBasicMaterial({ map: netTexture(), transparent: true, side: DoubleSide, forceSinglePass: true, depthWrite: false, opacity: 0.92 }),
    );
    this.net.frustumCulled = false;
    this.net.renderOrder = 2;
    this.group.add(this.net);
  }

  /** The net is thinner when the camera looks through it. */
  setNetOpacity(o: number): void {
    this.net.material.opacity = o;
  }

  setNight(night: boolean): void {
    this.net.material.color.set(night ? '#dfe5ff' : '#ffffff');
  }

  rattle(speed: number): void {
    this.shake = Math.min(1, speed / 22);
    this.shakeTime = 0;
  }

  reset(): void {
    this.cloth.reset();
    this.netPos.needsUpdate = true;
    this.shake = 0;
    this.frame.position.set(0, 0, 0);
  }

  update(dt: number, push: NetPush): void {
    if (this.cloth.update(dt, push)) this.netPos.needsUpdate = true;
    if (this.shake > 0.01) {
      this.shakeTime += dt;
      this.shake *= Math.exp(-5.5 * dt);
      this.frame.position.z = Math.sin(this.shakeTime * 95) * 0.035 * this.shake;
      this.frame.position.y = Math.sin(this.shakeTime * 120) * 0.02 * this.shake;
    }
  }
}

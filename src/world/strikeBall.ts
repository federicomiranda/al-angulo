import {
  BufferGeometry,
  CanvasTexture,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  Vector3,
} from 'three';
import { damp } from '../core/math';
import type { Engine } from '../core/engine';
import type { Strike } from '../input/kick';
import { canvas, toTexture } from './textures';

export interface BallSpot {
  /** Centre and radius in CSS pixels. */
  x: number;
  y: number;
  r: number;
}

function vignette(): CanvasTexture {
  const { el, ctx } = canvas(256, 256);
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, 'rgba(10,26,38,.72)');
  g.addColorStop(0.5, 'rgba(10,26,38,.6)');
  g.addColorStop(0.78, 'rgba(10,26,38,.22)');
  g.addColorStop(1, 'rgba(10,26,38,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return toTexture(el);
}

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const REST = new Quaternion().setFromAxisAngle(X, 0.3).multiply(new Quaternion().setFromAxisAngle(Y, -0.36));

/** The real ball, up close: where the player picks the spot to strike. */
export class StrikeBall {
  readonly scene = new Scene();
  readonly camera = new OrthographicCamera(0, 1, 0, -1, -2000, 2000);
  private readonly ball: Mesh<BufferGeometry, MeshStandardMaterial>;
  private readonly shade: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private spot: BallSpot = { x: 0, y: 0, r: 100 };
  private from: BallSpot = this.spot;
  private grow = 0;
  private open = false;
  private readonly tilt = { x: 0, y: 0 };
  private readonly q = new Quaternion();

  constructor(private readonly engine: Engine) {
    this.ball = new Mesh(new BufferGeometry(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.55, envMapIntensity: 0.75 }));
    this.shade = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: vignette(), transparent: true, depthWrite: false, toneMapped: false }));
    const key = new DirectionalLight('#fff3dc', 2.5);
    key.position.set(-0.7, 1.1, 1.2);
    this.scene.add(this.shade, this.ball, key, new HemisphereLight('#eaf4ff', '#5f7a66', 1.25));
  }

  /** Shares the ball on the pitch: whoever made the geometry disposes of it. */
  setGeometry(g: BufferGeometry): void {
    this.ball.geometry = g;
  }

  /** Grows out of the ball on the pitch, so both read as the same one. */
  show(from: BallSpot, to: BallSpot): void {
    this.from = from;
    this.spot = to;
    this.grow = 0;
    this.open = true;
    this.tilt.x = this.tilt.y = 0;
    this.engine.overlay = this;
    this.update(0, { x: 0, y: 0 });
  }

  move(to: BallSpot): void {
    this.spot = to;
  }

  hide(): void {
    this.open = false;
  }

  /** 0..1, how far the close-up has opened. */
  get opened(): number {
    return this.grow;
  }

  update(dt: number, s: Strike): void {
    if (!this.engine.overlay) return;
    this.grow = damp(this.grow, this.open ? 1 : 0, this.open ? 15 : 26, dt);
    if (!this.open && this.grow < 0.03) {
      this.engine.overlay = null;
      return;
    }
    const { width, height } = this.engine;
    this.camera.right = width;
    this.camera.bottom = -height;
    this.camera.updateProjectionMatrix();
    const k = this.grow;
    const { from, spot } = this;
    // Closing fades in place: the kick is already on its way.
    const x = this.open ? from.x + (spot.x - from.x) * k : spot.x;
    const y = this.open ? from.y + (spot.y - from.y) * k : spot.y;
    const r = this.open ? from.r + (spot.r - from.r) * k : spot.r * (0.7 + 0.3 * k);
    this.ball.position.set(x, -y, 0);
    this.ball.scale.setScalar(Math.max(0.001, this.open ? r : r * Math.min(1, k * 1.6)));
    this.shade.position.set(x, -y, -500);
    this.shade.scale.set(r * 4.1, r * 4.1, 1);
    this.shade.material.opacity = k;
    this.tilt.x = damp(this.tilt.x, s.x, 14, dt);
    this.tilt.y = damp(this.tilt.y, s.y, 14, dt);
    // Leans away from the boot, a hint of the spin to come.
    this.ball.quaternion
      .copy(this.q.setFromAxisAngle(Y, -this.tilt.x * 0.22))
      .multiply(this.q.setFromAxisAngle(X, this.tilt.y * 0.22))
      .multiply(REST);
  }

  get active(): boolean {
    return this.open;
  }
}

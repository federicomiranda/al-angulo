import { Quaternion, Vector3, type Mesh } from 'three';
import { Toy } from '../actors/toy';
import type { Director } from '../camera/director';
import { clamp, lerp, smooth, type V3 } from '../core/math';

/** Pictures per second, and how many fit: ten seconds, more than any kick lasts. */
const RATE = 30;
const MAX = RATE * 10;
/** Where the ball and the camera go in each picture, before the players. */
const BALL = 0;
const CAMERA = 7;
const CAST = CAMERA + 7;
/** Pictures that bring everybody from where the play began to where the kick found them. */
const BRIDGE = 7;
/** What is kept after the result, in pictures. The rest is only waiting. */
const TAIL = RATE * 0.45;

/** How long it takes to run `n` pictures backwards, in seconds. */
export const rewindTime = (n: number): number => clamp((n / RATE) * 0.42, 0.65, 1.15);

/**
 * Films a kick as it happens to run it backwards: the ball, the camera and
 * every player. It fills the same table again and again, so nothing is
 * allocated while the ball flies.
 */
export class Tape {
  private data = new Float32Array(0);
  private cast: Toy[] = [];
  private size = CAST;
  private n = 0;
  private since = 0;
  private state: 'off' | 'still' | 'on' | 'back' = 'off';
  /** Last picture of the story. */
  private end = 0;
  private marked = false;
  private t = 0;
  private dur = 1;
  private readonly q = new Quaternion();
  private readonly pos = new Vector3();
  private readonly look = new Vector3();

  constructor(
    private readonly ball: Mesh,
    private readonly director: Director,
  ) {}

  get running(): boolean {
    return this.state === 'back';
  }

  /** A single picture of how things stand: where the tape will lead back to. */
  load(cast: Iterable<Toy>): void {
    this.cast = [...cast];
    this.size = CAST + this.cast.length * Toy.STANCE;
    const need = this.size * MAX;
    if (this.data.length < need) this.data = new Float32Array(need);
    this.n = 0;
    this.marked = false;
    this.state = 'still';
    this.take();
  }

  /** From here on, everything is filmed. */
  roll(): void {
    if (this.state !== 'still') return;
    this.state = 'on';
    this.since = 0;
    this.take();
    // The first picture may be old: whatever moved since then glides from one to the other.
    const { data, size } = this;
    data.copyWithin(CAMERA, size + CAMERA, size + CAMERA + 7);
    data.copyWithin(size * BRIDGE, size, size * 2);
    for (let i = 1; i < BRIDGE; i++) this.mix(data, i * size, 0, BRIDGE * size, i / BRIDGE);
    this.n = BRIDGE + 1;
  }

  /** The result is known: what comes next is not worth running back. */
  mark(): void {
    if (this.state !== 'on' || this.marked) return;
    this.marked = true;
    this.end = this.n + TAIL;
  }

  /** One look per frame of the game. */
  film(real: number): void {
    if (this.state !== 'on') return;
    this.since += real;
    if (this.since < 1 / RATE) return;
    // Slow frames are not made up later: the tape is only a little shorter.
    this.since = Math.min(this.since - 1 / RATE, 1 / RATE);
    if (this.n < (this.marked ? Math.min(this.end, MAX) : MAX)) this.take();
  }

  /** Starts to run backwards. Returns the seconds it will take. */
  back(still = false): number {
    this.roll();
    if (this.state !== 'on') return 0;
    this.state = 'back';
    this.t = 0;
    this.dur = still ? 0.25 : rewindTime(this.n);
    this.flat = still;
    return this.dur;
  }
  private flat = false;

  /** Moves everything to where it was. `ballAt` learns where the ball is drawn. */
  step(real: number, ballAt: V3): void {
    if (this.state !== 'back') return;
    this.t = Math.min(this.dur, this.t + real);
    const at = this.flat ? 0 : (1 - smooth(this.t / this.dur)) * (this.n - 1);
    const i = Math.floor(at);
    const a = i * this.size;
    const b = Math.min(this.n - 1, i + 1) * this.size;
    const k = at - i;
    const d = this.data;
    const m = (j: number): number => lerp(d[a + j]!, d[b + j]!, k);
    this.ball.position.set(m(BALL), m(BALL + 1), m(BALL + 2));
    this.q.set(m(BALL + 3), m(BALL + 4), m(BALL + 5), m(BALL + 6)).normalize();
    this.ball.quaternion.copy(this.q);
    ballAt.x = this.ball.position.x;
    ballAt.y = this.ball.position.y;
    ballAt.z = this.ball.position.z;
    this.director.place(this.pos.set(m(CAMERA), m(CAMERA + 1), m(CAMERA + 2)), this.look.set(m(CAMERA + 3), m(CAMERA + 4), m(CAMERA + 5)), m(CAMERA + 6));
    for (let c = 0; c < this.cast.length; c++) this.cast[c]!.recall(d, a + CAST + c * Toy.STANCE, b + CAST + c * Toy.STANCE, k, real);
  }

  /** Forgets it all. */
  eject(): void {
    this.state = 'off';
    this.cast = [];
    this.n = 0;
  }

  private take(): void {
    if (this.n >= MAX) return;
    const { data, ball } = this;
    const at = this.n * this.size;
    ball.position.toArray(data, at + BALL);
    ball.quaternion.toArray(data, at + BALL + 3);
    this.director.now.pos.toArray(data, at + CAMERA);
    this.director.now.look.toArray(data, at + CAMERA + 3);
    data[at + CAMERA + 6] = this.director.now.fov;
    for (let c = 0; c < this.cast.length; c++) this.cast[c]!.record(data, at + CAST + c * Toy.STANCE);
    this.n++;
  }

  private mix(d: Float32Array, out: number, a: number, b: number, k: number): void {
    for (let j = 0; j < this.size; j++) d[out + j] = lerp(d[a + j]!, d[b + j]!, k);
  }
}

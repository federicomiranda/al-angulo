import {
  BackSide,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  OrthographicCamera,
  PCFShadowMap,
  PMREMGenerator,
  PerspectiveCamera,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  type Object3D,
  type Texture,
  type WebGLRenderer,
} from 'three';
import type { Theme } from '../world/themes';
import { Adaptive } from './adaptive';
import { clamp } from './math';
import { GRAPHICS, STEPS } from './profile';

/** Renderer, lights and frame loop, with resolution that adapts to the device. */
export class Engine {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(50, 1, 0.1, 420);
  readonly sun = new DirectionalLight('#ffffff', 3);
  readonly hemi = new HemisphereLight('#ffffff', '#88cc66', 1.2);
  /** Drawn on top of everything, in screen pixels: the close-up of the ball. */
  overlay: { scene: Scene; camera: OrthographicCamera } | null = null;
  width = 1;
  height = 1;
  onFrame: (dt: number) => void = () => {};
  onResize: () => void = () => {};
  /** Quality step in use: the stage thins out grass and fans with it. */
  onQuality: (level: number) => void = () => {};
  /** The video card took the picture away (false), or gave it back (true). */
  onContext: (ok: boolean) => void = () => {};

  private readonly adaptive = new Adaptive(STEPS - 1);
  private last = 0;
  /** Reflections of every sky seen so far. */
  private readonly envs = new Map<Theme, Texture>();
  private theme: Theme | null = null;
  private readonly fog = new Fog('#ffffff');
  private running = false;
  private lost = false;

  constructor(readonly renderer: WebGLRenderer) {
    const r = renderer;
    r.outputColorSpace = SRGBColorSpace;
    r.toneMapping = NeutralToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = PCFShadowMap;
    const { size, radius } = GRAPHICS.shadow;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(size, size);
    this.sun.shadow.radius = radius;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.025;
    this.scene.add(this.sun, this.sun.target, this.hemi);
    this.scene.fog = this.fog;
    this.focusShadows(0, 9, 16);
    // Three listens first: it holds its breath, and starts over when the context is back.
    r.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
      this.onContext(false);
    });
    r.domElement.addEventListener('webglcontextrestored', () => {
      // What was painted straight on the video card is gone for good.
      for (const t of this.envs.values()) t.dispose();
      this.envs.clear();
      if (this.theme) this.applyTheme(this.theme);
      this.lost = false;
      this.onContext(true);
    });
    addEventListener('resize', () => this.resize());
    addEventListener('orientationchange', () => setTimeout(() => this.resize(), 250));
    this.resize();
  }

  get aspect(): number {
    return this.width / this.height;
  }

  get portrait(): boolean {
    return this.aspect < 0.9;
  }

  /** Pixels drawn per CSS pixel. */
  get ratio(): number {
    return GRAPHICS.ratios[this.adaptive.level]!;
  }

  applyTheme(t: Theme): void {
    this.theme = t;
    this.sun.color.set(t.sun);
    this.sun.intensity = t.sunPower;
    this.sunDir = t.sunDir;
    this.hemi.color.set(t.hemiSky);
    this.hemi.groundColor.set(t.hemiGround);
    this.hemi.intensity = t.hemiPower;
    this.renderer.toneMappingExposure = t.exposure;
    this.fog.color.set(t.horizon);
    [this.fog.near, this.fog.far] = t.haze;
    let env = this.envs.get(t);
    if (!env) this.envs.set(t, (env = this.buildEnvironment(t)));
    this.scene.environment = env;
    this.scene.environmentIntensity = t.env;
    this.focusShadows(this.focusAt.x, this.focusAt.z, this.focusAt.size);
  }

  private sunDir: [number, number, number] = [-14, 24, 15];
  private focusAt = { x: 0, z: 9, size: 16 };

  /** Fits the shadow map to the part of the pitch in play. */
  focusShadows(x: number, z: number, size: number): void {
    this.focusAt = { x, z, size };
    const [dx, dy, dz] = this.sunDir;
    this.sun.position.set(x + dx * 1.6, dy * 1.6, z + dz * 1.6);
    this.sun.target.position.set(x, 0, z);
    this.sun.target.updateMatrixWorld();
    const c = this.sun.shadow.camera;
    c.left = -size;
    c.right = size;
    c.top = size;
    c.bottom = -size;
    c.near = 1;
    c.far = 110;
    c.updateProjectionMatrix();
  }

  /** Soft studio reflections painted from the sky colours. */
  private buildEnvironment(t: Theme): Texture {
    const s = new Scene();
    const dome = new Mesh(
      new SphereGeometry(10, 24, 16),
      new ShaderMaterial({
        side: BackSide,
        uniforms: {
          top: { value: new Color(t.skyTop) },
          mid: { value: new Color(t.horizon) },
          // Bounce from the ground, only faintly green so skins stay clean.
          low: { value: new Color(t.grassDark).lerp(new Color(t.hemiGround), 0.65) },
        },
        vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader:
          'uniform vec3 top, mid, low; varying vec3 d; void main(){ float h = normalize(d).y; vec3 c = mix(mid, top, smoothstep(0.05, 0.8, h)); c = mix(c, low * 0.8, smoothstep(0.02, -0.25, h)); gl_FragColor = vec4(c * 1.25, 1.0); }',
      }),
    );
    const lamp = new Mesh(new SphereGeometry(1.7, 16, 12), new MeshBasicMaterial({ color: new Color(t.sun).multiplyScalar(9) }));
    lamp.position.set(...t.sunDir).normalize().multiplyScalar(8);
    s.add(dome, lamp);
    const pmrem = new PMREMGenerator(this.renderer);
    const tex = pmrem.fromScene(s, 0.03, 0.1, 100, { size: GRAPHICS.env }).texture;
    pmrem.dispose();
    for (const m of [dome, lamp]) {
      m.geometry.dispose();
      (m.material as MeshBasicMaterial).dispose();
    }
    return tex;
  }

  resize(): void {
    const w = innerWidth;
    const h = innerHeight;
    if (!w || !h) return;
    // The bars of the browser come and go: a new buffer only when the size is new.
    if (w === this.width && h === this.height && this.renderer.getPixelRatio() === this.ratio) return;
    this.width = w;
    this.height = h;
    this.renderer.setDrawingBufferSize(w, h, this.ratio);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.onResize();
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const tick = (now: number): void => {
      if (!this.running) return;
      requestAnimationFrame(tick);
      const raw = (now - this.last) / 1000;
      this.last = now;
      if (this.lost) return;
      if (!document.hidden && this.adaptive.frame(raw)) {
        this.onQuality(this.adaptive.level);
        this.resize();
      }
      this.onFrame(clamp(raw, 0, 0.05));
      this.render();
    };
    requestAnimationFrame(tick);
  }

  stop(): void {
    this.running = false;
  }

  render(): void {
    const { renderer: r } = this;
    r.render(this.scene, this.camera);
    this.renderOverlay();
  }

  private renderOverlay(): void {
    const { overlay, renderer: r } = this;
    if (!overlay) return;
    overlay.scene.environment = this.scene.environment;
    r.shadowMap.autoUpdate = false;
    r.autoClear = false;
    r.clearDepth();
    r.render(overlay.scene, overlay.camera);
    r.autoClear = true;
    r.shadowMap.autoUpdate = true;
  }

  /**
   * Compiles whatever the game will need later on, so that no kick waits for
   * it. The props have to stay alive: the last one to go takes its shader along.
   */
  async warmUp(props: Object3D, overlay: NonNullable<Engine['overlay']>): Promise<void> {
    overlay.scene.environment = this.scene.environment;
    await Promise.all([this.renderer.compileAsync(props, this.camera, this.scene), this.renderer.compileAsync(overlay.scene, overlay.camera)]);
  }

  /** Compiles what is on stage right now, so that the first frame comes out whole. */
  async curtainUp(): Promise<void> {
    await this.renderer.compileAsync(this.scene, this.camera);
  }

  /** Quality step in use, 0 being the best. */
  get quality(): number {
    return this.adaptive.level;
  }
}

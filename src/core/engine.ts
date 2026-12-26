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
  WebGLRenderer,
  type Texture,
} from 'three';
import type { Theme } from '../world/themes';
import { clamp } from './math';

export const isTouch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

export interface PipRect {
  /** CSS pixels from the top-left corner. */
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Renderer, lights and frame loop, with resolution that adapts to the device. */
export class Engine {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(50, 1, 0.1, 420);
  readonly pipCamera = new PerspectiveCamera(30, 1, 0.1, 420);
  readonly sun = new DirectionalLight('#ffffff', 3);
  readonly hemi = new HemisphereLight('#ffffff', '#88cc66', 1.2);
  pip: PipRect | null = null;
  /** Drawn on top of everything, in screen pixels: the close-up of the ball. */
  overlay: { scene: Scene; camera: OrthographicCamera } | null = null;
  width = 1;
  height = 1;
  onFrame: (dt: number) => void = () => {};
  onResize: () => void = () => {};
  /** Lowest quality step reached: the stage thins out grass and fans with it. */
  onQuality: (level: number) => void = () => {};

  private ratio: number;
  private readonly maxRatio: number;
  private quality = 0;
  private slowFrames = 0;
  private measured = 0;
  private last = 0;
  private env: Texture | null = null;
  private running = false;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.maxRatio = Math.min(devicePixelRatio || 1, 2);
    this.ratio = this.maxRatio;
    const r = this.renderer;
    r.outputColorSpace = SRGBColorSpace;
    r.toneMapping = NeutralToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = PCFShadowMap;
    const size = isTouch ? 1536 : 2048;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(size, size);
    this.sun.shadow.radius = isTouch ? 1.6 : 2;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.025;
    this.scene.add(this.sun, this.sun.target, this.hemi);
    this.focusShadows(0, 9, 16);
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

  applyTheme(t: Theme): void {
    this.sun.color.set(t.sun);
    this.sun.intensity = t.sunPower;
    this.sunDir = t.sunDir;
    this.hemi.color.set(t.hemiSky);
    this.hemi.groundColor.set(t.hemiGround);
    this.hemi.intensity = t.hemiPower;
    this.renderer.toneMappingExposure = t.exposure;
    this.scene.fog = new Fog(new Color(t.horizon), ...t.haze);
    this.env?.dispose();
    this.env = this.buildEnvironment(t);
    this.scene.environment = this.env;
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
    const tex = pmrem.fromScene(s, 0.03).texture;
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
    this.width = w;
    this.height = h;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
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
      this.adapt(raw);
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
    this.renderPip();
    this.renderOverlay();
  }

  private renderOverlay(): void {
    const { overlay, renderer: r } = this;
    if (!overlay) return;
    overlay.scene.environment = this.env;
    r.shadowMap.autoUpdate = false;
    r.autoClear = false;
    r.clearDepth();
    r.render(overlay.scene, overlay.camera);
    r.autoClear = true;
    r.shadowMap.autoUpdate = true;
  }

  private renderPip(): void {
    const { renderer: r } = this;
    if (!this.pip) return;
    const { x, y, w, h } = this.pip;
    this.pipCamera.aspect = w / h;
    this.pipCamera.updateProjectionMatrix();
    r.shadowMap.autoUpdate = false;
    r.setScissorTest(true);
    r.setScissor(x, this.height - y - h, w, h);
    r.setViewport(x, this.height - y - h, w, h);
    r.render(this.scene, this.pipCamera);
    r.setScissorTest(false);
    r.setViewport(0, 0, this.width, this.height);
    r.shadowMap.autoUpdate = true;
  }

  /** Drops resolution (then detail) when frames keep missing the budget. */
  private adapt(dt: number): void {
    if (dt > 0.25 || document.hidden) return;
    this.measured++;
    if (this.measured < 90) return;
    if (dt > 1 / 48) this.slowFrames++;
    if (this.measured < 210) return;
    const share = this.slowFrames / 120;
    this.measured = 60;
    this.slowFrames = 0;
    if (share < 0.45 || this.quality >= 4) return;
    this.quality++;
    this.ratio = Math.max(1, this.maxRatio * [1, 0.8, 0.66, 0.55, 0.5][this.quality]!);
    this.onQuality(this.quality);
    this.resize();
  }
}

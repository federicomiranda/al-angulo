import { Color, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, UniformsLib, UniformsUtils } from 'three';
import { damp, makeRng, pick, range } from '../core/math';

const FALLING = 620;
const LYING = 1700;
const TOP = 15;
const PAPERS = ['#ffffff', '#ffffff', '#f3f6ff', '#bfe0f7', '#ffe9a6'];

/**
 * Scraps of paper thrown from the stands: some of them in the air and the rest
 * already on the grass. One draw call, and the video card moves them all.
 */
export class Papelitos {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private rain = 0;

  constructor(density: number) {
    const rng = makeRng(1978);
    const falling = Math.round(FALLING * density);
    const lying = Math.round(LYING * density);
    const n = falling + lying;
    const spot = new Float32Array(n * 4);
    const move = new Float32Array(n * 3);
    const tint = new Float32Array(n * 3);
    const c = new Color();
    for (let i = 0; i < n; i++) {
      const air = i < falling;
      // Thick by the stands and the goal, thin where the play is.
      const side = rng() < 0.5 ? -1 : 1;
      const edge = air ? rng() : Math.sqrt(rng());
      const x = side * edge * 26;
      const z = rng() < 0.4 ? range(-8, 3, rng) : range(3, 48, rng);
      spot.set([x, rng() * TOP, z, rng() * Math.PI * 2], i * 4);
      move.set([air ? range(0.7, 1.5, rng) : 0, range(1.4, 4.2, rng) * (rng() < 0.5 ? -1 : 1), air ? i / falling : 0], i * 3);
      c.set(pick(PAPERS, rng));
      tint.set([c.r, c.g, c.b], i * 3);
    }
    const plane = new PlaneGeometry(0.15, 0.1).rotateX(-Math.PI / 2);
    const geo = new InstancedBufferGeometry();
    geo.setIndex(plane.getIndex());
    geo.setAttribute('position', plane.getAttribute('position'));
    geo.setAttribute('aSpot', new InstancedBufferAttribute(spot, 4));
    geo.setAttribute('aMove', new InstancedBufferAttribute(move, 3));
    geo.setAttribute('aTint', new InstancedBufferAttribute(tint, 3));
    geo.instanceCount = n;
    const mat = new ShaderMaterial({
      side: DoubleSide,
      fog: true,
      uniforms: UniformsUtils.merge([UniformsLib.fog, { uTime: { value: 0 }, uRain: { value: 0 } }]),
      vertexShader: `
        #include <fog_pars_vertex>
        attribute vec4 aSpot; attribute vec3 aMove; attribute vec3 aTint;
        uniform float uTime; uniform float uRain; varying vec3 vTint;
        void main(){
          float air = step(0.01, aMove.x);
          float t = uTime + aSpot.w * 40.0;
          vec3 at = vec3(aSpot.x, 0.025, aSpot.z);
          at.y += air * mod(aSpot.y - t * aMove.x, ${TOP.toFixed(1)});
          at.x += air * sin(t * 0.7 + aSpot.w) * 0.8;
          at.z += air * cos(t * 0.5 + aSpot.w * 2.0) * 0.6;
          float a = air * t * aMove.y;
          float ca = cos(a), sa = sin(a), cy = cos(aSpot.w + a * 0.3), sy = sin(aSpot.w + a * 0.3);
          vec3 p = vec3(position.x, -position.z * sa, position.z * ca);
          p = vec3(p.x * cy + p.z * sy, p.y, p.z * cy - p.x * sy);
          vec4 mvPosition = viewMatrix * vec4(at, 1.0);
          // Never in front of the eyes, and only a few unless there is something to celebrate.
          float size = smoothstep(3.0, 7.5, -mvPosition.z) * mix(1.0, step(aMove.z, 0.6 + uRain), air);
          mvPosition = viewMatrix * vec4(at + p * size, 1.0);
          vTint = aTint * (0.62 + 0.38 * abs(ca));
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        #include <fog_pars_fragment>
        varying vec3 vTint;
        void main(){
          gl_FragColor = vec4(vTint, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    this.mesh = new Mesh(geo, mat);
    this.mesh.frustumCulled = false;
  }

  /** `party` from 0 to 1: how wild the stands are. */
  update(dt: number, party: number): void {
    const { uniforms } = this.mesh.material;
    uniforms.uTime!.value += dt;
    this.rain = damp(this.rain, party * 0.4, party > this.rain ? 6 : 0.7, dt);
    uniforms.uRain!.value = this.rain;
  }
}

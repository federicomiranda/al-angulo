import { CylinderGeometry, Group, LatheGeometry, Mesh, MeshStandardMaterial, TorusGeometry, Vector2 } from 'three';

/** Silhouette of the cup from the foot up: radius, height. */
const PROFILE: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.15, 0],
  [0.15, 0.035],
  [0.07, 0.075],
  [0.042, 0.15],
  [0.06, 0.19],
  [0.13, 0.25],
  [0.195, 0.36],
  [0.215, 0.49],
  [0.232, 0.52],
  [0.2, 0.52],
  [0.175, 0.4],
  [0, 0.27],
];

/** Shiny two-handled cup. The origin sits under the plinth. */
export class Trophy {
  readonly group = new Group();
  private readonly gold = new MeshStandardMaterial({ color: '#ffc21f', metalness: 0.92, roughness: 0.2, envMapIntensity: 1.6, emissive: '#7a4a00', emissiveIntensity: 0.35 });
  private readonly wood = new MeshStandardMaterial({ color: '#5b2f1c', roughness: 0.5 });

  constructor() {
    const base = new Mesh(new CylinderGeometry(0.17, 0.19, 0.1, 28), this.wood);
    base.position.y = 0.05;
    const cup = new Mesh(new LatheGeometry(PROFILE.map(([x, y]) => new Vector2(x, y)), 36), this.gold);
    cup.position.y = 0.1;
    this.group.add(base, cup);
    for (const s of [-1, 1]) {
      const handle = new Mesh(new TorusGeometry(0.105, 0.021, 10, 24, Math.PI * 1.15), this.gold);
      handle.position.set(s * 0.2, 0.47, 0);
      handle.rotation.z = s > 0 ? -Math.PI * 0.6 : Math.PI * 0.45;
      this.group.add(handle);
    }
    this.group.traverse((o) => {
      o.castShadow = true;
    });
  }

  dispose(): void {
    this.group.removeFromParent();
    this.group.traverse((o) => {
      if (o instanceof Mesh) o.geometry.dispose();
    });
    this.gold.dispose();
    this.wood.dispose();
  }
}

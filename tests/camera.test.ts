import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { watchShot } from '../src/camera/director';

describe('the camera after a blocked ball', () => {
  it('stays put even when it was handed its own position', () => {
    const camera = new Vector3(0.4, 2.6, 22);
    const shot = watchShot(camera, { x: 0, y: 0, z: 12 });
    const out = { pos: camera, look: new Vector3(), fov: 50 };
    for (let i = 0; i < 180; i++) shot(out, 1 / 60);
    expect(camera.z).toBeCloseTo(23.6);
    expect(camera.y).toBeCloseTo(2.8);
  });
});

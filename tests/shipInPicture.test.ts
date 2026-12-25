import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { keepInPicture } from '../src/engine/render/models/shipInPicture';
import { FINALE_TOURS, tourHandOver, tourPlan, tourShare, tourShip, tourShot } from '../src/config/finaleTour';
import { finaleCamera3D } from '../src/config/finale3d';
import { cityFraming, finaleLens, heroShot } from '../src/config/finaleFraming';

// The camera as FinaleStage3D sets it (setCamera, then flyTour), and where the ship is drawn in its picture.
function flight(aspect: number, keep: boolean): { worst: number; nearest: number } {
  let worst = 0;
  let nearest = Infinity;
  const camera = new THREE.PerspectiveCamera(50, aspect, 0.1, 1000);
  for (const city of Object.values(FINALE_TOURS)) {
    const plan = tourPlan(city);
    // until the ship is let go, before the camera hands over to the show
    for (let t = plan.start; t <= 4.2; t += 0.05) {
      const lens = finaleLens(heroShot(finaleCamera3D(t, false), t, aspect, false), aspect * 1000, 1000, cityFraming(t, aspect, false));
      const shot = tourHandOver(tourShot(plan, t, aspect, false), lens, tourShare(t, false));
      camera.fov = shot.fov;
      camera.position.set(...shot.pos);
      camera.up.set(0, 1, 0);
      camera.lookAt(...shot.target);
      camera.rotateZ((shot.roll * Math.PI) / 180);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      const at = new THREE.Vector3(...tourShip(plan, t).pos);
      if (keep) keepInPicture(at, camera, t);
      const depth = -at.clone().applyMatrix4(camera.matrixWorldInverse).z;
      nearest = Math.min(nearest, depth);
      worst = Math.max(worst, depth > 0 ? Math.abs(at.project(camera).x) : Infinity);
    }
  }
  return { worst, nearest };
}

describe('the ship on the opening flight', () => {
  it.each([0.46, 0.75])('stays whole in an upright picture (aspect %s)', (aspect) => {
    const { worst, nearest } = flight(aspect, true);
    // the middle keeps well inside, leaving room for the ship's own width
    expect(worst).toBeLessThan(0.5);
    expect(nearest).toBeGreaterThan(2.3);
  });

  it('leaves a wide screen alone', () => {
    expect(flight(16 / 9, true)).toEqual(flight(16 / 9, false));
  });

  it('would leave the picture without it', () => {
    expect(flight(0.46, false).worst).toBeGreaterThan(1);
  });
});

import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CabShell, DASH_SHELF } from '../src/quest/cockpit/CabShell';
import { DASH_BUTTON_ORDER, DASH_BUTTONS, dashButtonMatrix } from '../src/quest/cockpit/cabDashButtons';
import { dashFacePieces, NAME_PLATE, SHIP_NAME } from '../src/quest/cockpit/cabDashFace';
import { onShelf } from '../src/quest/cockpit/cabParts';
import { DASH, DASH_TEXT_BOX } from '../src/quest/panel/DashPanel';

// The dash's face (graphics pass 2): from the seat every dash button is a whole circle (its rubber pod
// used to stand in front of the cap's lower third, and the shelf cut the collar's near edge), the
// ship's name stands in the free centre, and the goal card's text keeps clear of the card's frame.

describe('the dash buttons, seen from the seat', () => {
  const shell = new CabShell();
  shell.group.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  const seen = (p: THREE.Vector3) => {
    ray.set(new THREE.Vector3(), p.clone().normalize());
    const hit = ray.intersectObject(shell.body.group, true)[0];
    return hit ? shell.body.partOf(hit.object, hit.faceIndex!) : null;
  };

  for (const id of DASH_BUTTON_ORDER) {
    it(`${id}: the cap and its collar are whole circles, nothing in front of them`, () => {
      const B = DASH_BUTTONS[id];
      const m = dashButtonMatrix(id);
      for (let k = 0; k < 48; k++) {
        const a = (k / 48) * Math.PI * 2;
        const at = (r: number, z: number) => new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, z).applyMatrix4(m);
        expect(seen(at(B.radius * 0.93, B.capDepth / 2)), `cap at ${Math.round((a * 180) / Math.PI)}°`).toBe(B.partName);
        expect(seen(at(B.rimOuterRadius * 0.97, 0.003)), `collar at ${Math.round((a * 180) / Math.PI)}°`).toBe(B.rimName);
      }
    });
  }
});

describe("the ship's name plate", () => {
  const D = DASH_SHELF;
  const pieces = dashFacePieces(D);
  const name = pieces.gloss[0].geometry;
  const local = new THREE.Matrix4().copy(onShelf(D, 0, NAME_PLATE.z)).invert();
  const box = new THREE.Box3().setFromBufferAttribute(name.clone().applyMatrix4(local).getAttribute('position') as THREE.BufferAttribute);

  it('stands in the free centre, between the button pairs, and holds the whole name', () => {
    expect(SHIP_NAME.join('')).toBe('HYDRA-1');
    // The inner buttons' pods reach in to about x ±0.10.
    expect(NAME_PLATE.width / 2).toBeLessThan(0.095);
    expect(box.max.x - box.min.x).toBeLessThan(NAME_PLATE.width - 0.02);
    expect(Math.abs(box.max.x + box.min.x)).toBeLessThan(0.002);
    expect(box.max.z - box.min.z).toBeLessThan(NAME_PLATE.depth - 0.01);
    // The letters lie flat just over the plate, one height, facing up out of it.
    expect(box.max.y - box.min.y).toBeLessThan(1e-4);
    const n = name.getAttribute('normal');
    const up = new THREE.Vector3(0, 1, 0).transformDirection(onShelf(D, 0, NAME_PLATE.z));
    for (let i = 0; i < n.count; i++) expect(new THREE.Vector3().fromBufferAttribute(n, i).dot(up)).toBeGreaterThan(0.999);
  });

  it('reads as letters over a light plate: dark strokes, at least 1.5° tall from the seat', () => {
    const lum = (hex: number) => {
      const c = new THREE.Color(hex);
      return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    };
    const plate = pieces.satin.find((p) => p.name === 'cab-dash')!;
    // At least 7:1, the strictest reading contrast.
    expect((lum(plate.color) + 0.05) / (lum(pieces.gloss[0].color) + 0.05)).toBeGreaterThan(7);
    const down = (z: number) => {
      const p = new THREE.Vector3(0, 0, z).applyMatrix4(onShelf(D, 0, NAME_PLATE.z));
      return THREE.MathUtils.radToDeg(Math.atan2(-p.y, -p.z));
    };
    expect(down(box.max.z) - down(box.min.z)).toBeGreaterThan(1.5);
  });
});

describe("the goal card's text", () => {
  it('keeps at least 40 px (2 cm) from each side of the card', () => {
    expect(DASH_TEXT_BOX.x).toBeGreaterThanOrEqual(40);
    expect(DASH.px - DASH_TEXT_BOX.x - DASH_TEXT_BOX.w).toBeGreaterThanOrEqual(40);
    expect(DASH_TEXT_BOX.x * 2 + DASH_TEXT_BOX.w).toBe(DASH.px);
  });
});

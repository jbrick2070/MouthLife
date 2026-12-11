export interface Point {
  x: number;
  z: number;
}
export function zoneRoute(
  cartridge: { districts: { bounds: { minX: number; maxX: number; minZ: number; maxZ: number } }[]; playableMaskBoxes: { minX: number; maxX: number; minZ: number; maxZ: number }[]; commensalSiteSpawns: { pos: Point; districtIdx: number }[] },
  zone: number,
  options?: { spacing?: number; margin?: number },
): Point[];
export function stickToward(probe: Point, target: Point, forward?: Point): { x: number; y: number };
export class RouteFollower {
  constructor(route: Point[], options?: { reach?: number; loop?: boolean; patience?: number });
  readonly route: Point[];
  i: number;
  laps: number;
  stick(probe: Point, forward?: Point): { x: number; y: number };
}
export interface DensityGrid {
  density: ArrayLike<number>;
  gridW: number;
  gridH: number;
  cellSize: number;
}
export function dirtiestSpot(
  cartridge: Parameters<typeof zoneRoute>[0],
  zone: number,
  density: ArrayLike<number>,
  gridW: number,
  gridH: number,
  cellSize: number,
  options?: { radius?: number; margin?: number },
): Point | null;
export class ZoneSweeper {
  constructor(cartridge: Parameters<typeof zoneRoute>[0], zone: number, grid: () => DensityGrid, options?: { spacing?: number; margin?: number });
  stick(probe: Point, forward?: Point): { x: number; y: number };
}

/** The new districts remix the same 3D kits with their own layouts and lighting.
 * Keep the actual host id in the scene and in save data. Resolve only the physical asset here. */
export function sceneryFor(host: string): string {
  switch (host) {
    case 'geyser_reef': return 'accra';
    case 'lantern_canals': return 'new_orleans';
    case 'prism_vault': return 'orbit_aurora';
    default: return host;
  }
}

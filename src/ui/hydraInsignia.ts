import { BONUS_CITIES } from '../config/hostsAndHistory';

/** Top view of the new ship. Each inlay lights from the same saved clear as its route mark.
 * SwiftUI twin in MissionReportView. The text and ticks work without colour or motion. */
export function hydraInsignia(clears: readonly string[]): string {
  const facet = (i: number, color: string) => clears.includes(BONUS_CITIES[i].worldId) ? color : '#334268';
  const foil = (color: string) => `
      <path fill="#ffe3a0" d="M2 30L25 7L32 14L29 32L12 38L4 37Z"/>
      <path fill="${color}" d="M5 30L25 10L30 15L27 30L12 36L6 35Z"/>
      <path fill="#fff" opacity=".55" d="M5 30L25 10L19 23Z"/>
      <path fill="#0a1133" opacity=".45" d="M5 30L19 23L27 30L12 36Z"/>
      <path fill="#ccfaff" d="M13 35L22 32L19 40L14 40Z"/>`;
  return `<svg class="journey-ship" viewBox="0 0 80 44" aria-hidden="true" focusable="false">
    ${foil(facet(0, '#39edcc'))}
    <g transform="translate(80 0) scale(-1 1)">${foil(facet(2, '#ffb437'))}</g>
    <path fill="#ffe3a0" d="M40 1L53 19L49 34L40 42L31 34L27 19Z"/>
    <path fill="${facet(1, '#cb9cff')}" d="M40 5L51 19L47 33L40 39L33 33L29 19Z"/>
    <path fill="#fff" opacity=".68" d="M40 5L40 22L29 19Z"/>
    <path fill="#0a1133" opacity=".52" d="M29 19L40 22L51 19L40 39Z"/>
    <path fill="#efffff" d="M40 11L44 18L40 24L36 18Z"/>
  </svg>`;
}

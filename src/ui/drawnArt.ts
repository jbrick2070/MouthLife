/**
 * Small drawings for the panels: the teeth of the 32-tooth chart and a picture for each upgrade. Decoration only
 * (the words beside them say everything), so all of it is hidden from screen readers.
 */
import type { ToothCategory } from '../config/dentalChart';

const svg = (viewBox: string, cls: string, body: string): string =>
  `<svg class="${cls}" viewBox="${viewBox}" aria-hidden="true" focusable="false">${body}</svg>`;

/** Each kind of tooth as an upper one, roots up: the roots, the crown, and the lines on its face. */
const TOOTH_SHAPES: Readonly<Record<ToothCategory, { roots: string; crown: string; lines: string }>> = {
  incisor: {
    roots: 'M12 21C12 12 13.5 5 16 3C18.5 5 20 12 20 21Z',
    crown: 'M11 20C13 17.6 19 17.6 21 20C23.4 26 24.4 33 24.4 39.4C24.4 41 23.4 41.6 22 41.6H10C8.6 41.6 7.6 41 7.6 39.4C7.6 33 8.6 26 11 20Z',
    lines: 'M13 38V31M19 38V31',
  },
  canine: {
    roots: 'M11.5 21C11.5 11 13.5 3.5 16.5 1.5C19 4 20.5 12 20.5 21Z',
    crown: 'M11 20C13 17.4 19 17.4 21 20C23.6 25 25 30 24 35C22 38 18.6 40 16.2 42.6C13.6 40 10 38 8 35C7 30 8.4 25 11 20Z',
    lines: 'M16 37V26',
  },
  premolar: {
    roots: 'M10.5 21C10 12 11 6 13 3.5C15 7 15.4 9 16 12C16.6 9 17 7 19 3.5C21 6 22 12 21.5 21Z',
    crown: 'M9.6 20C13 17.4 19 17.4 22.4 20C25.6 25 26.4 32 25 38C23 41.6 19 41.4 16 38.8C13 41.4 9 41.6 7 38C5.6 32 6.4 25 9.6 20Z',
    lines: 'M16 38V32M11 26C12 24.6 13 24 14.6 24',
  },
  molar: {
    roots: 'M5.5 22C3.5 13 4.5 7 7.5 4C10.5 7 11 13 12.5 17C13.5 12 14.5 8 16 5.5C17.5 8 18.5 12 19.5 17C21 13 21.5 7 24.5 4C27.5 7 28.5 13 26.5 22Z',
    crown: 'M5 21C10 17.6 22 17.6 27 21C30.6 26 31 33 29.4 38C27 42 23 41.6 20.6 39.2C18 41.8 14 41.8 11.4 39.2C9 41.6 5 42 2.6 38C1 33 1.4 26 5 21Z',
    lines: 'M11.4 39V33M20.6 39V33M7 27C8 25 9.6 24.2 11.6 24',
  },
};

/** One tooth of the chart: an upper tooth hangs with its roots up, a lower one stands on its roots. */
export function chartToothSvg(category: ToothCategory, lower: boolean): string {
  const t = TOOTH_SHAPES[category];
  return svg(
    '0 0 32 44',
    'tooth-art',
    `<g${lower ? ' transform="matrix(1 0 0 -1 0 44)"' : ''}><path class="tooth-art-root" d="${t.roots}"/><path class="tooth-art-crown" d="${t.crown}"/><path class="tooth-art-line" d="${t.lines}"/></g>`
  );
}

const enamel = 'fill="#f3f9ff"';
const gum = 'fill="#e06f86"';
const ART: Readonly<Record<string, string>> = {
  // the brush head leaning into the gumline, and the angle it leans at
  angled_bass_array:
    `<path ${enamel} d="M8 14C16 8 30 9 36 15C40 26 40 44 36 62H8Z"/><path fill="#d3e5f2" d="M30 11C37 14 40 26 40 38C40 48 38 56 36 62H29C33 46 34 26 30 11Z"/>` +
    `<path ${gum} d="M0 58C8 50 14 50 22 54C30 58 36 54 42 56C46 62 46 72 42 80H0Z"/>` +
    '<g transform="rotate(45 44 50)"><rect x="36" y="22" width="44" height="13" rx="5" fill="#2dd4bf"/><rect x="72" y="25" width="26" height="7" rx="3.5" fill="#0fa394"/>' +
    '<path stroke="#4cc3fa" stroke-width="3" stroke-linecap="round" d="M41 37V52M47 37V54M53 37V55M59 37V55M65 37V54M71 37V52"/></g>' +
    '<path fill="none" stroke="#fbbf24" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="4 4" d="M52 74A24 24 0 0 0 70 62"/>',
  // bubbles streaming off a shaking brush head
  hydro_sonic_pulse:
    '<rect x="6" y="14" width="40" height="13" rx="5" fill="#2dd4bf"/><rect x="0" y="17" width="12" height="7" rx="3" fill="#0fa394"/>' +
    '<path stroke="#4cc3fa" stroke-width="3" stroke-linecap="round" d="M14 29V44M20 29V46M26 29V46M32 29V46M38 29V44"/>' +
    '<path fill="none" stroke="#fbbf24" stroke-width="2.5" stroke-linecap="round" d="M52 12Q56 20 52 29M59 8Q65 20 59 33"/>' +
    '<g fill="none" stroke="#9be3ff" stroke-width="2.5"><circle cx="50" cy="52" r="8"/><circle cx="68" cy="44" r="5"/><circle cx="34" cy="60" r="5"/><circle cx="66" cy="64" r="7"/><circle cx="20" cy="56" r="3.5"/></g>' +
    '<g fill="#fff"><circle cx="47" cy="49" r="2"/><circle cx="66.5" cy="42.5" r="1.3"/><circle cx="63.5" cy="61.5" r="1.7"/></g>',
  // wide floss hugging the side of a tooth
  ptfe_ribbon_filament:
    `<path ${enamel} d="M4 12C12 6 26 7 33 13C38 24 38 44 33 60H4Z"/><path ${enamel} d="M76 12C68 6 54 7 47 13C42 24 42 44 47 60H76Z"/><path fill="#d3e5f2" d="M27 10C34 14 37 26 37 38C37 48 35 56 33 60H26C31 44 32 24 27 10Z"/>` +
    `<path ${gum} d="M0 58C10 50 20 52 28 56C34 60 38 52 40 50C42 52 46 60 52 56C60 52 70 50 80 58V80H0Z"/>` +
    '<path fill="none" stroke="#0fa394" stroke-width="9" stroke-linecap="round" d="M62 4C48 10 41 18 40.5 30C40 42 38 48 30 50"/><path fill="none" stroke="#5eead4" stroke-width="5" stroke-linecap="round" d="M62 4C48 10 41 18 40.5 30C40 42 38 48 30 50"/>',
  // a rinse wave washing over a shielded tooth
  bicarb_buffer_jet:
    `<path ${enamel} d="M26 10C32 6 36 11 40 11C44 11 48 6 54 10C64 16 63 28 59 38C56 46 56 66 49 66C43 66 45 48 40 48C35 48 37 66 31 66C24 66 24 46 21 38C17 28 16 16 26 10Z"/><path fill="#d3e5f2" d="M54 10C64 16 63 28 59 38C56 46 56 66 49 66C47 66 46 63 45.5 60C51 48 56 28 51 9Z"/>` +
    '<path fill="none" stroke="#5eead4" stroke-width="3" stroke-dasharray="5 5" stroke-linecap="round" d="M12 40C8 16 24 2 40 2C56 2 72 16 68 40"/>' +
    '<path fill="#2f6fe4" d="M0 58C8 50 14 50 22 57C30 64 36 64 44 57C52 50 58 50 66 57C71 61 76 62 80 60V80H0Z"/><path fill="#4cc3fa" d="M0 66C8 60 14 60 22 66C30 72 36 72 44 66C52 60 58 60 66 66C71 70 76 70 80 68V80H0Z"/><g fill="#fff"><circle cx="14" cy="58" r="2.5"/><circle cx="60" cy="56" r="2.5"/><circle cx="38" cy="66" r="2"/></g>',
};

/** An upgrade's picture; empty for an id without one. */
export function upgradeArtSvg(id: string): string {
  return ART[id] ? `<span class="lab-art">${svg('0 0 80 80', 'lab-art-svg', ART[id])}</span>` : '';
}

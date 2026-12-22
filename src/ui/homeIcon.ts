/**
 * The house that marks the way back to the main menu. Every button that leads there shows it and
 * wears the bright `.btn-home` pill, so players learn one sign for "main menu".
 * Native twin: SF Symbol "house.fill" with MLHomeButtonStyle.
 */
export const HOME_ICON_SVG =
  '<svg class="home-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 3 2.5 11h2.7v9h5.3v-5.6h3V20h5.3v-9h2.7z"/></svg>';

/**
 * Pause and Resume, drawn rather than typed: Android shows the "⏸" character as a small orange
 * picture that is easy to miss. Native twins: SF Symbols "pause.fill" and "play.fill".
 */
export const PAUSE_ICON_SVG =
  '<svg class="home-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M6 4h4.4v16H6zM13.6 4H18v16h-4.4z"/></svg>';
export const PLAY_ICON_SVG =
  '<svg class="home-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M7 4v16l13-8z"/></svg>';

/** One drawn icon: `fill` is solid, `stroke` is lines; both take the button's own colour. */
const icon = (fill: string, stroke = ''): string =>
  '<svg class="home-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
  (fill ? `<path fill="currentColor" fill-rule="evenodd" d="${fill}"/>` : '') +
  (stroke
    ? `<path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="${stroke}"/>`
    : '') +
  '</svg>';

/**
 * The rest of the buttons' icons, drawn for the same reason as Pause: an emoji on a button is a
 * small picture that differs from phone to phone and ignores the button's colour. Each one has the
 * shape of the native app's SF Symbol, named beside it. No four-point sparkles (they read as
 * another company's logo): the intro has a five-point star.
 */
const SPEAKER = 'M2.5 9v6h3.8l5.2 4.6V4.4L6.3 9z';
/** "magnifyingglass": the city camera's 1x/2x zoom. */
export const ZOOM_ICON_SVG = icon('', 'M10.5 3.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 1 0 0-13zM15.3 15.3l5.2 5.2');
/** "speaker.wave.2.fill" */
export const SOUND_ON_ICON_SVG = icon(SPEAKER, 'M15 9.2q1.9 2.8 0 5.6M18.2 6.4q3.9 5.6 0 11.2');
/** "speaker.slash.fill" */
export const SOUND_OFF_ICON_SVG = icon(SPEAKER, 'M15.5 9.2l5.6 5.6M21.1 9.2l-5.6 5.6');
/** Scan: "waveform.path.ecg" */
export const SCAN_ICON_SVG = icon('', 'M2 12.5h4.2L9 5l4.6 14 3-9 1.4 2.5h4');
/** Surge: "drop.triangle.fill" */
export const SURGE_ICON_SVG = icon(
  'M12 2.2q1.1 0 1.8 1.2l8.3 14.7q1.4 2.9-1.8 3.1H3.7q-3.2-.2-1.8-3.1l8.3-14.7q.7-1.2 1.8-1.2zM12 8.2q-3.1 4.1-3.1 6.4a3.1 3.1 0 0 0 6.2 0q0-2.3-3.1-6.4z'
);
/** Floss: "line.diagonal.arrow" */
export const FLOSS_ICON_SVG = icon('', 'M4.5 19.5l15-15M10.5 4.5h9v9');
/** Steer by dragging (web only, no native twin): "scope" */
export const STEER_ICON_SVG = icon('', 'M12 5.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 1 0 0-13zM12 2v6M12 16v6M2 12h6M16 12h6');
/** Controls: "gamecontroller.fill" */
export const GAMEPAD_ICON_SVG = icon(
  'M7.2 6h9.6q3.2 0 4.2 4l1.5 6.2q.5 2.9-1.9 3-1.4 0-2.6-1.6L16.4 15.5H7.6L6 17.6q-1.2 1.6-2.6 1.6-2.4-.1-1.9-3L3 10q1-4 4.2-4zM7.1 8.3v1.8H5.3v1.6h1.8v1.8h1.6v-1.8h1.8v-1.6H8.7V8.3zM16.8 8.3a1.15 1.15 0 1 0 0 2.3 1.15 1.15 0 1 0 0-2.3zM15 11.2a1.15 1.15 0 1 0 0 2.3 1.15 1.15 0 1 0 0-2.3z'
);
/** Upgrades: "wrench.and.screwdriver.fill", the wrench of it */
export const UPGRADES_ICON_SVG = icon(
  'M21.3 6.6l-3.6 3.6-3.1-.8-.8-3.1 3.6-3.6a6 6 0 0 0-7.7 7.8L2.9 17.3a2.7 2.7 0 0 0 3.8 3.8l6.8-6.8a6 6 0 0 0 7.8-7.7zM4.9 18a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 1 1 0-2.4z'
);
/** Almanac: "book.closed.fill" */
export const ALMANAC_ICON_SVG = icon(
  'M7 2.5h11.5q1 0 1 1v13.5q0 1-1 1H7.2q-1.2 0-1.2 1t1.2 1h12.3v1.7H7q-3 0-3-3V5.5q0-3 3-3zM9 6v1.8h7V6z'
);
/** 32-Tooth Atlas: "mouth.fill" */
export const ATLAS_ICON_SVG = icon(
  'M1.5 11.5Q6 5 9.3 5q1.5 0 2.7 1 1.2-1 2.7-1 3.3 0 7.8 6.5Q18 19 12 19T1.5 11.5zM5 11.5q3.2 2.8 7 2.8t7-2.8q-3.6-1.6-7-1.6t-7 1.6z'
);
/** Sync, the web's cloud (the native app has its own two arrows: Apple keeps the cloud for iCloud) */
export const SYNC_ICON_SVG = icon('M7 19.5a5 5 0 0 1-.7-9.95 6.2 6.2 0 0 1 11.9-.75A5.4 5.4 0 0 1 17.6 19.5z');
/** SVG path of a five-point star, one point up, round (x, y). */
export function fivePointStarPath(x: number, y: number, r: number): string {
  const points = Array.from({ length: 10 }, (_, i) => {
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const d = i % 2 === 0 ? r : r * 0.45;
    return `${(x + Math.cos(a) * d).toFixed(2)} ${(y + Math.sin(a) * d).toFixed(2)}`;
  });
  return `M${points.join('L')}Z`;
}

/** Cosmic Intro: "sparkles", as one five-point star */
export const INTRO_ICON_SVG = icon('M12 2.7L14.5 9.3L21.5 9.6L16 14L17.9 20.8L12 16.9L6.1 20.8L8 14L2.5 9.6L9.5 9.3Z');
/** How to Play: "questionmark.circle.fill" */
export const HELP_ICON_SVG = icon(
  'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20zM12 5.8a3.8 3.8 0 0 0-3.9 3.7h2.2a1.7 1.7 0 1 1 2.6 1.45C11.7 11.7 10.9 12.5 10.9 14.1h2.2c0-.8.4-1.2 1.2-1.75A3.75 3.75 0 0 0 12 5.8zM10.8 15.6v2.4h2.4v-2.4z'
);
/** SmileOnU: "heart.fill" */
export const HEART_ICON_SVG = icon('M12 21Q2 14 2 8.3A5.3 5.3 0 0 1 12 6a5.3 5.3 0 0 1 10 2.3Q22 14 12 21z');
/** Settings: "slider.horizontal.3" */
export const SETTINGS_ICON_SVG = icon(
  'M8 3.7a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 1 0 0-4.6zM16 9.7a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 1 0 0-4.6zM9 15.7a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 1 0 0-4.6z',
  'M3 6h2M11 6h10M3 12h10M19 12h2M3 18h3M12 18h9'
);
/** Rinse: "drop.fill" */
export const DROP_ICON_SVG = icon('M12 2q-6.5 8-6.5 13a6.5 6.5 0 0 0 13 0q0-5-6.5-13z');
/** Done: "checkmark.seal.fill" */
export const DONE_ICON_SVG = icon('M8.8 4.2Q12 -0.2 15.2 4.2Q20.6 3.4 19.8 8.8Q24.2 12 19.8 15.2Q20.6 20.6 15.2 19.8Q12 24.2 8.8 19.8Q3.4 20.6 4.2 15.2Q-0.2 12 4.2 8.8Q3.4 3.4 8.8 4.2ZM16.2 7.8L11 13.2 8.2 10.5 6.6 12.1 11 16.4 17.8 9.4z');
/** Resume: "play.circle.fill" */
export const RESUME_ICON_SVG = icon('M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20zM9.5 7.4v9.2l7.2-4.6z');

/** The sound button's face, with its state in words. */
export const muteLabelHtml = (muted: boolean): string =>
  muted ? `${SOUND_OFF_ICON_SVG}<span>Muted</span>` : `${SOUND_ON_ICON_SVG}<span>Sound On</span>`;

const LEAD_ICONS: ReadonlyArray<readonly [string, string]> = [
  ['\u{1F9F5}', FLOSS_ICON_SVG], // thread
  ['\u{1F30A}', SURGE_ICON_SVG], // wave
  ['\u{1F50D}', SCAN_ICON_SVG], // magnifying glass
];

/**
 * A button's whole line as HTML, with the emoji it starts with drawn instead. Floss, Surge and Scan
 * name their live key ("🧵 Floss & Zip [E]") and reach the button already translated, with the emoji
 * the language files and the toasts share.
 */
export function leadIconHtml(line: string): string {
  const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  for (const [emoji, svg] of LEAD_ICONS) {
    if (line.startsWith(emoji)) return `${svg}<span>${esc(line.slice(emoji.length).trim())}</span>`;
  }
  return esc(line);
}

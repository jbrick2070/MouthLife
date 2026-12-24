// The words a fitted text breaks in the middle, read from the lines themselves rather than from the
// fitter. A break at a space, after a hyphen, or inside Chinese or Japanese (which have no spaces)
// is not a split.

import { panelText } from '../../src/quest/panel/WorldPanel';

const UNSPACED_SCRIPT_RE =
  /[\u2e80-\u312f\u3190-\u9fff\uf900-\ufaff\ufe10-\ufe6f\uff01-\uff60\uffe0-\uffe6]/u;

export function splitWordsOf(rawText: string, lines: readonly string[]): string[] {
  const text = panelText(rawText).trim().replace(/\s+/g, ' ');
  const out: string[] = [];
  let end = 0;
  for (const raw of lines) {
    const line = raw.trim().replace(/\s+/g, ' ');
    const at = text.indexOf(line, end);
    if (at < 0) throw new Error(`line "${line}" is not in "${text}"`);
    if (end > 0 && at === end && text[at - 1] !== '-') {
      const from = text.lastIndexOf(' ', at - 1) + 1;
      const to = text.indexOf(' ', at);
      const word = text.slice(from, to < 0 ? text.length : to);
      if (!UNSPACED_SCRIPT_RE.test(word) && !out.includes(word)) out.push(word);
    }
    end = at + line.length;
  }
  return out;
}

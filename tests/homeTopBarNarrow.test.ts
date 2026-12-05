import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// F5.6 (QA Q6): on narrow phones the Home top bar ran off the right edge (at 320 CSS px always, at 360
// with the claim pill, at 390 in German with it), cutting the last chips. The bar now wraps to a second
// row when its one row does not fit; a row that fits is laid out exactly as before, because wrapping
// changes nothing until something overflows. Measured in headless Chrome at 320, 360, 390 and 768 px
// (lane F5 review); this test pins the rules.

const css = readFileSync(join(__dirname, '..', 'src', 'styles', 'main.css'), 'utf8');
const PHONE = '@media (max-width: 700px), (orientation: landscape) and (max-height: 520px) {';

/** The body of every top-level block opened by `head`, in file order. */
function blocks(head: string): string[] {
  const out: string[] = [];
  let from = 0;
  for (;;) {
    const at = css.indexOf(head, from);
    if (at < 0) return out;
    let depth = 0;
    let i = at + head.length - 1;
    for (; i < css.length; i++) {
      if (css[i] === '{') depth++;
      else if (css[i] === '}' && --depth === 0) break;
    }
    out.push(css.slice(at + head.length, i));
    from = i;
  }
}

/** The declarations of `selector` inside a block body (the first rule that names it exactly). */
function rule(body: string, selector: string): string {
  const at = body.indexOf(`${selector} {`);
  if (at < 0) return '';
  return body.slice(at + selector.length + 2, body.indexOf('}', at));
}

describe('F5.6: the Home top bar fits narrow phones', () => {
  const phone = blocks(PHONE);
  // The block right after the F5.6 comment.
  const mark = css.indexOf('/* F5.6 (QA Q6)');
  const narrow = mark < 0 ? '' : (blocks(PHONE).find((b) => css.indexOf(b) > mark) ?? '');

  it('has a phone block after the main one that wraps the bar and its chip row', () => {
    expect(phone.length).toBeGreaterThanOrEqual(2);
    expect(phone.indexOf(narrow)).toBeGreaterThan(0);
    const bar = rule(narrow, '.companion-hub:not(.mission-report-shell) .hub-top-bar');
    expect(bar).toMatch(/flex-wrap:\s*wrap;/);
    expect(bar).toMatch(/row-gap:\s*4px;/);
    const row = rule(narrow, '.companion-hub .hub-currency-row');
    expect(row).toMatch(/flex-wrap:\s*wrap;/);
    expect(row).toMatch(/justify-content:\s*flex-end;/);
    expect(row).toMatch(/min-width:\s*0;/);
  });

  it('keeps every chip whole: none shrinks, none is hidden, no tap target gets smaller', () => {
    expect(narrow).toMatch(/\.companion-hub \.hub-currency-row > \*,\s*\.companion-hub \.hub-claim-pill \{\s*flex-shrink:\s*0;/);
    expect(narrow).not.toMatch(/display:\s*none/);
    expect(narrow).not.toMatch(/(min-)?height:/);
    expect(narrow).not.toMatch(/font-size:/);
  });

  it('leaves the main phone block\'s single row in place for a bar that fits', () => {
    const main = phone[0];
    expect(rule(main, '.companion-hub:not(.mission-report-shell) .hub-top-bar')).toMatch(/flex-wrap:\s*nowrap;/);
    expect(css.indexOf(narrow)).toBeGreaterThan(css.indexOf(main));
  });
});

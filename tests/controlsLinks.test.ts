import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { tutorialSchemeForInput } from '../src/ui/controlsScreen';
import { tutorialControlsLinkHtml } from '../src/ui/TutorialOverlay';

// Slice 2.2g-d: the links between the Controls screen and How to Play, and the Hub "Controls"
// shortcut (A36 Hub entry; X13 links on native are source-checked in ControlsScreenNativeTests).

const ROOT = join(__dirname, '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

describe('"Play the tutorial again" opens the matching scheme (§2.13)', () => {
  it('maps each input section onto a tutorial scheme', () => {
    expect(tutorialSchemeForInput('touch')).toBe('touch');
    expect(tutorialSchemeForInput('kbm')).toBe('keys');
    expect(tutorialSchemeForInput('pad')).toBe('pad');
  });

  it('the screen hands its section to whoever opens the tutorial, and the host uses that scheme', () => {
    const overlay = read('src/ui/ControlsOverlay.ts');
    expect(overlay).toMatch(/else openHostTutorial\(this\.returnFocusTo, input\)/);
    expect(overlay).toMatch(/scheme: tutorialSchemeForInput\(input\)/);
    const hub = read('src/ui/CompanionHubOverlay.ts');
    expect(hub).toMatch(/onPlayTutorial: \(input\) => \{[^}]*this\.openTutorial\(undefined, undefined, tutorialSchemeForInput\(input\)\)/s);
  });
});

describe('the tutorial links back to the Controls screen', () => {
  it('the buttons card offers "See all controls"', () => {
    const html = tutorialControlsLinkHtml('buttons', true);
    expect(html).toContain('id="btn-tutorial-controls"');
    expect(html).toContain('See all controls');
    expect(html).not.toContain('Change controls any time from Pause.');
  });

  it('the closing card ends with the button and "Change controls any time from Pause."', () => {
    const html = tutorialControlsLinkHtml('ready', true);
    expect(html).toContain('See all controls');
    expect(html.indexOf('Change controls any time from Pause.')).toBeGreaterThan(html.indexOf('See all controls'));
  });

  it('without a way to open the screen the closing line stays and the button goes', () => {
    expect(tutorialControlsLinkHtml('ready', false)).toContain('Change controls any time from Pause.');
    expect(tutorialControlsLinkHtml('ready', false)).not.toContain('btn-tutorial-controls');
    expect(tutorialControlsLinkHtml('buttons', false)).toBe('');
  });

  it('other cards have neither', () => {
    for (const id of ['home', 'dive', 'floss', 'surge', 'scan', 'cities'] as const) expect(tutorialControlsLinkHtml(id, true)).toBe('');
  });

  it('the overlay renders the link, wires it, and a controller can reach it', () => {
    const src = read('src/ui/TutorialOverlay.ts');
    expect(src).toContain('tutorialControlsLinkHtml(page.id, Boolean(this.opts.onSeeAllControls))');
    expect(src).toMatch(/#btn-tutorial-controls'\)\?\.addEventListener\('click'/);
    expect(src).toMatch(/const CONTROLLER_TARGETS = '[^']*#btn-tutorial-controls/);
  });

  it('Home and the pause sheet both pass a way back to the screen', () => {
    // not for the first Dive's guide, whose closing starts the dive
    expect(read('src/ui/CompanionHubOverlay.ts')).toContain('onSeeAllControls: afterClose ? undefined : () => this.openControlsFromHome(null)');
    expect(read('src/ui/ControlsOverlay.ts')).toMatch(/onSeeAllControls: \(\) => /);
  });
});

describe('the Hub "Controls" shortcut (A36 Hub entry)', () => {
  const hub = read('src/ui/CompanionHubOverlay.ts');

  it('sits beside each of the three How to Play buttons', () => {
    for (const [controls, tutorial] of [
      ['btn-open-controls', 'btn-open-tutorial'],
      ['btn-open-controls-compact', 'btn-open-tutorial-compact'],
      ['btn-open-controls-menu', 'btn-open-tutorial-menu'],
    ]) {
      expect(hub.match(new RegExp(`id="${controls}"`, 'g')), controls).toHaveLength(1);
      // beside: within a few lines of its How to Play twin
      const gap = Math.abs(hub.indexOf(`id="${controls}"`) - hub.indexOf(`id="${tutorial}"`));
      expect(gap, controls).toBeLessThan(700);
    }
  });

  it('every one opens the screen from Home', () => {
    expect(hub).toMatch(
      /querySelectorAll\('#btn-open-controls, #btn-open-controls-compact, #btn-open-controls-menu'\)\s*\.forEach\(\(btn\) => btn\.addEventListener\('click', \(\) => this\.openControlsFromHome\(btn as HTMLElement\)\)\)/
    );
  });

  it('is an ordinary labelled button', () => {
    const compact = hub.slice(hub.indexOf('id="btn-open-controls-compact"') - 80, hub.indexOf('id="btn-open-controls-compact"') + 300);
    expect(compact).toContain('aria-label="Controls"');
  });
});

import { describe, expect, it, vi } from 'vitest';
import { GAMEPAD_IDLE, type GamepadSnapshot } from '../src/engine/GamepadInput';
import { CompanionHubOverlay } from '../src/ui/CompanionHubOverlay';

const neutral = { ...GAMEPAD_IDLE, connected: true };
const confirm = { confirmPressed: true };

function homeFixture() {
  const classes = new Set<string>();
  const doc = {
    activeElement: null as unknown,
    defaultView: { getComputedStyle: () => ({ visibility: 'visible' }) },
    querySelectorAll: () => [],
    elementFromPoint: vi.fn(),
  };
  const button = {
    ownerDocument: doc,
    dataset: { worldId: 'world_1' },
    matches: () => false,
    closest: () => null,
    getBoundingClientRect: () => ({ left: 10, top: 40, width: 40, height: 40 }),
    contains: (hit: unknown) => hit === button,
    focus: () => { doc.activeElement = button; },
    classList: { contains: classes.has.bind(classes), add: classes.add.bind(classes), remove: classes.delete.bind(classes) },
    click: vi.fn(),
  };
  doc.elementFromPoint.mockReturnValue(button);
  button.focus(); // The app's initial keyboard focus confers no controller ownership.
  const hub = Object.create(CompanionHubOverlay.prototype) as CompanionHubOverlay;
  Object.assign(hub, {
    activeModal: 'none', tutorial: null, mobileDrawerOpen: false, tab: 'companion',
    controllerDirectionHeld: false, controllerDiveTarget: null,
    container: { isConnected: true, ownerDocument: doc, querySelector: () => button },
  });
  const sample = (delta: Partial<GamepadSnapshot> = {}) => hub.handleGamepadSample({ ...neutral, ...delta }, false);
  const focused = () => classes.has('controller-home-focus');
  return { button, doc, sample, focused, hub };
}

describe('Home Dive controller', () => {
  it('seeds even an autofocus target and confirms only after controller focus is visible', () => {
    const { button, doc, sample, focused } = homeFixture();
    sample(confirm);
    expect(focused()).toBe(false);
    sample();
    sample({ ...confirm, backPressed: true });
    expect(focused()).toBe(false);
    sample({ ...confirm, dpadHeld: true, dpadCardinal: true, dpadZ: 1 });
    expect(doc.elementFromPoint).toHaveBeenLastCalledWith(30, 60);
    expect(focused()).toBe(true);
    expect(button.click).not.toHaveBeenCalled();
    sample();
    sample(confirm);
    expect(button.click).toHaveBeenCalledOnce();
  });

  it('requires a new focus after a covered center or a changed recommendation', () => {
    const { button, doc, sample, focused } = homeFixture();
    sample();
    sample(confirm);
    expect(focused()).toBe(true);
    doc.elementFromPoint.mockReturnValue({});
    sample(confirm);
    expect(focused()).toBe(false);
    doc.elementFromPoint.mockReturnValue(button);
    sample(confirm);
    expect(focused()).toBe(false);
    sample(confirm);
    expect(focused()).toBe(true);
    button.dataset.worldId = 'world_2';
    sample(confirm);
    expect(button.click).not.toHaveBeenCalled();
    expect(focused()).toBe(false);
  });

  it('routes the top guide over an expanded Home drawer and still passes covers to it', () => {
    const { button, hub, sample } = homeFixture();
    const handleGamepadSample = vi.fn();
    Object.assign(hub, { mobileDrawerOpen: true, tutorial: { handleGamepadSample } });
    sample(confirm);
    expect(handleGamepadSample).toHaveBeenLastCalledWith({ ...neutral, ...confirm }, false);
    hub.handleGamepadSample({ ...neutral, ...confirm }, true);
    expect(handleGamepadSample).toHaveBeenLastCalledWith({ ...neutral, ...confirm }, true);
    Object.assign(hub, { activeModal: 'sync' });
    sample(confirm);
    expect(handleGamepadSample).toHaveBeenLastCalledWith({ ...neutral, ...confirm }, true);
    expect(button.click).not.toHaveBeenCalled();
  });
});

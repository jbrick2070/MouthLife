import { describe, expect, it } from 'vitest';
import { cityAfterWin } from '../src/ui/hudHelpers';

const cleaned = (...ids: string[]) => Object.fromEntries(ids.map((id) => [id, { completed: true }]));

// After a win the score screen points at the next city, never at the one just finished.
// Native twin: CityAfterWinTests.swift.
describe('the city after a win', () => {
  it('is the next one in the campaign', () => {
    expect(cityAfterWin('world_1', cleaned('world_1'))).toBe('world_2');
    expect(cityAfterWin('world_4', cleaned('world_1', 'world_2', 'world_3', 'world_4'))).toBe('world_5');
  });
  it('skips cities already finished when an earlier one is replayed', () => {
    expect(cityAfterWin('world_1', cleaned('world_1', 'world_2'))).toBe('world_3');
  });
  it('goes on in order once all five are clean, and stops at the last', () => {
    const all = cleaned('world_1', 'world_2', 'world_3', 'world_4', 'world_5');
    expect(cityAfterWin('world_1', all)).toBe('world_2');
    expect(cityAfterWin('world_5', all)).toBeNull();
  });
  it('is none for a rescue', () => {
    expect(cityAfterWin('pulp_rescue', {})).toBeNull();
  });
});

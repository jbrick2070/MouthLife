// The right-click Floss that today's table does not list (the "m:2 gap", slice 2.2g-b), read from the
// tables so the defaults flip (2.12) turns it off with no edit here or in InputManager. Web only: the
// Mac app keeps its own twin rule in its adapter.

import type { BindingTable } from './controls/controlBindings';

const RIGHT_CLICK = 'm:2';

const holds = (table: BindingTable, token: string): boolean => Object.values(table.kbm).some((slots) => slots.includes(token));

/**
 * True when right-click should Floss by itself: nothing in the table in force holds it, and the
 * defaults in force give it no slot at all (today's legacy table). Under §4's defaults right-click is a
 * Floss slot, so the table plays it, and a player who removed it keeps it removed.
 */
export function rightClickFallsBackToFloss(table: BindingTable, defaults: BindingTable): boolean {
  return !holds(table, RIGHT_CLICK) && !holds(defaults, RIGHT_CLICK);
}

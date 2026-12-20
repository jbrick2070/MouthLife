// H2/H3: Reads `?start=city` or `?start=home` for automated tests so rounds skip prologue/Home as needed.
// Call ONLY inside `if (TEST_HOOKS)` so release builds (`dist-quest`) always ignore `?start`.

export type StartOverride = 'city' | 'home' | null;

export function startOverrideFromSearch(search: string): StartOverride {
  if (!search) return null;
  try {
    const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
    const val = params.get('start');
    return val === 'city' || val === 'home' ? val : null;
  } catch {
    return null;
  }
}

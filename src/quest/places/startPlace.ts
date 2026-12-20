// H2: Reads `?start=city` for automated tests so rounds that expect a city skip Home.
// Call ONLY inside `if (TEST_HOOKS)` so release builds (`dist-quest`) always ignore `?start`.

export type StartOverride = 'city' | null;

export function startOverrideFromSearch(search: string): StartOverride {
  if (!search) return null;
  try {
    const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
    return params.get('start') === 'city' ? 'city' : null;
  } catch {
    return null;
  }
}

/**
 * Keeps an installed copy current. The host lets phones reuse the page for ten minutes, and a home-screen app has no
 * refresh button, so the game asks which build is live and, if it's a newer one, replaces the saved page and reloads.
 */
declare const __BUILD__: string;
const TRIED = 'ttd-update';
let last = 0;
const playing = (): boolean => !!document.getElementById('hud')?.childElementCount;

/** Reloads into the live build if this one is old. Resolves false if there's nothing to do. Never call it mid-map. */
export async function update(): Promise<boolean> {
  if (__BUILD__ === 'dev' || Date.now() - last < 15_000) return false;
  last = Date.now();
  try {
    const live = ((await (await fetch(`version.json?t=${last}`, { cache: 'no-store' })).json()) as { build: string }).build;
    if (!live || live === __BUILD__) { sessionStorage.removeItem(TRIED); return false; }
    if (playing()) return false; // a slow answer can land after a map has started
    // Tried this one a moment ago and still got the old page: the host hasn't caught up, so don't loop.
    const [build, at] = (sessionStorage.getItem(TRIED) ?? '').split('|');
    if (build === live && Date.now() - Number(at) < 60_000) return false;
    sessionStorage.setItem(TRIED, `${live}|${Date.now()}`);
    await fetch(location.href, { cache: 'reload' }); // writes the new page over the saved one
    if (playing()) return false; // the new page is saved: the next launch gets it
    location.reload();
    return true;
  } catch { return false; } // offline: play what's here
}

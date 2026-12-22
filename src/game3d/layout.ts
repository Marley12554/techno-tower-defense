/** Where the board sits on screen, in CSS pixels. The top strip and the console are DOM; this leaves room for them. */
export interface Layout {
  w: number;
  h: number;
  /** Screen position of the board's center. */
  mx: number;
  my: number;
  /** Pixels per cell, across. */
  cell: number;
  cols: number;
  rows: number;
  /** Console width (safe area included) and top strip height. */
  panel: number;
  top: number;
  safe: { t: number; r: number; b: number; l: number };
}

let probe: HTMLElement | null = null;
/** Reads env(safe-area-inset-*) through a hidden element. */
export function safeInsets(): Layout['safe'] {
  if (!probe) {
    probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;inset:0;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.append(probe);
  }
  const cs = getComputedStyle(probe);
  return { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
}

/** `box` is the canvas: its real size on screen. The window's own numbers lag behind on iOS when the phone turns. */
export function computeLayout(cols: number, rows: number, elev: number, wide: boolean, box: HTMLElement): Layout {
  const w = box.clientWidth || window.innerWidth, h = box.clientHeight || window.innerHeight, small = h < 500, safe = safeInsets();
  const panel = wide ? safe.r : (small ? 178 : 236) + safe.r, top = (wide ? 0 : small ? 40 : 52) + safe.t;
  document.documentElement.style.setProperty('--pw', `${panel}px`);
  const pad = small ? 4 : 14, ax = safe.l + pad, aw = w - panel - ax - pad, ah = h - top - safe.b - pad;
  // how tall the board is on screen, in cells: its depth foreshortened, plus the back row's height and the slab's front
  const back = 0.85 * Math.cos(elev), front = 0.36 * Math.cos(elev) + 0.25 * Math.sin(elev), H = rows * Math.sin(elev) + back + front;
  const cell = Math.max(8, Math.min(aw / (cols + 0.6), ah / H));
  return { w, h, cell, cols, rows, panel, top, safe, mx: ax + aw / 2, my: top + (ah - H * cell) / 2 + (back + (rows * Math.sin(elev)) / 2) * cell };
}

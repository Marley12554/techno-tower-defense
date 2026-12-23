/**
 * The pause screen: the game as a paused videotape. The board and the whole UI are held as one still frame, and the
 * tape's faults work on that frame: a band of torn lines rolls down it every few seconds, its bottom edge skews, grain
 * and scan lines sit on top. The band is made of thin strips, each a shifted copy of the frame.
 */
import { h } from './dom';

export interface TapeOpts {
  /** Redraws the frozen game and returns it as a picture. */
  still(): HTMLCanvasElement;
  hud: HTMLElement;
  /** The counter in the corner, and how the picture was running. */
  time: number;
  running: string;
  sound: HTMLButtonElement;
  onResume(): void;
  onRestart(): void;
  onQuit(): void;
  hover(): void;
}
const STRIPS = 11, PASS = 3.6, REST = 1.8, INTRO = 0.45;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const clock = (s: number) => `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(Math.floor(s) % 60).padStart(2, '0')}`;

/** The picture with its color channels slightly out of line and some of the color washed out. */
function worn(src: HTMLCanvasElement): HTMLCanvasElement {
  const W = src.width, H = src.height, out = document.createElement('canvas'), ch = document.createElement('canvas');
  out.width = ch.width = W; out.height = ch.height = H;
  const o = out.getContext('2d')!, c = ch.getContext('2d')!, off = Math.max(1, W / 480);
  o.fillStyle = '#000'; o.fillRect(0, 0, W, H); o.globalCompositeOperation = 'lighter';
  for (const [tint, dx] of [['#ff0000', off], ['#00ffff', -off]] as const) {
    c.globalCompositeOperation = 'source-over'; c.drawImage(src, 0, 0);
    c.globalCompositeOperation = 'multiply'; c.fillStyle = tint; c.fillRect(0, 0, W, H);
    o.drawImage(ch, dx, 0);
  }
  o.globalCompositeOperation = 'saturation'; o.globalAlpha = 0.35; o.fillStyle = '#808080'; o.fillRect(0, 0, W, H);
  return out;
}

export function showTape(o: TapeOpts): () => void {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.3 : 1;
  const film = h('div', { class: 'tp-film', 'aria-hidden': 'true' }), grain = h('canvas', { class: 'tp-grain' }), bar = h('div', { class: 'tp-bar' });
  const btn = (label: string, cls: string, fn: () => void) => { const b = h('button', { class: `btn ${cls}`, onclick: fn }, label); b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') o.hover(); }); return b; };
  const root = h('div', { class: 'tape', tabindex: '-1', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Paused' }, film, bar, grain, h('div', { class: 'tp-scan' }), h('div', { class: 'tp-vig' }),
    h('button', { class: 'tp-hit', 'aria-label': 'Resume', onclick: () => o.onResume() }),
    h('div', { class: 'tp-row' }, btn('Resume', 'primary', () => o.onResume()), btn('Restart', '', () => o.onRestart()), o.sound, btn('Quit to menu', '', () => o.onQuit())));

  /* the frame, and its copies */
  let strips: { el: HTMLElement; inner: HTMLElement; x: number; y: number; h: number }[] = [], base: HTMLElement, url = '', build = 0;
  const frame = (pic: HTMLElement) => {
    const hud = o.hud.cloneNode(true) as HTMLElement; hud.removeAttribute('id'); hud.className = 'tp-hud';
    return h('div', { class: 'tp-frame' }, pic, hud, h('div', { class: 'tp-tint' }),
      h('div', { class: 'tp-osd' }, h('b', {}, 'PAUSE'), h('span', {}, clock(o.time)), o.running ? h('small', {}, o.running) : null), h('div', { class: 'tp-sym' }, h('i'), h('i')));
  };
  // a copied element would start its animations over: hold each one where the original stopped
  const hold = (f: HTMLElement) => {
    const css = (el: Element) => el.getAnimations({ subtree: true }).filter((a): a is CSSAnimation => 'animationName' in a);
    const root = f.querySelector('.tp-hud')!, A = [o.hud, ...o.hud.querySelectorAll('*')], B = [root, ...root.querySelectorAll('*')], from = css(o.hud);
    for (const a of css(root)) {
      const e = a.effect as KeyframeEffect, was = A[B.indexOf(e.target!)];
      const live = from.find((b) => { const x = b.effect as KeyframeEffect; return x.target === was && x.pseudoElement === e.pseudoElement && b.animationName === a.animationName; });
      if (live) { a.pause(); a.currentTime = live.currentTime; } else a.cancel(); // it was already over
    }
    A.forEach((el, i) => { if (el.scrollTop && B[i]) B[i].scrollTop = el.scrollTop; });
  };
  const shoot = () => {
    const pic = worn(o.still()), mine = ++build;
    base = frame(pic); strips = [];
    film.replaceChildren(base); hold(base);
    for (let i = 0; i <= STRIPS; i++) { // the last one is the bottom edge
      const img = h('img', { alt: '' }), inner = frame(img), el = h('div', { class: 'tp-strip' }, inner);
      film.append(el); hold(inner); strips.push({ el, inner, x: 0, y: 0, h: 0 });
    }
    pic.toBlob((b) => {
      if (!b || mine !== build || !root.isConnected) return;
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(b);
      for (const s of strips) (s.inner.firstChild as HTMLImageElement).src = url;
    }, 'image/jpeg', 0.9);
    const W = root.clientWidth, H = root.clientHeight; grain.width = Math.ceil(W / 1.25); grain.height = Math.ceil(H / 1.25);
  };

  /* grain, made once and laid down at a different offset each time */
  const tile = document.createElement('canvas'); tile.width = tile.height = 256;
  const tg = tile.getContext('2d')!, im = tg.createImageData(256, 256);
  for (let i = 0; i < im.data.length; i += 4) { const v = Math.random() * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 19; }
  tg.putImageData(im, 0, 0);
  const g = grain.getContext('2d')!;

  const put = (s: (typeof strips)[number]) => { s.el.style.height = `${s.h}px`; s.el.style.transform = `translateY(${s.y}px)`; s.inner.style.transform = `translate(${s.x}px, ${-s.y}px)`; };
  let raf = 0, last = 0;
  const t0 = performance.now(), jit = Array.from({ length: STRIPS + 1 }, () => 0);
  const roll = (now: number) => {
    raf = requestAnimationFrame(roll);
    if (now - last < 30) return; // 30 a second is plenty for tape
    const t = (now - t0) / 1000, W = root.clientWidth, H = root.clientHeight, step = Math.floor(t * 12), fresh = step !== Math.floor((last - t0) / 1000 * 12);
    last = now;
    if (fresh) for (let i = 0; i <= STRIPS; i++) jit[i] = rnd(-1, 1);
    const bh = Math.max(66, H * 0.21), cyc = (Math.max(0, t - INTRO) % (PASS + REST)) / PASS, top = -bh + Math.min(1, cyc) * (H + bh);
    const jolt = t < INTRO ? (1 - t / INTRO) * calm : 0; // the tape catching: tears all over the frame, settling into the band
    for (let i = 0; i < STRIPS; i++) {
      const s = strips[i], u = (i + 0.5) / STRIPS;
      if (jolt) { if (fresh || !s.h) { s.h = rnd(8, 46); s.y = Math.round(rnd(0, H - s.h)); s.x = Math.round(jit[i] * W * 0.09 * jolt); } } else {
        // a wave across the band, strongest in its middle, with each line a little off from its neighbors
        s.h = Math.ceil(bh / STRIPS); s.y = Math.round(top + i * bh / STRIPS);
        s.x = Math.round(Math.sin(u * Math.PI) * (Math.sin(u * 6 - t * 4) * 24 + 22 + jit[i] * 7) * calm);
      }
      put(s);
    }
    const foot = strips[STRIPS]; foot.h = Math.max(7, Math.round(H * 0.022)); foot.y = H - foot.h; foot.x = Math.round((16 + jit[STRIPS] * 6) * calm); put(foot);
    base.style.transform = `translateY(${(t % 3.7) < 0.14 && !jolt ? 1 : 0}px)`;
    bar.style.transform = `translateY(${top}px)`; bar.style.height = `${bh}px`;
    if (!fresh) return;
    const gw = grain.width, gh = grain.height, k = gh / H;
    g.clearRect(0, 0, gw, gh);
    for (let y = -Math.random() * 256; y < gh; y += 256) for (let x = -Math.random() * 256; x < gw; x += 256) g.drawImage(tile, Math.round(x), Math.round(y));
    const streaks = (n: number, y0: number, y1: number, a: number) => { for (let i = 0; i < n; i++) { g.globalAlpha = a * rnd(0.25, 1); g.fillStyle = '#e8f0f6'; g.fillRect(rnd(-20, gw), Math.round(rnd(y0, y1)), rnd(3, 16) + (Math.random() < 0.2 ? rnd(16, 95) : 0), Math.random() < 0.5 ? 1 : 2); } g.globalAlpha = 1; };
    streaks(46, (top + bh * 0.12) * k, (top + bh * 0.88) * k, 0.5); // dropouts ride in the band
    streaks(26, foot.y * k, gh, 0.45);
    if (Math.random() < 0.12) streaks(1, 0, gh, 0.5);
  };

  const key = (e: KeyboardEvent) => { if (!e.repeat && (e.key === 'Escape' || e.key === 'p' || e.key === 'P')) { e.preventDefault(); o.onResume(); } };
  // back from another app, or the phone turned: take the picture again (nothing in it has moved)
  let again = 0;
  const redo = () => { clearTimeout(again); again = window.setTimeout(() => { if (root.isConnected && !document.hidden) shoot(); }, 120); };
  document.body.append(root); shoot();
  let seen = false; const ro = new ResizeObserver(() => { if (seen) redo(); seen = true; }); ro.observe(root);
  document.addEventListener('visibilitychange', redo); setTimeout(() => { if (root.isConnected) window.addEventListener('keydown', key); }, 0);
  root.focus({ preventScroll: true });
  raf = requestAnimationFrame(roll);
  return () => { cancelAnimationFrame(raf); clearTimeout(again); ro.disconnect(); document.removeEventListener('visibilitychange', redo); window.removeEventListener('keydown', key); if (url) URL.revokeObjectURL(url); root.remove(); };
}

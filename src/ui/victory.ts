/**
 * "Network secured": the victory screen, the defeat screen's opposite. There the signal tears apart; here a line of light
 * opens, the title decrypts into place and holds clean, the stars land one by one, and the numbers run up. The board
 * stays live behind it, its routes gone from red to ice. A tap skips to the end.
 */
import { h } from './dom';

export interface VictoryOpts {
  sector: string; name: string; waves: number;
  stars: number; best: boolean; hint: string;
  integrity: number; max: number; kills: number; earned: number;
  next: string | null;
  sound(name: string, rate?: number): void;
  onNext(): void; onRetry(): void; onMenu(): void;
}
const GLYPHS = '01<>/\\[]{}#%&*+=';
const COLORS = ['#cfe6ff', '#46c8ff', '#00e4ff', '#35e0b2', '#ffffff'];
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
interface P { x: number; y: number; vx: number; vy: number; s: number; r: number; vr: number; t: number; T: number; c: string; g: number }

export function showVictory(o: VictoryOpts): () => void {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, perfect = o.stars === 3;
  const lines = ['NETWORK', 'SECURED'].map((t) => h('span', { class: 'vc-ln', 'data-t': t }, t));
  const stars = [0, 1, 2].map(() => h('i', { class: 'vc-star' }, h('b')));
  const cell = (k: string) => { const v = h('b', {}, '0'); return { v, el: h('div', { class: 'vc-stat' }, v, h('span', {}, k)) }; };
  const S = [cell('Core integrity'), cell('Malware purged'), cell('Bits earned')];
  const b = (label: string, cls: string, fn: () => void) => h('button', { class: `btn ${cls}`, onclick: (e: Event) => { e.stopPropagation(); fn(); } }, label);
  const cv = h('canvas', { class: 'vc-fx' });
  const root = h('div', { class: 'victory', role: 'dialog', 'aria-label': 'Network secured' }, h('div', { class: 'vc-back' }), cv, h('div', { class: 'vc-line' }),
    h('div', { class: 'vc-body' },
      h('div', { class: 'vc-kick' }, `SECTOR ${o.sector} · ${o.name.toUpperCase()} · ALL ${o.waves} WAVES HELD`),
      h('div', { class: 'vc-title', 'aria-hidden': 'true' }, ...lines),
      h('div', { class: 'vc-stars', 'aria-label': `${o.stars} of 3 stars` }, ...stars),
      h('div', { class: 'vc-note' }, perfect ? 'Flawless. The Core stands at full integrity.' : o.hint, o.best ? h('em', {}, 'New best') : null),
      h('div', { class: 'vc-stats' }, ...S.map((s) => s.el)),
      h('div', { class: 'vc-row' }, o.next ? b(`Next: ${o.next}`, 'primary', o.onNext) : b('Play again', 'primary', o.onRetry), o.next ? b('Play again', '', o.onRetry) : null, b('Menu', '', o.onMenu))));

  /* light: motes rising all the time, bursts off the stars, and a shower of shards for a flawless run */
  const g = cv.getContext('2d')!; let W = 0, H = 0, ps: P[] = [];
  const size = () => { const d = Math.min(2, devicePixelRatio || 1); W = cv.clientWidth; H = cv.clientHeight; cv.width = W * d; cv.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); };
  const mote = (y = H + 6): P => ({ x: rnd(0, W), y, vx: rnd(-6, 6), vy: rnd(-46, -16), s: rnd(1.2, 3), r: 0.785, vr: 0, t: 0, T: rnd(5, 9), c: COLORS[(Math.random() * 3) | 0], g: 0 });
  const burst = (x: number, y: number, n: number, v: number) => { for (let i = 0; i < n; i++) { const a = rnd(0, Math.PI * 2), q = v * rnd(0.25, 1); ps.push({ x, y, vx: Math.cos(a) * q, vy: Math.sin(a) * q - v * 0.15, s: rnd(2, 5.5), r: a, vr: rnd(-9, 9), t: 0, T: rnd(0.5, 1.2), c: COLORS[(Math.random() * COLORS.length) | 0], g: 260 }); } };
  const shower = () => { for (const side of [0, 1]) for (let i = 0; i < 70; i++) { const a = rnd(0.9, 1.45), q = rnd(0.7, 1.5) * H * 1.55; ps.push({ x: side ? W + 8 : -8, y: H * rnd(0.75, 1), vx: Math.cos(a) * q * (side ? -1 : 1) * 1.5, vy: -Math.sin(a) * q, s: rnd(3.5, 8), r: rnd(0, 6), vr: rnd(-8, 8), t: -rnd(0, 0.5), T: rnd(2.2, 3.8), c: COLORS[(Math.random() * COLORS.length) | 0], g: H * 1.35 }); } };
  let raf = 0, last = performance.now();
  const draw = (now: number) => {
    raf = requestAnimationFrame(draw);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!calm && ps.length < 340 && Math.random() < dt * 14) ps.push(mote());
    g.clearRect(0, 0, W, H);
    ps = ps.filter((p) => {
      p.t += dt; if (p.t < 0) return true; if (p.t >= p.T) return false;
      const drag = p.g ? Math.exp(-dt * 1.3) : 1; p.vx *= drag; p.vy = p.vy * drag + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.vr * dt;
      const u = p.t / p.T; g.globalAlpha = (p.g ? 1 - u * u : Math.sin(u * Math.PI) * 0.55); g.fillStyle = p.c;
      g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillRect(-p.s / 2, -p.s / 2 * (p.g ? Math.abs(Math.cos(p.t * p.vr * 0.7)) * 0.8 + 0.2 : 1), p.s, p.s * (p.g ? Math.abs(Math.cos(p.t * p.vr * 0.7)) * 0.8 + 0.2 : 1)); g.restore();
      return true;
    });
    g.globalAlpha = 1;
  };

  /* the sequence */
  let timers: number[] = [], done = false;
  const at = (ms: number, fn: () => void) => { timers.push(window.setTimeout(fn, ms)); };
  const words = ['NETWORK', 'SECURED'], set = (k: number) => lines.forEach((el, l) => { const f = words[l]; el.textContent = [...f].map((c, i) => (i < k * f.length ? c : GLYPHS[(Math.random() * GLYPHS.length) | 0])).join(''); });
  const goals = [o.integrity, o.kills, o.earned], tally = (k: number) => S.forEach((s, i) => { s.v.textContent = `${Math.round(goals[i] * k)}${i ? '' : `/${o.max}`}`; });
  const land = (i: number, loud: boolean) => {
    if (i >= o.stars) return;
    stars[i].classList.add('on');
    if (!loud) return;
    o.sound('star', [1, 1.26, 1.5][i]);
    const r = stars[i].getBoundingClientRect(); if (!calm) burst(r.left + r.width / 2, r.top + r.height / 2, 30, 330);
    if (i === 2) { o.sound('flawless'); root.classList.add('perfect'); if (!calm) shower(); }
  };
  const finish = () => {
    if (done) return; done = true;
    timers.forEach(clearTimeout); timers = [];
    set(1); tally(1); for (let i = 0; i < 3; i++) land(i, i === o.stars - 1 && !stars[i].classList.contains('on'));
    root.classList.add('done');
  };
  document.body.append(root); document.body.classList.add('won'); size(); tally(0); set(0);
  if (!calm) for (let i = 0; i < 26; i++) ps.push({ ...mote(rnd(0, H)), t: rnd(0, 3) });
  const ro = new ResizeObserver(size); ro.observe(cv);
  requestAnimationFrame(() => root.classList.add('in'));
  o.sound('secured');
  for (let i = 0; i <= 12; i++) at(260 + i * 48, () => set(i / 12));
  for (let i = 0; i < 3; i++) at(1150 + i * 400, () => land(i, true));
  const T0 = 1250 + o.stars * 400;
  for (let i = 1; i <= 22; i++) at(T0 + i * 38, () => { tally(1 - (1 - i / 22) ** 2); o.sound('tally', 0.8 + i * 0.025); });
  at(T0 - 250, () => root.classList.add('sum'));
  at(T0 + 22 * 38 + 120, finish);
  const born = performance.now(); root.addEventListener('click', () => { if (performance.now() - born > 700) finish(); }); // not the tap that was already on its way
  raf = requestAnimationFrame(draw);
  return () => { cancelAnimationFrame(raf); timers.forEach(clearTimeout); ro.disconnect(); root.remove(); document.body.classList.remove('won'); };
}

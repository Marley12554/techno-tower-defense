/** The 2D layer over the board: bits flying to the counter, amounts, and the ghost's reason. Kills close together share one amount. */
interface Tag { x: number; y: number; n: number; t: number; hold: number; bad: boolean }
interface Fly { x0: number; y0: number; x: number; y: number; t: number; T: number; bend: number }

export class Tokens {
  private g: CanvasRenderingContext2D;
  private tags: Tag[] = [];
  private fly: Fly[] = [];
  private dpr = 1;
  private w = 0;
  private h = 0;
  onArrive: (() => void) | null = null;
  /** Where bits go, in CSS pixels. */
  to: [number, number] = [0, 0];

  constructor(readonly canvas: HTMLCanvasElement) { this.g = canvas.getContext('2d')!; }
  resize(w: number, h: number): void { this.dpr = Math.min(2, devicePixelRatio || 1); this.w = w; this.h = h; this.canvas.width = w * this.dpr; this.canvas.height = h * this.dpr; }
  clear(): void { this.tags = []; this.fly = []; }

  /** Bits earned (or stolen) at a spot. */
  bits(x: number, y: number, n: number, reach: number, bad = false): void {
    if (!n) return;
    const near = this.tags.find((q) => q.bad === bad && q.t < q.hold && Math.hypot(q.x - x, q.y - y) < reach);
    if (near) { near.n += n; near.x += (x - near.x) * 0.3; near.y += (y - near.y) * 0.3; near.hold = Math.min(near.t + 0.4, 1.4); return; }
    this.tags.push({ x, y, n, t: 0, hold: 0.45, bad });
  }
  /** A bit flying straight to the counter, no amount shown. */
  token(x: number, y: number): void { this.fly.push({ x0: x, y0: y, x, y, t: 0, T: 0.5 + Math.random() * 0.2, bend: (Math.random() - 0.5) * 80 }); }

  draw(dt: number, note: { x: number; y: number; text: string; tone: 'ok' | 'bad' } | null): void {
    const g = this.g;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, this.w, this.h);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const q of this.tags) {
      q.t += dt;
      if (q.t >= q.hold && !q.bad && q.hold > 0) { const n = Math.min(4, 1 + Math.floor(q.n / 8)); for (let i = 0; i < n; i++) this.token(q.x + (Math.random() - 0.5) * 10 * n, q.y + (Math.random() - 0.5) * 8); q.hold = -q.t; }
      const out = q.hold < 0 ? (q.t + q.hold) / 0.25 : q.bad ? Math.max(0, (q.t - 0.7) / 0.3) : 0;
      if (out >= 1) { q.t = 1e9; continue; }
      const pop = Math.min(1, q.t / 0.1), y = q.y - 14 - 8 * Math.min(1, q.t * 2);
      g.globalAlpha = 1 - out; g.font = `600 ${Math.round((11 + Math.min(5, q.n / 12)) * (0.7 + 0.3 * pop))}px "IBM Plex Mono", monospace`;
      const s = `${q.bad ? '-' : '+'}${q.n}`;
      g.lineWidth = 3; g.strokeStyle = 'rgba(6,8,11,0.85)'; g.strokeText(s, q.x, y); g.fillStyle = q.bad ? '#ff8a86' : '#dbeafc'; g.fillText(s, q.x, y);
    }
    this.tags = this.tags.filter((q) => q.t < 1e8);
    g.fillStyle = '#cfe6ff';
    let landed = 0;
    this.fly = this.fly.filter((f) => {
      f.t += dt; const k = Math.min(1, f.t / f.T), e = k * k * (3 - 2 * k);
      f.x = f.x0 + (this.to[0] - f.x0) * e + Math.sin(k * Math.PI) * f.bend * 0.3; f.y = f.y0 + (this.to[1] - f.y0) * e - Math.sin(k * Math.PI) * 26;
      g.globalAlpha = 0.95; const s = 4.6 - 1.2 * k; g.save(); g.translate(f.x, f.y); g.rotate(Math.PI / 4 + k * 3); g.shadowColor = '#8fc4ff'; g.shadowBlur = 8; g.fillRect(-s / 2, -s / 2, s, s); g.restore();
      if (k >= 1) { landed++; return false; }
      return true;
    });
    if (landed) this.onArrive?.();
    if (note) {
      g.globalAlpha = 1; g.font = '500 11px "IBM Plex Mono", monospace';
      const w = g.measureText(note.text).width + 16, x = Math.min(this.w - w / 2 - 4, Math.max(w / 2 + 4, note.x)), y = Math.max(14, note.y);
      g.fillStyle = 'rgba(12,15,19,0.94)'; g.fillRect(x - w / 2, y - 10, w, 20); g.strokeStyle = note.tone === 'ok' ? '#46525f' : '#a03c3f'; g.lineWidth = 1; g.strokeRect(x - w / 2 + 0.5, y - 9.5, w - 1, 19);
      g.fillStyle = note.tone === 'ok' ? '#dbeafc' : '#ff9a96'; g.fillText(note.text, x, y + 0.5);
    }
    g.globalAlpha = 1;
  }
}

/** The Asset tab: the selected tower's role, stats, targeting, upgrades with previews, and selling. */
import type { Sim, Tower } from '../game/sim';
import { MALWARE, roleOf, statsFor, tierName } from '../game/data';
import type { Targeting, TowerStats, UpgradeDef } from '../game/types';
import { h, isTouch } from './dom';

export interface AssetHooks {
  upgrade(t: Tower, id: string): void;
  sell(t: Tower): void;
  target(t: Tower, mode: Targeting): void;
  unfocus(t: Tower): void;
  close(): void;
  preview(stats: TowerStats | null): void;
  sound(name: string): void;
  icon(t: Tower): string;
}
const TARGETS: [Targeting, string][] = [['first', 'First'], ['last', 'Last'], ['strong', 'Strong'], ['close', 'Close']];
type Row = [label: string, value: (s: TowerStats) => number, fmt: (v: number) => string];
const f1 = (v: number) => (Math.round(v * 10) / 10).toString(), pct = (v: number) => `${Math.round(v * 100)}%`;
const ROWS: Record<string, Row[]> = {
  inspector: [['Damage', (s) => s.damage, f1], ['Reads/s', (s) => s.rate, f1], ['Range', (s) => s.range, f1], ['Targets', (s) => s.targets, (v) => (v > 20 ? 'All, split' : String(v))]],
  jammer: [['Slow', (s) => s.slow, pct], ['Range', (s) => s.range, f1], ['Exposed', (s) => s.amp, (v) => (v > 1 ? `+${Math.round((v - 1) * 100)}%` : 'No')], ['Grind', (s) => s.grind, (v) => (v ? `To ${pct(v)}` : 'No')]],
  sandbox: [['Damage', (s) => s.damage, f1], ['Cells', (s) => Math.max(1, s.cells) * Math.max(1, s.salvos), String], ['Range', (s) => s.range, f1], ['Reload', (s) => 1 / s.rate, (v) => `${f1(v)}s`], ['Blast', (s) => s.splash, (v) => (v ? f1(v) : 'One target')], ['Min', (s) => s.minRange, f1]],
};

export class AssetPanel {
  tower: Tower | null = null;
  private previewId: string | null = null;
  private sellArmed = 0;
  private key = '';
  private afford: { el: HTMLElement; cost: number }[] = [];
  private record: HTMLElement | null = null;
  private stats: HTMLElement | null = null;
  private ups = new Map<string, HTMLElement>();
  private now = 0;

  constructor(readonly el: HTMLElement, private hooks: AssetHooks) { this.empty(); }

  private empty(): void { this.el.replaceChildren(h('p', { class: 'none' }, 'Select a defense on the board to inspect, upgrade or sell it.')); }
  open(t: Tower, sim: Sim): void { this.tower = t; this.previewId = null; this.sellArmed = 0; this.render(sim); this.el.scrollTop = 0; }
  close(): void { if (!this.tower) return; this.tower = null; this.previewId = null; this.hooks.preview(null); this.empty(); }

  private keyOf(t: Tower): string { return `${t.id}|${t.path}|${t.targeting}|${this.sellArmed > 0}|${t.fresh}|${t.focus?.id ?? ''}`; }
  /** Every frame: rebuilds only when something structural changed. */
  update(sim: Sim, now: number): void {
    this.now = now;
    const t = this.tower; if (!t) return;
    if (!sim.towers.includes(t)) { this.hooks.close(); return; }
    if (this.sellArmed && now > this.sellArmed) this.sellArmed = 0;
    if (this.keyOf(t) !== this.key) this.render(sim);
    for (const a of this.afford) a.el.classList.toggle('poor', a.cost > sim.bits);
    if (this.record) this.record.textContent = t.kind === 'jammer' ? 'Always on. No targets to pick.' : `${t.kills} purged · ${Math.round(t.dealt)} damage`;
  }

  private render(sim: Sim): void {
    const t = this.tower!; this.key = this.keyOf(t); this.afford = []; this.ups.clear();
    const next = sim.nextUpgrades(t), fork = next.length > 1;
    if (this.previewId && !next.some((u) => u.id === this.previewId)) this.previewId = null;
    this.stats = h('div', { class: 'stats' }); this.renderStats();
    const name = tierName(t.kind, t.path).split(' · ');
    const out: HTMLElement[] = [
      h('div', { class: 'a-top', 'data-kind': t.kind }, h('img', { src: this.hooks.icon(t), width: 46, height: 46, alt: '' }), h('div', {}, h('b', {}, name[0]), name[1] ? h('em', {}, name[1]) : null, h('small', {}, roleOf(t.kind, t.path))), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => this.hooks.close() }, '×')),
      this.stats,
    ];
    // what you can buy comes first: it's what the tab is opened for
    if (next.length) { if (fork) out.push(h('div', { class: 'lbl' }, 'Choose one branch')); out.push(h('div', { class: `ups${fork ? ' fork' : ''}` }, ...next.map((u) => this.card(sim, t, u)))); }
    else out.push(h('div', { class: 'max inset' }, 'Fully upgraded'));
    if (t.def.targets) {
      out.push(h('div', { class: 'seg inset' }, ...TARGETS.map(([m, s]) => h('button', { class: t.targeting === m ? 'on' : '', onclick: () => { this.hooks.target(t, m); this.hooks.sound('click'); } }, s))));
      out.push(t.focus ? h('button', { class: 'btn prio on', onclick: () => this.hooks.unfocus(t) }, `Priority: ${t.focus.disguised ? 'Packet?' : MALWARE[t.focus.kind].name}`, h('span', {}, '×')) : h('div', { class: 'tipline' }, `${isTouch() ? 'Tap' : 'Click'} a hostile in range to make it the priority.`));
    }
    out.push((this.record = h('div', { class: 'rec' })));
    const v = sim.sellValue(t), armed = this.sellArmed > 0;
    out.push(h('button', { class: `btn sell${armed ? ' armed' : ''}`, onclick: () => { if (this.sellArmed) { this.hooks.sell(t); return; } this.sellArmed = this.now + 2.5; this.hooks.sound('click'); this.render(sim); } }, armed ? 'Confirm' : t.fresh ? 'Refund' : 'Sell', h('span', { class: 'cost' }, `+${v}`)));
    this.el.replaceChildren(...out);
    this.update(sim, this.now);
  }

  private renderStats(): void {
    const t = this.tower; if (!t || !this.stats) return;
    const p = this.previewId ? statsFor(t.kind, [...t.path, this.previewId]) : null;
    this.hooks.preview(p);
    this.stats.replaceChildren(...ROWS[t.kind].map(([label, val, f]) => {
      const a = val(t.stats), b = p ? val(p) : a, up = label === 'Reload' || label === 'Min' ? b < a : b > a;
      return h('div', { class: 'inset' }, h('span', {}, label), Math.abs(b - a) > 1e-9 ? h('b', { class: up ? 'up' : 'down' }, f(b)) : h('b', {}, f(a)));
    }));
    for (const [id, el] of this.ups) el.classList.toggle('on', id === this.previewId);
  }
  private setPreview(id: string | null): void { if (this.previewId !== id) { this.previewId = id; this.renderStats(); } }

  private card(sim: Sim, t: Tower, u: UpgradeDef): HTMLElement {
    const buy = h('button', { class: 'btn primary buy', onclick: (e: Event) => { e.stopPropagation(); if (u.cost > sim.bits) { this.hooks.sound('invalid'); return; } this.previewId = null; this.hooks.upgrade(t, u.id); } }, 'Upgrade', h('span', { class: 'cost' }, String(u.cost)));
    this.afford.push({ el: buy, cost: u.cost });
    const c = h('div', { class: 'up raised', 'data-kind': t.kind }, h('b', {}, u.name, u.apex ? h('em', {}, ` · ${u.apex}`) : null), h('p', {}, u.blurb), buy);
    this.ups.set(u.id, c);
    c.addEventListener('click', () => { this.setPreview(this.previewId === u.id ? null : u.id); this.hooks.sound('hover'); });
    if (!isTouch()) { c.addEventListener('pointerenter', () => this.setPreview(u.id)); c.addEventListener('pointerleave', () => this.setPreview(null)); }
    return c;
  }
}

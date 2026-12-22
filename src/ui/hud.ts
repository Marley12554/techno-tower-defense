/**
 * The interface round the board: a top strip (controls, sector, what's coming), and a console on the right with three
 * tabs. Deploy holds the defenses, Asset the one that's selected, Log everything that's happened. The launch button and
 * the newest log line stay visible whichever tab is open.
 */
import type { Sim, SimEvent, Tower } from '../game/sim';
import { MALWARE, TOWERS, TOWER_ORDER, tierName } from '../game/data';
import type { MalwareKind, TowerKind } from '../game/types';
import { h, isTouch } from './dom';

export const COUNTER: Record<MalwareKind, string> = {
  worm: 'Answer: Sandboxes over a long, packed route. Clusters shred them.',
  spyware: 'Answer: Inspectors, with a Jammer holding it in range. Sandbox cells land behind it.',
  trojan: 'Answer: Inspectors catch it early when they have nothing else to read. Remotes crack it.',
  packet: "Slowing traffic slows these too. They pay only if they make their deadline.",
};
export type Tab = 'deploy' | 'asset' | 'log';
export interface HudHooks {
  menu(): void;
  freeze(): void;
  speed(): void;
  startWave(): void;
  repair(): void;
  cardDown(kind: TowerKind, e: PointerEvent, el: HTMLElement): void;
  icon(key: string): string;
  tab(t: Tab): void;
}
const img = (src: string, size: number) => h('img', { src, width: size, height: size, alt: '', draggable: 'false' });
const svg = (d: string) => { const s = h('span', { class: 'ico' }); s.innerHTML = `<svg viewBox="0 0 16 16" fill="currentColor">${d}</svg>`; return s; };
const I = {
  menu: '<rect x="2" y="3" width="12" height="1.8"/><rect x="2" y="7.1" width="12" height="1.8"/><rect x="2" y="11.2" width="12" height="1.8"/>',
  pause: '<rect x="3.5" y="3" width="3" height="10"/><rect x="9.5" y="3" width="3" height="10"/>',
  play: '<path d="M4 2.6 13 8 4 13.4z"/>',
};

export class Hud {
  readonly cards = new Map<TowerKind, HTMLElement>();
  readonly asset = h('div', { class: 'pane asset' });
  private top: HTMLElement;
  private console: HTMLElement;
  private bitsVal = h('b', { class: 'big' }, '0');
  private bitsBox: HTMLElement;
  private integVal = h('b', { class: 'big' }, '0');
  private integBar = h('i');
  private integBox: HTMLElement;
  private repairBtn: HTMLButtonElement;
  private repairCost = h('span', { class: 'cost' });
  private panes: Record<Tab, HTMLElement>;
  private tabs: Record<Tab, HTMLElement>;
  private go: HTMLButtonElement;
  private goT = h('span', { class: 'go-t' });
  private goS = h('span', { class: 'go-s' });
  private goF = h('i', { class: 'go-f' });
  private pauseBtn: HTMLButtonElement;
  private speedBtn: HTMLButtonElement;
  private next = h('div', { class: 'next' });
  private wave = h('div', { class: 'wave' });
  private link = h('div', { class: 'link', title: 'Legitimate packets delivered, and timed out' });
  private logEl = h('div', { class: 'pane log' });
  private foot = h('div', { class: 'c-foot' });
  private bannerEl = h('div', { class: 'banner' });
  private coachEl = h('div', { class: 'coach hidden' });
  private briefEl = h('div', { class: 'brief hidden' });
  private shown = -1;
  private chipsFor = -1;
  private last = { state: '', integ: -1, link: '', repair: '?' };
  private purged = { n: 0, at: 0 };
  tab: Tab = 'deploy';

  constructor(private root: HTMLElement, private sim: Sim, private hooks: HudHooks) {
    root.innerHTML = '';
    const sq = (label: string, fn: () => void, ...kids: (Node | string)[]) => h('button', { class: 'btn sq', 'aria-label': label, title: label, onclick: fn }, ...kids);
    this.pauseBtn = sq('Pause', () => hooks.freeze(), svg(I.pause));
    this.speedBtn = sq('Speed', () => hooks.speed(), '1x');
    this.top = h('div', { class: 'top' }, sq('Menu', () => hooks.menu(), svg(I.menu)), this.pauseBtn, this.speedBtn,
      h('div', { class: 'sector' }, h('b', {}, sim.level.name), h('span', {}, `SECTOR ${sim.level.sector}`)), h('div', { class: 'spacer' }), this.next, this.link, this.wave);

    this.bitsBox = h('div', { class: 'h-cell bits', title: 'Bits: spend them on defenses' }, h('span', { class: 'lbl' }, 'Bits'), this.bitsVal);
    this.repairBtn = h('button', { class: 'btn repair', title: 'Repair the Core between waves. Costs more each time.', onclick: () => hooks.repair() }, 'Repair', this.repairCost);
    this.integBox = h('div', { class: 'h-cell integ' }, h('span', { class: 'lbl' }, 'Core integrity'), this.integVal);
    const head = h('div', { class: 'c-head' }, this.integBox, this.bitsBox, h('div', { class: 'bar inset' }, this.integBar), this.repairBtn);

    const deploy = h('div', { class: 'pane deploy' });
    TOWER_ORDER.forEach((kind, k) => {
      const d = TOWERS[kind];
      const card = h('button', { class: 'card raised', 'data-kind': kind, 'aria-label': `${d.name}, ${d.cost} bits` },
        img(hooks.icon(`${kind}1`), 44),
        h('span', { class: 'meta' }, h('b', {}, d.name), h('small', {}, d.role.split(' · ').slice(0, 2).join(' · ')), h('small', { class: 'vs' }, d.role.split(' · ')[2])),
        h('span', { class: 'cost' }, String(d.cost)), isTouch() ? null : h('kbd', {}, String(k + 1)));
      card.addEventListener('pointerdown', (e) => hooks.cardDown(kind, e, card));
      card.addEventListener('contextmenu', (e) => e.preventDefault());
      this.cards.set(kind, card); deploy.append(card);
    });
    deploy.append(h('p', { class: 'hint' }, isTouch() ? 'Drag onto the grid, or tap to arm and tap to place.' : 'Drag onto the grid, or press 1 to 3 and click.'));
    this.panes = { deploy, asset: this.asset, log: this.logEl };
    const tab = (t: Tab, s: string) => h('button', { class: 'tab', onclick: () => { this.setTab(t); hooks.tab(t); } }, s);
    this.tabs = { deploy: tab('deploy', 'Deploy'), asset: tab('asset', 'Asset'), log: tab('log', 'Log') };
    this.go = h('button', { class: 'btn go', onclick: () => hooks.startWave() }, this.goF, this.goT, this.goS);
    this.console = h('div', { class: 'console' }, head, h('div', { class: 'tabs' }, this.tabs.deploy, this.tabs.asset, this.tabs.log), deploy, this.asset, this.logEl, h('div', { class: 'launch' }, this.go), this.foot);
    root.append(this.top, this.console, this.bannerEl, this.coachEl, this.briefEl, this.carryEl);
    this.shown = sim.bits; this.bitsVal.textContent = String(sim.bits);
    this.setTab('deploy');
    this.log('Session open. <u>DC-01</u> is yours to defend.');
  }

  setTab(t: Tab): void {
    this.tab = t;
    for (const k of ['deploy', 'asset', 'log'] as Tab[]) { this.panes[k].classList.toggle('hidden', k !== t); this.tabs[k].classList.toggle('on', k === t); }
    if (t === 'log') this.logEl.scrollTop = 0;
  }

  /** Center of the bits counter, for flying tokens. */
  counterPos(): [number, number] { const r = this.bitsVal.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }
  private pulse(el: HTMLElement, cls: string): void { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); }
  bump(): void { this.pulse(this.bitsBox, 'bump'); }
  setArmed(kind: TowerKind | null): void { for (const [k, el] of this.cards) el.classList.toggle('armed', k === kind); }
  private carryEl = h('div', { class: 'carry' });
  /** A picked-up defense: its picture leaves the card and follows the pointer until the board shows its own preview. */
  carry(kind: TowerKind | null, x = 0, y = 0): void {
    this.console.classList.toggle('lifting', !!kind);
    if (!kind) { this.carryEl.className = 'carry'; return; }
    const card = this.cards.get(kind)!;
    this.carryEl.replaceChildren(card.querySelector('img')!.cloneNode() as HTMLElement);
    this.carryEl.style.setProperty('--tc', getComputedStyle(card).getPropertyValue('--tc'));
    this.carryEl.className = `carry on${card.classList.contains('poor') ? ' bad' : ''}`;
    this.carryTo(x, y, false);
  }
  carryTo(x: number, y: number, over: boolean): void { this.carryEl.style.translate = `${x}px ${y}px`; this.carryEl.classList.toggle('over', over); }
  setSpeed(n: number): void { this.speedBtn.textContent = `${n}x`; this.speedBtn.classList.toggle('on', n > 1); }
  setFrozen(on: boolean): void { this.pauseBtn.replaceChildren(svg(on ? I.play : I.pause)); this.pauseBtn.classList.toggle('on', on); document.body.classList.toggle('frozen', on); }

  /* ------------------------------------------------------------------ log */

  private stamp(): string { const t = Math.floor(this.sim.time); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; }
  /** `<b>` marks a threat, `<u>` one of ours. */
  log(html: string): void {
    const line = h('div', {}, h('span', { class: 't' }, this.stamp())), s = h('span'); s.innerHTML = html; line.append(s);
    this.logEl.prepend(line); while (this.logEl.childElementCount > 60) this.logEl.lastElementChild!.remove();
    this.foot.replaceChildren(line.cloneNode(true));
  }
  private name(t: Tower): string { return `<u>${tierName(t.kind, t.path)}</u>`; }
  record(e: SimEvent): void {
    switch (e.type) {
      case 'place': this.log(`${this.name(e.tower)} online at ${String.fromCharCode(65 + e.tower.cx)}${e.tower.cy + 1}`); break;
      case 'upgrade': this.log(`Upgraded to ${this.name(e.tower)}`); break;
      case 'waveStart': this.log(`Wave ${e.wave + 1} inbound`); break;
      case 'waveClear': this.flushPurged(); this.log(`Wave ${e.wave + 1} cleared, +${e.bonus} bits`); break;
      case 'kill': this.purged.n++; this.purged.at = this.sim.time; if (e.m.kind === 'trojan') this.log('<b>Trojan</b> cracked, payload loose'); break;
      case 'expose': this.log(e.by ? `${this.name(e.by)} exposed a <b>Trojan</b>` : '<b>Trojan</b> activated on the route'); break;
      case 'leak': this.log(`<b>${MALWARE[e.m.kind].name}</b> reached the Core${e.stole ? `, ${e.stole} bits stolen` : ''}`); break;
      case 'timeout': this.log('A packet timed out, its bits are lost'); break;
      case 'repair': this.log(`Core repaired, +${e.amount} integrity`); break;
    }
  }
  private flushPurged(): void { if (this.purged.n) this.log(`${this.purged.n} hostiles purged`); this.purged.n = 0; }

  /* --------------------------------------------------------------- update */

  update(sim: Sim, dt: number): void {
    if (this.shown !== sim.bits) { // bits roll toward the real value instead of jumping
      const d = sim.bits - this.shown, q = Math.sign(d) * Math.max(1, Math.abs(d) * Math.min(1, dt * 12));
      this.shown = Math.abs(q) >= Math.abs(d) ? sim.bits : Math.round(this.shown + q);
      this.bitsVal.textContent = String(this.shown);
    }
    const L = this.last;
    if (sim.integrity !== L.integ) {
      if (L.integ > sim.integrity) this.pulse(this.integBox, 'hit');
      L.integ = sim.integrity;
      const f = sim.integrity / sim.maxIntegrity;
      this.integVal.innerHTML = `${sim.integrity}<small>/${sim.maxIntegrity}</small>`;
      this.integBar.style.width = `${f * 100}%`; this.console.classList.toggle('low', f <= 0.35);
    }
    const rp = sim.canRepair() ? `${sim.repairCost()}|${sim.repairCost() > sim.bits}` : '';
    if (rp !== L.repair) { L.repair = rp; this.repairBtn.classList.toggle('hidden', !rp); this.repairCost.textContent = String(sim.repairCost()); this.repairBtn.classList.toggle('poor', sim.repairCost() > sim.bits); }
    for (const [kind, el] of this.cards) el.classList.toggle('poor', TOWERS[kind].cost > sim.bits);
    const lk = `${sim.delivered}|${sim.timedOut}`;
    if (lk !== L.link) { L.link = lk; this.link.innerHTML = `<span class="lbl">Packets</span><b>${sim.delivered}</b><small>delivered</small>${sim.timedOut ? `<i>${sim.timedOut} lost</i>` : ''}`; }
    if (this.chipsFor !== sim.waveIndex) this.preview(sim);

    const st = sim.result ? 'done' : sim.canStartWave() ? (sim.buildPhase ? `start${sim.waveIndex}` : `early${sim.earlyBonus()}`) : sim.waveIndex < sim.waveCount ? 'incoming' : 'final';
    if (st !== L.state) {
      L.state = st; const g = this.go; g.className = 'btn go'; g.disabled = false; this.goS.textContent = '';
      if (st.startsWith('start')) { g.classList.add('primary'); this.goT.textContent = `Start wave ${sim.waveIndex + 1}`; if (!isTouch()) this.goS.textContent = 'Space'; }
      else if (st.startsWith('early')) { g.classList.add('primary'); this.goT.textContent = 'Call next early'; this.goS.textContent = `+${sim.earlyBonus()}`; }
      else { g.disabled = true; this.goT.textContent = st === 'incoming' ? 'Traffic inbound' : st === 'final' ? 'Final wave' : 'Session closed'; }
    }
    this.goF.style.width = st === 'incoming' ? `${(1 - sim.spawnProgress()) * 100}%` : '0%';
  }

  private preview(sim: Sim): void {
    this.chipsFor = sim.waveIndex;
    this.wave.innerHTML = `<span class="lbl">Wave</span><b>${sim.waveIndex}</b><em>/${sim.waveCount}</em>`;
    this.next.innerHTML = '';
    if (sim.waveIndex >= sim.waveCount) { this.next.append(h('span', { class: 'lbl' }, 'Hold the line')); return; }
    const w = sim.level.waves[sim.waveIndex], n = new Map<MalwareKind, number>();
    for (const g of w.groups) n.set(g.type, (n.get(g.type) ?? 0) + g.count);
    this.next.append(h('span', { class: 'lbl' }, 'Next'));
    for (const [k, c] of n) this.next.append(this.chip(k, c, this.isNew(sim, k)));
    if (w.friendly) this.next.append(this.chip('packet', w.friendly, false));
  }
  private chip(k: MalwareKind, n: number, fresh: boolean): HTMLElement {
    return h('button', { class: `chip raised${k === 'packet' ? ' ours' : ''}${fresh ? ' new' : ''}`, title: MALWARE[k].name, onclick: () => this.showBrief(k, false) }, img(this.hooks.icon(k), 22), String(n), fresh ? h('i', {}, 'New') : null);
  }
  private isNew(sim: Sim, kind: MalwareKind): boolean { for (let w = 0; w < sim.waveIndex; w++) if (sim.level.waves[w].groups.some((g) => g.type === kind)) return false; return true; }
  /** Kinds in the next wave that haven't appeared earlier on this map. */
  newThreats(sim: Sim): MalwareKind[] { return sim.waveIndex >= sim.waveCount ? [] : [...new Set(sim.level.waves[sim.waveIndex].groups.map((g) => g.type))].filter((k) => this.isNew(sim, k)); }

  /* ------------------------------------------------------------- messages */

  private briefTimer = 0;
  showBrief(kind: MalwareKind, auto: boolean): void {
    const d = MALWARE[kind], ours = kind === 'packet';
    this.briefEl.replaceChildren(img(this.hooks.icon(kind), 56), h('div', { class: 'b-body' }, h('span', { class: `lbl${ours ? '' : ' hot'}` }, ours ? 'Your traffic' : auto ? 'New threat' : 'Threat intel'), h('b', {}, d.name), h('p', {}, d.blurb), h('p', { class: 'ans' }, COUNTER[kind])), h('button', { class: 'x', 'aria-label': 'Dismiss', onclick: () => this.hideBrief() }, '×'));
    this.briefEl.className = 'brief raised'; void this.briefEl.offsetWidth; this.briefEl.classList.add('in');
    clearTimeout(this.briefTimer); this.briefTimer = window.setTimeout(() => this.hideBrief(), 10000);
  }
  hideBrief(): void { this.briefEl.classList.add('hidden'); }
  banner(title: string, sub: string, tone: 'wave' | 'clear' | 'bad' | 'tip' = 'wave'): void { this.bannerEl.replaceChildren(h('div', { class: `bn raised ${tone}` }, h('b', {}, title), sub ? h('span', {}, sub) : null)); }
  /** Points a hint at an element. Null hides it. */
  coach(text: string | null, target?: HTMLElement): void {
    if (!text || !target) { this.coachEl.classList.add('hidden'); return; }
    const r = target.getBoundingClientRect(); this.coachEl.className = 'coach raised'; this.coachEl.textContent = text;
    this.coachEl.style.right = `${window.innerWidth - r.left + 12}px`; this.coachEl.style.top = `${r.top + r.height / 2}px`;
  }
  get goButton(): HTMLElement { return this.go; }
  dispose(): void { clearTimeout(this.briefTimer); document.body.classList.remove('frozen'); this.root.innerHTML = ''; }
}

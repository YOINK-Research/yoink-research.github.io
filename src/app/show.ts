import * as THREE from 'three';
import Lenis from 'lenis';
import type { Content } from './data';
import { Sound } from '../audio/Sound';
import { Stage, type Frame, type TierName } from '../stage/Stage';
import type { Act } from '../stage/acts/Act';
import { Acquisition } from '../stage/acts/Acquisition';
import { Manifesto } from '../stage/acts/Manifesto';
import { LABELS, Y1, Y1_BEATS } from '../stage/acts/Y1';
import { Numbers, NUMBERS } from '../stage/acts/Numbers';
import { LEDGER, type ActId } from '../stage/timing';
import { Ledger } from '../stage/acts/Ledger';
import { Supply, SUPPLY, linePosition } from '../stage/acts/Supply';
import { Desk, DESK } from '../stage/acts/Desk';
import { CardModel } from '../stage/card/Card';
import { clamp, damp, easeIn, easeOut, inv, smooth, span } from '../stage/util';

/** Reduced motion: the same pictures, held. Scrolling cuts between them. */
const STILLS: Partial<Record<ActId | 'intro', number[]>> = {
  manifesto: [0, 0.17, 0.5, 0.93],
  y1: [0.095, 0.17, 0.385, 0.435, 0.485, 0.535, 0.585, 0.635, 0.86, 0.985],
  numbers: [0.1, 0.33, 0.565, 0.8],
  supply: [0.03, 0.12, 0.18, 0.24, 0.297, 0.356, 0.414, 0.472, 0.595, 0.64, 0.7, 0.75, 0.8, 0.845, 0.885, 0.92, 0.98],
  ending: [0.2, 0.76, 0.76, 0.9],
};

/** Moments that between them touch every material. */
const WARM = { y1: [0.02, 0.07, 0.2, 0.5, 0.86], numbers: [0.12, 0.5], ledger: [0.5], supply: [0.05, 0.3, 0.615, 0.75], ending: [0.18, 0.5, 0.75] };

type Phase = 'loading' | 'idle' | 'hold' | 'snap' | 'slam' | 'dark' | 'run';
const T_SLAM = 1.12;
const T_DARK = 2.02;
const T_RUN = 2.44;
const HOLD = 1.5;

const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T & HTMLElement>(s)!;
const $$ = <T extends Element = HTMLElement>(s: string) => Array.from(document.querySelectorAll<T & HTMLElement>(s));

export class Show {
  stage: Stage;
  sound = new Sound();
  reduced: boolean;
  private lenis!: Lenis;
  private phase: Phase = 'loading';
  private h = 0;
  private holding = false;
  private snapAt = 0;
  private litAt = 0;
  private t0 = performance.now();
  private last = performance.now();
  private raf = 0;
  private mx = 0; private my = 0; private tx = 0; private ty = 0;
  private coarse = matchMedia('(pointer: coarse)').matches;
  private intro!: Acquisition;
  private acts = {} as Record<Exclude<ActId, 'research' | 'coda'>, Act>;
  private secs: { id: ActId; el: HTMLElement; top: number; height: number }[] = [];
  private prev = { id: '' as string, p: 0, y: 0 };
  private vel = 0;
  private frozenTime = 0;
  private glyphs: { el: HTMLElement; d: number; k: number; r: number }[] = [];
  private drag: { s0: number; k0: number; dir: boolean; last: number } | null = null;
  private peelV = 0;
  private auto = 0;
  private max = 1;
  private runAt = 0;
  private beltV = 0;
  private seq = -1;
  private seated = false;
  private lifecycle = new AbortController();
  private compiling = new Set<Promise<unknown>>();
  private get dead() { return this.lifecycle.signal.aborted; }
  private seek: { id: ActId; p: number } | null = null;

  constructor(canvas: HTMLCanvasElement, private content: Content, private onPhase: (p: Phase) => void, private onLost: () => void, private tapToStart = false) {
    const q = new URLSearchParams(location.search);
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || q.has('still');
    this.stage = new Stage(canvas, (q.get('tier') as TierName) ?? (tapToStart ? 'low' : undefined));
    if (q.has('fixed')) this.stage.adaptive = false;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.destroy();
      onLost();
    }, { signal: this.lifecycle.signal });
  }

  // ------------------------------------------------------------------------------------------------ start

  async start() {
    const s = this.stage;
    s.resize(...this.size());
    const tl = new THREE.TextureLoader();
    const tex = (u: string) => tl.loadAsync(new URL(u, document.baseURI).href);
    const model = CardModel.load(new URL(this.content.product.model, document.baseURI).href, this.lifecycle.signal);
    const [sdf] = await Promise.all([tex('tex/our-rules.webp'), model]);
    if (this.dead) return;
    sdf.anisotropy = 8;
    sdf.colorSpace = THREE.NoColorSpace;
    this.intro = new Acquisition(model);
    const man = new Manifesto(sdf);
    this.acts.manifesto = man;
    await Promise.all([this.intro.load(s), man.load(s)]); // both bakes happen in the dark
    if (this.dead) return;
    this.acts.y1 = new Y1(model, man, tex('tex/board.webp'));
    this.acts.numbers = new Numbers();
    this.acts.ledger = new Ledger(Promise.resolve(this.content.receipt), tex('tex/paper.webp'));
    this.acts.supply = new Supply();
    this.acts.ending = new Desk(model, this.intro);

    history.scrollRestoration = 'manual';
    this.lenis = new Lenis({ lerp: this.reduced ? 1 : 0.105, wheelMultiplier: 0.95, smoothWheel: !this.reduced, autoRaf: false });
    this.measure();
    this.bind();
    const jump = /^#(y1|research|numbers|supply)$/.exec(location.hash)?.[1] as ActId | undefined;
    this.raf = requestAnimationFrame(this.tick);
    if (jump === 'research') { this.run(); this.goto(jump, true); void this.loadRest(); } // text does not wait for pictures
    else if (jump) { await this.loadRest(); if (this.dead) return; this.run(); this.goto(jump, true); }
    else { this.lenis.stop(); this.setPhase('idle'); this.litAt = performance.now(); void this.loadRest(); }
  }

  /** The rest arrives while the card is on stage, one act per breath. */
  private async loadRest() {
    const s = this.stage;
    for (const id of ['y1', 'numbers', 'ledger', 'supply', 'ending'] as const) {
      if (this.dead) return;
      const a = this.acts[id];
      try { await a.load(s); if (this.dead) return; await this.warm(id); } catch (e) { console.warn(`act ${id} failed to load`, e); continue; }
      await new Promise((r) => setTimeout(r, 60));
    }
  }

  /** Compiles shaders and uploads textures off screen, one picture per frame, so that no act stutters on its first entrance. */
  private async warm(id: keyof typeof WARM) {
    const s = this.stage;
    const a = this.acts[id] as Act & { scene?: THREE.Scene; cam?: THREE.Camera };
    const next = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
    if (a.scene && a.cam) {
      const compile = s.renderer.compileAsync(a.scene, a.cam).catch(() => undefined);
      this.compiling.add(compile);
      void compile.then(() => this.compiling.delete(compile));
      await Promise.race([compile, new Promise((r) => setTimeout(r, 4000))]);
    }
    for (const p of WARM[id]) {
      await next();
      if (this.dead || (this.phase === 'run' && this.prev.id === id)) return; // already on stage
      a.update(this.frame(p, 1, 0.016), s);
      a.render(s);
      s.resetLook();
    }
  }

  /** On phones the address bar comes and goes. The stage is as tall as the window ever gets, so it never has to be rebuilt mid-scroll. */
  private size(): [number, number] {
    const h = this.coarse ? $('#tall').offsetHeight : innerHeight;
    this.stage.canvas.style.height = `${h}px`;
    return [innerWidth, h];
  }

  private setPhase(p: Phase) {
    this.phase = p;
    document.documentElement.dataset.phase = p;
    this.onPhase(p);
  }

  measure = () => {
    this.secs = $$('[data-act]').map((el) => ({ id: el.dataset.act as ActId, el, top: 0, height: 0 }));
    for (const s of this.secs) { const r = s.el.getBoundingClientRect(); s.top = r.top + scrollY; s.height = r.height; }
    this.max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    this.lenis?.resize();
  };

  // ------------------------------------------------------------------------------------------------ input

  private bind() {
    const { signal } = this.lifecycle;
    addEventListener('resize', this.onResize, { signal });
    addEventListener('pointermove', (e) => { if (e.pointerType === 'touch' && !this.holding) return; this.tx = (e.clientX / innerWidth) * 2 - 1; this.ty = 1 - (e.clientY / innerHeight) * 2; }, { passive: true, signal });
    const pad = $('#hold');
    pad.addEventListener('contextmenu', (e) => e.preventDefault());
    if (!this.tapToStart) {
      pad.addEventListener('pointerdown', (e) => { if (e.button) return; try { pad.setPointerCapture(e.pointerId); } catch { /* synthetic */ } this.press(); });
      for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(k, () => this.release());
    }
    addEventListener('keydown', (e) => {
      if (this.phase === 'run' || e.repeat) { if (this.phase !== 'run' && (e.key === ' ' || e.key === 'Enter')) e.preventDefault(); return; }
      if ((e.key === ' ' || e.key === 'Enter') && !(document.activeElement as HTMLElement)?.matches('#skip, #sound, a')) { e.preventDefault(); this.press(); }
      if (e.key === 'Escape') this.skip();
    }, { signal });
    addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') this.release(); }, { signal });
    addEventListener('blur', () => this.release(), { signal });
    this.bindSticker();
  }

  private onResize = () => {
    const [w, h] = this.size();
    if (w !== this.stage.w || h !== this.stage.h) this.stage.resize(w, h);
    this.measure();
  };

  press() {
    if (this.phase !== 'idle') return;
    this.holding = !this.tapToStart;
    this.setPhase('hold');
    if (this.reduced) this.snap();
  }
  private release() {
    if (!this.holding) return;
    this.holding = false;
    if (this.phase === 'hold') this.setPhase('idle');
  }

  private snap() {
    this.setPhase('snap');
    this.snapAt = performance.now();
    this.holding = false;
    this.sound.snap();
    const W = innerWidth;
    const H = innerHeight;
    const up = W / H < 0.8;
    this.glyphs = $$('#intro .ch').map((el, i) => {
      const r = el.getBoundingClientRect();
      const near = up ? 1 - (r.top + r.height / 2) / H : (r.left + r.width / 2) / W;
      return { el, d: (1 - near) * 0.17 + ((i * 37) % 11) * 0.0016, k: 0.82 + ((i * 53) % 17) / 40, r: (((i * 29) % 13) - 6) * 26 };
    });
  }

  skip() {
    if (this.phase === 'run' || this.phase === 'loading') return;
    this.run();
  }

  private run() {
    this.setPhase('run');
    this.runAt = performance.now();
    document.documentElement.classList.remove('locked');
    this.measure();
    this.lenis.start();
    this.lenis.scrollTo(0, { immediate: true, force: true });
  }

  goto(id: ActId, immediate = false) {
    const s = this.secs.find((x) => x.id === id);
    if (!s) return;
    if (this.phase !== 'run') this.run();
    const off = id === 'y1' ? s.height * 0.135 : id === 'research' ? 1 : 2;
    // long jumps are cuts, not flights
    this.lenis.scrollTo(s.top + off, { immediate: true, force: true });
    void immediate;
  }

  toggleSound() { return this.sound.toggle(); }

  /** Every act is loaded and warm. */
  get ready() { return (Object.keys(WARM) as (keyof typeof WARM)[]).every((k) => this.acts[k]?.ready); }

  /** Scrolls the whole film at a constant pace. */
  play(seconds: number, done?: () => void) {
    this.lenis.scrollTo(document.documentElement.scrollHeight - innerHeight, { duration: seconds, easing: (t: number) => t, force: true, onComplete: () => done?.() });
  }

  // ------------------------------------------------------------------------------------------------ sticker

  private bindSticker() {
    const b = $('#peel');
    const y1 = () => this.acts.y1 as Y1;
    b.addEventListener('pointerdown', (e) => {
      const a = y1();
      const q = a.pointerOnSticker(e.clientX, e.clientY, { w: this.stage.w, h: this.stage.h });
      if (!q) return;
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      this.drag = { s0: 0, k0: a.peel.user, dir: a.peel.user > 0.02, last: performance.now() };
      this.drag.s0 = -1;
      (this.drag as unknown as { q0: [number, number] }).q0 = q;
      b.classList.add('grab');
    });
    b.addEventListener('pointermove', (e) => {
      const d = this.drag as (NonNullable<Show['drag']> & { q0: [number, number] }) | null;
      if (!d) return;
      const a = y1();
      const q = a.pointerOnSticker(e.clientX, e.clientY, { w: this.stage.w, h: this.stage.h });
      if (!q) return;
      const dx = q[0] - d.q0[0];
      const dy = q[1] - d.q0[1];
      if (!d.dir) { if (Math.hypot(dx, dy) < 0.018) return; a.sticker.direction(dx, dy); d.dir = true; }
      const u = a.sticker.u;
      const c = u.uCorner.value as THREE.Vector2;
      const v = u.uDir.value as THREE.Vector2;
      const s = (q[0] - c.x) * v.x + (q[1] - c.y) * v.y;
      // adhesive lets go in small steps
      const k = clamp(a.sticker.follow(s), 0, 1.02);
      const step = 0.012;
      const next = Math.max(a.peel.user, Math.floor(k / step) * step);
      this.peelV += Math.max(0, next - a.peel.user) * 14;
      a.peel.user = next;
      if (next >= 0.93) this.tear();
    });
    const end = () => {
      if (this.drag && y1().peel.user > (innerWidth < 700 ? 0.32 : 0.6) && !y1().peel.off) this.auto = performance.now() - 900 * y1().peel.user; // past the point of return
      this.drag = null;
      b.classList.remove('grab');
    };
    b.addEventListener('pointerup', end);
    b.addEventListener('pointercancel', end);
    b.addEventListener('click', (e) => { if ((e as PointerEvent).detail === 0) this.auto = performance.now(); }); // keyboard or assistive tech
  }

  private tear() {
    const a = this.acts.y1 as Y1;
    if (a.peel.off) return;
    a.peel.off = true;
    a.peel.offT = 0;
    this.drag = null;
    this.sound.burstTear();
    $('#say').textContent = 'The sticker comes off. Engraved underneath: MINE.';
  }

  // ------------------------------------------------------------------------------------------------ frame

  /** Test hook: hold one act at one progress. */
  hold(id: ActId, p: number) { this.seek = { id, p }; }

  private tick = (now: number) => {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.tick);
    const ms = now - this.last;
    const dt = Math.min(0.05, ms / 1000);
    this.last = now;
    const time = (now - this.t0) / 1000;
    if (this.coarse || this.reduced) { this.tx = this.reduced ? 0 : Math.sin(time * 0.37) * 0.55; this.ty = this.reduced ? 0 : Math.sin(time * 0.29 + 1) * 0.35; }
    this.mx = damp(this.mx, this.tx, 5.5, dt);
    this.my = damp(this.my, this.ty, 5.5, dt);
    try {
      if (this.phase === 'run') this.film(now, time, dt);
      else this.prologue(now, time, Math.min(0.2, ms / 1000));
      this.stage.measure(ms, dt);
    } catch (e) {
      console.warn('stage failed', e);
      this.destroy();
      this.onLost();
    }
  };

  private frame(p: number, time: number, dt: number, vel = 0): Frame {
    const w = this.stage.w;
    const h = this.stage.h;
    return { p, time, dt, vel, mx: this.mx, my: this.my, w, h, aspect: w / h, portrait: w / h < 0.8 };
  }

  private prologue(now: number, time: number, dt: number) {
    const s = this.stage;
    if (!this.intro?.ready) return;
    const st = this.intro.state;
    if (this.phase === 'hold') this.h = Math.min(1, this.h + dt / HOLD);
    else if (this.phase === 'idle') this.h = Math.max(0, this.h - dt * (3.2 + this.h * 3));
    if (this.phase === 'hold' && this.h >= 1) this.snap();
    const t = this.snapAt ? (now - this.snapAt) / 1000 : -1;
    st.h = this.snapAt ? 1 : this.h;
    st.t = t;
    // tube light: two false starts, then steady
    const l = this.litAt ? (now - this.litAt) / 1000 : 0;
    st.on = this.reduced ? 1 : l < 0.35 ? 0 : l < 0.4 ? 0.5 : l < 0.52 ? 0.04 : l < 0.56 ? 0.8 : l < 0.74 ? 0.1 : easeOut(inv(0.74, 1.5, l), 3);
    if (t < 0 || t < T_SLAM) {
      s.resetLook();
      this.intro.update(this.frame(0, time, dt), s);
      this.intro.render(s);
      s.end(time);
    }
    this.prologueUI(t, time);
    this.sound.frame({ room: st.on * 0.7, tension: t < 0 ? this.h : 0, belt: 0, beltDir: 1, peel: 0 });
    if (t >= T_SLAM && this.phase === 'snap') { this.setPhase('slam'); this.sound.slam(); }
    if (t >= T_DARK && this.phase === 'slam') this.setPhase('dark');
    if (t >= T_RUN && this.phase === 'dark') { if (this.acts.manifesto.ready) { this.sound.cut(); this.run(); } }
  }

  private prologueUI(t: number, time: number) {
    const W = innerWidth;
    const H = innerHeight;
    const up = W / H < 0.8;
    const h = this.h;
    const line = $<SVGPathElement>('#tether');
    const word = $('#holdword');
    if (t < 0) {
      // interface leans into the pull; the word is stretched, not scaled
      const lean = h * h;
      for (const el of $$('#intro .lean')) el.style.transform = up ? `translateY(${-lean * 10}px) skewY(${-lean * 2}deg)` : `translateX(${lean * 14}px) skewX(${-lean * 9}deg)`;
      word.style.fontStretch = `${100 + 51 * smooth(h)}%`;
      word.style.letterSpacing = `${0.02 * lean}em`;
      // the line: slack, then not
      const a = this.intro.hook;
      const reach = smooth(inv(0, 0.07, h));
      if (h > 0.001) {
        const ex = up ? a.x + W * 0.05 : W + 20;
        const ey = up ? -20 : a.y - H * 0.055;
        const bx = ex + (a.x - ex) * reach;
        const by = ey + (a.y - ey) * reach;
        const sag = (1 - easeOut(h, 2.2)) * (up ? W * 0.16 : H * 0.13);
        const hum = Math.sin(time * 190) * 3.2 * h * h * h * (0.4 + 0.6 * Math.sin(time * 31) ** 2);
        const cx = (bx + ex) / 2 + (up ? sag + hum : 0);
        const cy = (by + ey) / 2 + (up ? 0 : sag + hum);
        line.setAttribute('d', `M${bx.toFixed(1)} ${by.toFixed(1)}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${ex} ${ey.toFixed(1)}`);
        line.style.strokeWidth = String(1.1 + h * 0.7);
        line.style.opacity = '1';
      } else line.style.opacity = '0';
      return;
    }
    line.style.opacity = '0';
    if (t < 0.8) {
      for (const g of this.glyphs) {
        const u = t - g.d;
        if (u <= 0) continue;
        const a = 0.5 * 15000 * g.k * u * u;
        const w = Math.sin(u * 40) * 16 * Math.exp(-u * 5);
        const x = up ? w : a;
        const y = up ? -a : -a * 0.10 + w;
        g.el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) rotate(${(g.r * u * 4).toFixed(1)}deg)`;
      }
    }
    const slam = $('#yoink');
    if (t >= T_SLAM && t < T_DARK) {
      const u = (t - T_SLAM) / 0.115;
      const k = this.reduced ? 1 : u < 1 ? 1.42 - 0.44 * easeIn(u, 2.2) : 1 - 0.02 * Math.exp(-(u - 1) * 1.5) * Math.cos((u - 1) * 3.4);
      const sh = this.reduced ? 0 : u > 1 ? Math.exp(-(u - 1) * 0.62) : 0;
      slam.style.transform = `translate3d(${(Math.sin(t * 171) * 13 * sh).toFixed(1)}px,${(Math.cos(t * 143) * 17 * sh).toFixed(1)}px,0) scale(${k.toFixed(4)})`;
    }
  }

  private film(now: number, time: number, dt: number) {
    const s = this.stage;
    this.lenis.raf(now);
    const y = this.lenis.animatedScroll;
    const vh = innerHeight;

    // which act, how far
    let cur = this.secs[0];
    for (const c of this.secs) if (y >= c.top - 0.5) cur = c;
    let p = clamp((y - cur.top) / Math.max(1, cur.height));
    if (this.seek) { cur = this.secs.find((x) => x.id === this.seek!.id)!; p = this.seek.p; }
    const id = cur.id;
    const doc = document.documentElement;
    if (this.prev.id !== id) this.onAct(id);
    // while the index is still leaving the window, it is still the index
    const shown = id === 'ending' && p * cur.height < vh * 0.92 ? 'research' : id;
    if (doc.dataset.act !== shown) doc.dataset.act = shown;
    const same = this.prev.id === id;
    const raw = same && dt > 0 ? (p - this.prev.p) / dt : 0;
    this.vel = damp(this.vel, raw, 16, dt);
    this.prev = { id, p, y };

    // research covers the stage; once it fills the window there is nothing to draw
    const research = this.secs.find((x) => x.id === 'research')!;
    const rOn = id === 'research' || (id === 'ending' && y < research.top + research.height);
    research.el.classList.toggle('on', rOn);
    const hidden = (id === 'research' && y + vh <= research.top + research.height) || id === 'coda' && y >= cur.top + 1;

    if (id !== 'research' && id !== 'coda' && !hidden) {
      const act = this.acts[id];
      const st = STILLS[id];
      const q = this.reduced && st ? st[Math.min(st.length - 1, Math.floor(p * st.length))] : p;
      const frozen = id === 'numbers' && q >= NUMBERS.freeze;
      if (!frozen) this.frozenTime = time;
      if (act.ready) {
        s.resetLook();
        const f = this.frame(q, this.reduced ? 1 : this.frozenTime, dt, this.reduced ? 0 : this.vel);
        if (id === 'y1') this.peelTick(dt, now);
        act.update(f, s);
        act.render(s);
        s.end(frozen ? this.frozenTime : time);
      }
      this.ui(id, q, p * cur.height, vh);
    } else if (id === 'research') { this.theme(false); doc.classList.add('strip', 'branded'); doc.classList.remove('mute'); }
    else if (id === 'coda') { this.theme(true); doc.classList.add('mute'); }

    // position marker; at the very top it dips now and then, the only hint that there is a below
    const rest = (now - this.runAt) / 1000 - 2.4;
    const dip = y < 4 && rest > 0 && !this.reduced ? Math.sin(Math.PI * easeOut(clamp((rest % 3.4) / 0.95), 1.8)) * 26 : 0;
    $('#prog').style.transform = `translate3d(0,${((y / this.max) * (vh - 40) + dip).toFixed(1)}px,0)`;

    const lp = id === 'supply' ? linePosition(p) : null;
    const bv = lp ? (lp.dir < 0 ? 1 : p > SUPPLY.start && p < SUPPLY.halt ? 0.35 + Math.min(1, Math.abs(this.vel) * 5) : 0) : 0;
    this.beltV = damp(this.beltV, p > SUPPLY.startLife ? 0 : bv, id === 'supply' && p >= SUPPLY.halt && p < SUPPLY.turn ? 60 : 6, dt);
    this.peelV = damp(this.peelV, 0, 12, dt);
    const silent = id === 'numbers' && p >= NUMBERS.freeze;
    this.sound.frame({ room: silent || id === 'ledger' || id === 'research' ? 0 : id === 'numbers' ? 1.6 + Math.abs(this.vel) * 8 : 0.8, tension: 0, belt: this.beltV, beltDir: lp?.dir ?? 1, peel: this.peelV });
  }

  private peelTick(dt: number, now: number) {
    const a = this.acts.y1 as Y1;
    if (this.auto) {
      const u = (now - this.auto) / 900;
      a.peel.user = Math.max(a.peel.user, smooth(clamp(u)));
      this.peelV = Math.max(this.peelV, 0.3);
      if (u >= 1) { this.auto = 0; this.tear(); }
    }
    if (a.peel.off) a.peel.offT += dt;
    else if (!this.drag && a.peel.user > 0 && a.peel.user < 0.9) a.peel.user = Math.max(0.06, a.peel.user - dt * 0.05); // it tries to lie back down
  }

  private onAct(id: ActId) {
    this.seq = -1;
    for (const el of $$('[data-ui]')) el.classList.toggle('on', el.dataset.ui === id);
    if (this.phase === 'run' && (id === 'ledger' || id === 'research')) this.sound.cut();
  }

  private theme(dark: boolean) { document.documentElement.classList.toggle('paper', !dark); }

  private show(el: HTMLElement | null, on: boolean) { if (el && el.classList.contains('on') !== on) el.classList.toggle('on', on); }

  // ------------------------------------------------------------------------------------------------ page layer

  private ui(id: ActId, p: number, px: number, vh: number) {
    const nav = document.documentElement;
    const W = innerWidth;
    const H = innerHeight;
    const portrait = W / H < 0.8;
    // the brand does not introduce itself until there is something to put it on
    nav.classList.toggle('branded', !(id === 'manifesto' || (id === 'y1' && p < Y1_BEATS.nav)));
    if (id === 'manifesto') this.theme(true);

    if (id === 'y1') {
      this.theme(true);
      const seated = p > 0.09;
      if (seated && !this.seated && p < 0.12) this.sound.seat();
      this.seated = seated;
      const a = this.acts.y1 as Y1;
      if (!a.ready) return;
      let on = -1;
      LABELS.forEach((l, i) => { if (a.anchors[l].on > 0.01) on = i; });
      LABELS.forEach((l, i) => this.show($(`#lb-${l}`), i === on));
      this.show($('#concept'), p > Y1_BEATS.open + 0.03 && p < Y1_BEATS.close - 0.03);
      const ln = $<SVGPolylineElement>('#leader');
      const spec = $('#spec');
      const box = a.stickerBox;
      const specOn = p > Y1_BEATS.back && p < Y1_BEATS.auto + 0.02;
      this.show(spec, specOn);
      if (on >= 0) {
        if (on !== this.seq) { this.seq = on; this.sound.tick(); }
        const k = a.anchors[LABELS[on]];
        const r = $(`#lb-${LABELS[on]}`).getBoundingClientRect();
        const u = easeOut(k.on, 2);
        const ex = portrait ? r.left : r.left - 14;
        const ey = portrait ? r.top - 12 : r.top + 11;
        const mx = portrait ? k.x : Math.max(k.x + 20, ex - Math.max(36, Math.abs(ey - k.y) * 0.55));
        const my = portrait ? ey - Math.max(0, Math.abs(k.x - ex) * 0.0) : ey;
        const pts = portrait ? [[k.x, k.y], [k.x, my], [ex, ey]] : [[k.x, k.y], [mx, ey], [ex, ey]];
        this.leader(ln, pts, u);
        $('#pin').setAttribute('transform', `translate(${k.x.toFixed(1)} ${k.y.toFixed(1)})`);
        $('#pin').style.opacity = '1';
      } else if (specOn && box.on) {
        const r = spec.firstElementChild!.getBoundingClientRect();
        const tx = Math.max(box.x + box.w * 0.02, r.right + 44);
        const ty = box.y + box.h;
        this.leader(ln, [[tx, ty], [tx, r.top + 10], [r.right + 14, r.top + 10]], span(p, Y1_BEATS.back, Y1_BEATS.back + 0.012));
        $('#pin').setAttribute('transform', `translate(${tx.toFixed(1)} ${ty.toFixed(1)})`);
        $('#pin').style.opacity = '1';
      } else { ln.style.opacity = '0'; $('#pin').style.opacity = '0'; }
      const b = $('#peel') as HTMLButtonElement;
      this.show(b, box.on);
      b.tabIndex = box.on ? 0 : -1;
      if (box.on) { b.style.transform = `translate(${box.x.toFixed(1)}px,${box.y.toFixed(1)}px)`; b.style.width = `${box.w.toFixed(1)}px`; b.style.height = `${box.h.toFixed(1)}px`; }
    }

    if (id === 'numbers') {
      this.theme(true);
      const c = Numbers.caption(p);
      $$('#units > *').forEach((el, i) => this.show(el, c.on && i === c.i));
      this.show($('#foot'), p > 0.03 && p < NUMBERS.freeze - 0.03);
      if (p >= NUMBERS.freeze && this.seq !== 9) { this.seq = 9; }
    }
    nav.classList.toggle('mute', (id === 'numbers' && p > NUMBERS.freeze) || (id === 'ending' && p >= DESK.black));
    nav.classList.toggle('strip', portrait || id === 'supply' || (id === 'ending' && px < vh * 0.92));

    if (id === 'ledger') {
      this.theme(false);
      const s = p * LEDGER.vh;
      const up = Math.max(0, s - LEDGER.hold) * vh;
      $('#price').style.transform = `translate3d(0,${-up}px,0)`;
      const a = this.acts.ledger as Ledger;
      const r = a.rect;
      const cap = $('#plaque');
      cap.style.transform = portrait ? `translate3d(${r.x}px,${r.y + r.h + 22}px,0)` : `translate3d(${r.x + r.w + Math.max(28, W * 0.035)}px,${r.y + r.h}px,0) translateY(-100%)`;
    }

    if (id === 'supply') {
      const S = SUPPLY;
      const dark = p >= S.turn;
      this.theme(dark);
      const title = $('#scm');
      const out = easeIn(inv(S.title - 0.022, S.start - 0.012, p), 2);
      title.style.transform = portrait ? `translate3d(0,${-out * H * 1.1}px,0)` : `translate3d(${-out * W * 1.15}px,0,0)`;
      this.show(title, p < S.start);
      const life = $('#life');
      const endOn = p >= S.end && p < S.turn;
      const startOn = p >= S.startLife && p < S.copy;
      this.show(life, endOn || startOn);
      life.classList.toggle('start', startOn);
      const strike = inv(S.strike0, S.strike1, p);
      $('#strike').style.setProperty('--k', strike.toFixed(4));
      this.show($('#budget'), p >= S.copy);
      const n = endOn ? 1 : startOn ? 2 : p >= S.copy ? 3 : dark ? 4 : 0;
      if (n !== this.seq) { if (n === 1 || n === 2) this.sound.slam(); else if (n === 4) this.sound.cut(); this.seq = n; }
    }

    if (id === 'ending') {
      const covered = px < vh * 0.92;
      this.theme(!covered);
      this.show($('#four'), p > DESK.still + 0.012 && p < DESK.black);
    }
  }

  private leader(el: SVGPolylineElement, pts: number[][], u: number) {
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    el.setAttribute('points', pts.map((q) => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(' '));
    el.style.strokeDasharray = `${len} ${len}`;
    el.style.strokeDashoffset = String(len * (1 - u));
    el.style.opacity = '1';
  }

  destroy() {
    if (this.dead) return;
    this.lifecycle.abort();
    cancelAnimationFrame(this.raf);
    this.lenis?.destroy();
    this.sound.destroy();
    // Three's compileAsync polls renderer properties even after a context loss.
    void Promise.allSettled(this.compiling).then(() => this.stage.renderer.dispose());
  }
}

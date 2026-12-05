// PixiJS board renderer.
//
// Draws every DOM element carrying a `data-pixi` model (see model.ts) as an
// animated card on a full-viewport canvas laid over the duel screen. Each
// frame it reads where React laid the card out and springs the Pixi card
// toward that spot, so layout changes, zone moves, taps and attacks animate.
//
// Boundary: presentation only. Reads the DOM, never GameState. Dispatches
// nothing. Input stays on the (invisible) DOM cards underneath, which keep
// their click handlers and data-testids.

import { Application, CanvasSource, Container, Graphics, Sprite, Texture } from 'pixi.js';
import type { PixiCardModel } from './model';
import { faceSignature, parsePixiModel } from './model';
import { HIGHLIGHT_COLORS, paintBack, paintCard, paintGlowRing, paintPip, paintSoftRect } from './faces';
import { makeSpring, nearestAngle, snapSpring, springSettled, stepSpring, type Spring } from './spring';

const GLOW_PAD = 14;
const SHADOW_PAD = 10;
const MISSING_GRACE_FRAMES = 2;

type LeaveStyle = 'cast' | 'die' | 'fade';

interface CardView {
  key: string;
  model: PixiCardModel;
  attr: string;
  root: Container;
  shadow: Sprite;
  glow: Sprite;
  face: Sprite;
  flashSprite: Sprite;
  x: Spring; y: Spring; rot: Spring; sc: Spring; alpha: Spring; lift: Spring;
  w: number; h: number;
  sig: string;
  faceTex: Texture | null;
  faceKind: string | null;
  missing: number;
  leaving: number;      // seconds left, -1 when alive
  leaveTotal: number;
  leaveStyle: LeaveStyle;
  bornAt: number;
  shake: number;        // seconds of shake left
  flashAmt: number;     // 0..1 white/brass overlay
  flashColor: number;
  lastDmg: number;
  lastFlash: boolean;
  mask: Graphics | null;
  hidden: boolean;
  defaultSpawn: boolean;
}

interface Particle {
  x: number; y: number; vx: number; vy: number;
  life: number; max: number; size: number; color: number; grav: number;
}

interface Ring { x: number; y: number; r: number; dr: number; life: number; max: number; color: number; }

interface BackExit { x: number; y: number; rot: number; t: number; view: CardView; }

function hexNum(hex: string): number {
  return parseInt(hex.replace('#', ''), 16);
}

export interface BoardRendererOptions {
  host: HTMLElement;
  reducedMotion?: boolean;
}

export class BoardRenderer {
  private app: Application | null = null;
  private host: HTMLElement;
  private views = new Map<string, CardView>();
  private cardLayer = new Container();
  private maskLayer = new Container();
  private fx = new Graphics();
  private particles: Particle[] = [];
  private rings: Ring[] = [];
  private backExits: BackExit[] = [];
  private softTex = new Map<string, Texture>();
  private art = new Map<string, { img: HTMLImageElement; ok: boolean | null }>();
  private clipAncestors = new WeakMap<Element, Element[]>();
  private hoverKey: string | null = null;
  private time = 0;
  private frame = 0;
  private reduced: boolean;
  private destroyed = false;
  private fontEpoch = 0;
  private onPointer = (e: PointerEvent) => {
    const t = e.target as Element | null;
    const el = t && typeof t.closest === 'function' ? t.closest('[data-pixi]') : null;
    const m = el ? parsePixiModel(el.getAttribute('data-pixi')) : null;
    this.hoverKey = e.pointerType === 'mouse' && m ? m.k : null;
  };
  private onFonts = () => { this.fontEpoch++; };

  constructor(opts: BoardRendererOptions) {
    this.host = opts.host;
    this.reduced = !!opts.reducedMotion;
  }

  /** Resolves true once the canvas is live, false if WebGL is unavailable. */
  async start(): Promise<boolean> {
    const app = new Application();
    try {
      await app.init({
        backgroundAlpha: 0,
        antialias: true,
        resizeTo: window,
        resolution: Math.min(2, window.devicePixelRatio || 1),
        autoDensity: true,
        preference: 'webgl',
      });
    } catch (err) {
      console.warn('[PixiBoard] renderer unavailable, keeping DOM board:', err);
      return false;
    }
    if (this.destroyed) { app.destroy(true); return false; }
    this.app = app;
    const canvas = app.canvas as HTMLCanvasElement;
    canvas.style.position = 'absolute';
    canvas.style.inset = '0';
    canvas.style.pointerEvents = 'none';
    canvas.setAttribute('data-testid', 'pixi-board-canvas');
    this.host.appendChild(canvas);

    this.cardLayer.sortableChildren = true;
    this.fx.blendMode = 'add';
    app.stage.addChild(this.maskLayer, this.cardLayer, this.fx);
    app.ticker.add(t => this.tick(Math.min(0.05, t.deltaMS / 1000)));

    // Read-only debug view for tests and diagnosis: current drawn position of
    // every Pixi card. Never used by game code.
    (window as any).__pixiBoard = () => [...this.views.values()].map(v => ({
      k: v.key, kind: v.model.kind, z: v.model.z, x: Math.round(v.x.v), y: Math.round(v.y.v),
      tx: Math.round(v.x.t), ty: Math.round(v.y.t), rot: +v.rot.v.toFixed(2), alpha: +v.root.alpha.toFixed(2),
      leaving: v.leaving >= 0, visible: v.root.visible,
    }));

    document.addEventListener('pointerover', this.onPointer, true);
    document.addEventListener('pointermove', this.onPointer, true);
    (document as any).fonts?.addEventListener?.('loadingdone', this.onFonts);
    return true;
  }

  destroy(): void {
    this.destroyed = true;
    if ((window as any).__pixiBoard) delete (window as any).__pixiBoard;
    document.removeEventListener('pointerover', this.onPointer, true);
    document.removeEventListener('pointermove', this.onPointer, true);
    (document as any).fonts?.removeEventListener?.('loadingdone', this.onFonts);
    for (const v of this.views.values()) v.faceTex?.destroy(true);
    for (const t of this.softTex.values()) t.destroy(true);
    this.views.clear();
    this.softTex.clear();
    if (this.app) {
      this.app.destroy(true, { children: true });
      this.app = null;
    }
  }

  // -- textures ------------------------------------------------------------

  private canvasTexture(w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void, res?: number): Texture {
    const r = res ?? Math.min(4, Math.max(2, (window.devicePixelRatio || 1) * 2));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w * r));
    c.height = Math.max(1, Math.ceil(h * r));
    const ctx = c.getContext('2d')!;
    ctx.scale(r, r);
    paint(ctx);
    const source = new CanvasSource({ resource: c, resolution: r });
    return new Texture({ source });
  }

  // Cosmetic-only PRNG for particle jitter. Kept off Math.random so no
  // randomness source exists here that could be mistaken for game logic.
  private seed = 0x2f6b1d;
  private rand(): number {
    let x = this.seed;
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    this.seed = x >>> 0;
    return this.seed / 4294967296;
  }

  private soft(kind: 'shadow' | 'glow' | 'flash', w: number, h: number): Texture {
    const key = `${kind}:${Math.round(w)}x${Math.round(h)}`;
    let t = this.softTex.get(key);
    if (!t) {
      if (kind === 'shadow' || kind === 'flash') {
        const W = w + SHADOW_PAD * 2;
        const H = h + SHADOW_PAD * 2;
        const col = kind === 'shadow' ? 'rgba(0,0,0,0.85)' : 'rgba(255,255,255,0.9)';
        t = this.canvasTexture(W, H, ctx => paintSoftRect(ctx, W, H, SHADOW_PAD, 9, col), 1);
      } else {
        const W = w + GLOW_PAD * 2;
        const H = h + GLOW_PAD * 2;
        t = this.canvasTexture(W, H, ctx => paintGlowRing(ctx, W, H, GLOW_PAD - 1, 10), 1);
      }
      this.softTex.set(key, t);
    }
    return t;
  }

  private artFor(url: string | null): HTMLImageElement | null {
    if (!url) return null;
    let a = this.art.get(url);
    if (!a) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      a = { img, ok: null };
      const entry = a;
      img.onload = () => { entry.ok = true; };
      img.onerror = () => { entry.ok = false; };
      img.src = url;
      this.art.set(url, a);
    }
    return a.ok ? a.img : null;
  }

  // -- view lifecycle ------------------------------------------------------

  private createView(key: string, model: PixiCardModel, attr: string, x: number, y: number, rot: number): CardView {
    const root = new Container();
    const shadow = new Sprite();
    const glow = new Sprite();
    const face = new Sprite();
    const flashSprite = new Sprite();
    for (const s of [shadow, glow, face, flashSprite]) s.anchor.set(0.5);
    glow.blendMode = 'add';
    flashSprite.blendMode = 'add';
    root.addChild(shadow, glow, face, flashSprite);
    this.cardLayer.addChild(root);
    const v: CardView = {
      key, model, attr, root, shadow, glow, face, flashSprite,
      x: makeSpring(x), y: makeSpring(y), rot: makeSpring(rot), sc: makeSpring(1), alpha: makeSpring(1), lift: makeSpring(0),
      w: 0, h: 0, sig: '', faceTex: null, faceKind: null,
      missing: 0, leaving: -1, leaveTotal: 0, leaveStyle: 'fade',
      bornAt: this.time, shake: 0, flashAmt: 0, flashColor: 0xffe080,
      lastDmg: model.dmg ?? 0, lastFlash: !!model.flash,
      mask: null, hidden: false, defaultSpawn: false,
    };
    this.views.set(key, v);
    return v;
  }

  private removeView(v: CardView): void {
    if (v.mask) { v.root.mask = null; v.mask.destroy(); v.mask = null; }
    v.root.destroy({ children: true });
    v.faceTex?.destroy(true);
    this.views.delete(v.key);
  }

  private startLeave(v: CardView): void {
    const m = v.model;
    if (m.kind === 'back') {
      v.leaveStyle = 'fade';
      v.leaveTotal = v.leaving = 0.28;
      this.backExits.push({ x: v.x.v, y: v.y.v, rot: v.rot.v, t: this.time, view: v });
      // An opponent card that just appeared from nowhere was really this back.
      for (const o of this.views.values()) {
        if (o.defaultSpawn && o.leaving < 0 && this.time - o.bornAt < 0.3 && o.y.t < window.innerHeight / 2) {
          o.x.v = v.x.v; o.y.v = v.y.v; o.rot.v = v.rot.v; o.sc.v = 0.7; o.alpha.v = 1;
          o.defaultSpawn = false;
          this.removeView(v);
          this.backExits.pop();
          return;
        }
      }
    } else if (m.z === 'hand') {
      v.leaveStyle = 'cast';
      v.leaveTotal = v.leaving = 0.42;
      v.y.t = v.y.v - 60;
      v.sc.t = 1.12;
      this.burst(v.x.v, v.y.v, 0xffd070, 14, 90);
    } else {
      v.leaveStyle = 'die';
      v.leaveTotal = v.leaving = 0.6;
      v.sc.t = 0.82;
      v.flashAmt = 0.9;
      v.flashColor = 0xff4020;
      this.burst(v.x.v, v.y.v, 0xff6a30, 22, 70, true);
    }
    v.alpha.t = 0;
    v.root.zIndex = 500;
  }

  // -- effects -------------------------------------------------------------

  private burst(x: number, y: number, color: number, n: number, speed: number, embers = false): void {
    if (this.reduced) return;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + this.rand() * 0.4;
      const sp = speed * (0.4 + this.rand() * 0.8);
      this.particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (embers ? 40 : 0),
        life: 0, max: 0.5 + this.rand() * 0.5, size: 1 + this.rand() * 2.2,
        color, grav: embers ? -30 : 40,
      });
    }
    this.rings.push({ x, y, r: 6, dr: speed * 2.2, life: 0, max: 0.45, color });
  }

  private drawFx(dt: number): void {
    const g = this.fx;
    g.clear();
    this.particles = this.particles.filter(p => (p.life += dt) < p.max);
    for (const p of this.particles) {
      p.vy += p.grav * dt;
      p.vx *= 0.97;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const k = 1 - p.life / p.max;
      g.circle(p.x, p.y, p.size * (0.5 + k * 0.5)).fill({ color: p.color, alpha: k * 0.9 });
    }
    this.rings = this.rings.filter(r => (r.life += dt) < r.max);
    for (const r of this.rings) {
      const k = 1 - r.life / r.max;
      g.circle(r.x, r.y, r.r + r.dr * (r.life / r.max) * 0.5).stroke({ width: 2 * k + 0.5, color: r.color, alpha: k * 0.7 });
    }
  }

  // -- per-frame -------------------------------------------------------------

  private clipRectFor(el: Element, rectCache: Map<Element, DOMRect>): DOMRect | null {
    let list = this.clipAncestors.get(el);
    if (!list) {
      list = [];
      let p = el.parentElement;
      while (p && p !== document.body) {
        const cs = getComputedStyle(p);
        if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') list.push(p);
        p = p.parentElement;
      }
      this.clipAncestors.set(el, list);
    }
    if (!list.length) return null;
    let l = -Infinity, t = -Infinity, r = Infinity, b = Infinity;
    for (const a of list) {
      let ar = rectCache.get(a);
      if (!ar) { ar = a.getBoundingClientRect(); rectCache.set(a, ar); }
      l = Math.max(l, ar.left); t = Math.max(t, ar.top); r = Math.min(r, ar.right); b = Math.min(b, ar.bottom);
    }
    return new DOMRect(l, t, Math.max(0, r - l), Math.max(0, b - t));
  }

  private tick(dt: number): void {
    if (!this.app) return;
    this.time += dt;
    this.frame++;
    const first = this.frame === 1;
    const midY = window.innerHeight / 2;
    const seen = new Set<string>();
    const rectCache = new Map<Element, DOMRect>();
    const els = document.querySelectorAll<HTMLElement>('[data-pixi]');
    this.backExits = this.backExits.filter(b => this.time - b.t < 0.4);

    let idx = 0;
    for (const el of els) {
      const attr = el.getAttribute('data-pixi') ?? '';
      const model = parsePixiModel(attr);
      if (!model || seen.has(model.k)) continue;
      seen.add(model.k);
      const r = el.getBoundingClientRect();
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      let v = this.views.get(model.k);
      if (r.width === 0 && r.height === 0) {
        if (v) { v.hidden = true; v.root.visible = false; v.missing = 0; }
        continue;
      }
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const rotDeg = (model.rot ?? 0) + (model.tap ? 90 : 0);
      const rot = (rotDeg * Math.PI) / 180;

      if (!v) {
        v = this.createView(model.k, model, attr, cx, cy, rot);
        if (first || this.reduced) {
          v.alpha.v = 0;
          v.bornAt = this.time + idx * 0.012;
        } else if (model.kind !== 'back') {
          const exit = this.backExits.find(b => (b.y < midY) === (cy < midY));
          if (exit && model.z !== 'hand') {
            snapSpring(v.x, exit.x); v.x.t = cx;
            snapSpring(v.y, exit.y); v.y.t = cy;
            snapSpring(v.rot, exit.rot); v.rot.t = rot;
            v.sc.v = 0.7;
            this.backExits.splice(this.backExits.indexOf(exit), 1);
            if (this.views.has(exit.view.key)) this.removeView(exit.view);
          } else {
            // Materialise in place: drop in from slightly above, scaled up.
            v.defaultSpawn = cy < midY;
            v.y.v = cy + (cy < midY ? -40 : -24);
            v.sc.v = 1.35;
            v.alpha.v = 0;
            v.flashAmt = 1;
            v.flashColor = 0xffe0a0;
            if (model.z !== 'hand') this.burst(cx, cy, 0xffd070, 18, 80);
          }
        } else {
          v.alpha.v = 0;
          v.y.v = cy - 30;
        }
        idx++;
      }

      v.hidden = false;
      v.root.visible = true;
      v.missing = 0;
      if (v.leaving >= 0) {
        // Came back (re-render or zone shuffle): revive.
        v.leaving = -1;
        v.alpha.t = 1;
      }
      if (attr !== v.attr) {
        const prev = v.model;
        v.model = model;
        v.attr = attr;
        const dmg = model.dmg ?? 0;
        if (dmg > v.lastDmg) {
          v.shake = 0.35;
          v.flashAmt = 0.8;
          v.flashColor = 0xff3a20;
          this.burst(cx, cy, 0xff4a30, 10, 60);
        }
        v.lastDmg = dmg;
        if (model.flash && !v.lastFlash) {
          v.flashAmt = 1;
          v.flashColor = 0xffe080;
          this.burst(cx, cy, 0xffe080, 12, 70);
        }
        v.lastFlash = !!model.flash;
        if (prev.tap !== model.tap && !this.reduced) v.lift.vel += 3;
      }

      // Targets
      const attacking = model.hl?.includes('attacking');
      const lunge = attacking ? (cy > midY ? -1 : 1) * h * 0.16 : 0;
      const hovered = this.hoverKey === model.k;
      const selected = model.hl?.[0] === 'selected' || model.hl?.[0] === 'target';
      v.x.t = cx;
      v.y.t = cy + lunge;
      v.rot.t = nearestAngle(v.rot.v, rot);
      v.sc.t = (model.s ?? 1) * (hovered && model.kind === 'card' ? 1.06 : 1);
      if (v.leaving < 0) v.alpha.t = this.time >= v.bornAt ? 1 : 0;
      v.lift.t = hovered || selected || attacking ? 1 : 0;

      // Face
      const artUrl = model.kind === 'card' ? (el.querySelector('img') as HTMLImageElement | null)?.getAttribute('src') ?? null : null;
      const art = this.artFor(artUrl);
      const sig = faceSignature(model, w, h, art ? artUrl : null) + '|' + this.fontEpoch;
      if (sig !== v.sig || w !== v.w || h !== v.h) {
        v.sig = sig;
        const prevW = v.w;
        const prevH = v.h;
        v.w = w;
        v.h = h;
        const old = v.faceTex;
        const morph = old && v.faceKind && v.faceKind !== model.kind && !this.reduced;
        if (morph) {
          // Shape change (hand card -> land pip): the old face flies on and
          // shrinks into the new one while fading, the new face fades in.
          const ghost = this.createView(`ghost:${v.key}:${this.frame}`, v.model, v.attr, v.x.v, v.y.v, v.rot.v);
          ghost.faceTex = old;
          ghost.face.texture = old!;
          ghost.shadow.texture = v.shadow.texture;
          ghost.flashSprite.texture = v.flashSprite.texture;
          ghost.w = prevW; ghost.h = prevH; ghost.sig = 'ghost';
          ghost.x.vel = v.x.vel; ghost.y.vel = v.y.vel;
          ghost.x.t = v.x.t; ghost.y.t = v.y.t;
          ghost.sc.t = Math.max(0.2, w / Math.max(1, prevW));
          ghost.leaveStyle = 'fade';
          ghost.leaveTotal = ghost.leaving = 0.32;
          ghost.alpha.t = 0;
          ghost.root.zIndex = 600;
          v.alpha.v = 0;
          v.sc.v = 1.4;
        }
        else if (old && prevW > 0 && w > 0 && Math.abs(prevW - w) > 1 && !this.reduced) {
          // Same shape, new size (mobile hand card -> smaller field card):
          // keep the drawn size continuous and let the scale spring settle it.
          v.sc.v *= Math.max(0.4, Math.min(2.5, prevW / w));
        }
        v.faceKind = model.kind;
        v.faceTex = this.canvasTexture(w, h, ctx => {
          if (model.kind === 'pip') paintPip(ctx, model, w, h);
          else if (model.kind === 'back') paintBack(ctx, w, h);
          else paintCard(ctx, model, w, h, art);
        });
        v.face.texture = v.faceTex;
        if (!morph) old?.destroy(true);
        v.shadow.texture = this.soft('shadow', w, h);
        v.glow.texture = this.soft('glow', w, h);
        v.flashSprite.texture = this.soft('flash', w, h);
      }

      // Clipping against scroll containers. Only when the DOM card itself is
      // partly scrolled out and the Pixi card has arrived (cards in flight
      // are never clipped).
      let clip = this.clipRectFor(el, rectCache);
      // Hand strips scroll sideways only; a raised (selected) hand card may
      // rise above its strip, so hand cards are clipped left/right only.
      if (clip && model.z === 'hand') clip = new DOMRect(clip.left, -1e5, clip.width, 2e5);
      const settled = springSettled(v.x, 6) && springSettled(v.y, 6 + Math.abs(lunge));
      // Test the unrotated layout box: a tapped card's rotated corners poke
      // past its row, which the canvas can draw without clipping.
      const lb = { left: cx - w / 2, right: cx + w / 2, top: cy - h / 2, bottom: cy + h / 2 };
      const outside = clip && (lb.right <= clip.left || lb.left >= clip.right || lb.bottom <= clip.top || lb.top >= clip.bottom);
      const partial = clip && !outside && (lb.left < clip.left - 1 || lb.right > clip.right + 1 || lb.top < clip.top - 1 || lb.bottom > clip.bottom + 1);
      if (outside && settled) {
        v.root.visible = false;
      } else if (partial && settled && clip) {
        if (!v.mask) {
          v.mask = new Graphics();
          this.maskLayer.addChild(v.mask);
          v.root.mask = v.mask;
        }
        v.mask.clear().rect(clip.left, clip.top, clip.width, clip.height).fill(0xffffff);
      } else if (v.mask) {
        v.root.mask = null;
        v.mask.destroy();
        v.mask = null;
      }

      // Z order
      const base = model.kind === 'pip' ? 0 : model.z === 'hand' ? 300 : model.z === 'opphand' ? 50 : 100;
      const moving = !settled ? 200 : 0;
      v.root.zIndex = base + moving + (hovered ? 60 : 0) + (selected ? 40 : 0) + (attacking ? 20 : 0);
    }

    // Missing elements -> leave
    for (const v of [...this.views.values()]) {
      if (!seen.has(v.key) && v.leaving < 0 && !v.hidden && !v.key.startsWith('ghost:')) {
        v.missing++;
        if (v.missing >= MISSING_GRACE_FRAMES) this.startLeave(v);
      }
    }

    // Integrate + draw
    const omega = this.reduced ? 60 : 11;
    for (const v of [...this.views.values()]) {
      if (!this.views.has(v.key)) continue;
      stepSpring(v.x, dt, omega, 0.8);
      stepSpring(v.y, dt, omega, 0.8);
      stepSpring(v.rot, dt, omega * 0.9, 0.7);
      stepSpring(v.sc, dt, omega * 1.1, 0.62);
      stepSpring(v.alpha, dt, omega * 0.8, 1);
      stepSpring(v.lift, dt, 12, 0.6);

      let sx = 0;
      let sy = 0;
      if (v.shake > 0) {
        v.shake = Math.max(0, v.shake - dt);
        const amp = 4 * (v.shake / 0.35);
        sx = Math.sin(this.time * 90) * amp;
        sy = Math.cos(this.time * 77) * amp * 0.5;
      }
      if (v.leaving >= 0) {
        v.leaving -= dt;
        if (v.leaveStyle === 'die') {
          sx += Math.sin(this.time * 60) * 2 * (v.leaving / v.leaveTotal);
          if (!this.reduced && this.rand() < 0.6) {
            this.particles.push({
              x: v.x.v + (this.rand() - 0.5) * v.w, y: v.y.v + (this.rand() - 0.5) * v.h,
              vx: (this.rand() - 0.5) * 20, vy: -20 - this.rand() * 40,
              life: 0, max: 0.6, size: 1 + this.rand() * 1.5, color: 0xff7a30, grav: -10,
            });
          }
        }
        if (v.leaving <= 0) { this.removeView(v); continue; }
      }
      v.flashAmt = Math.max(0, v.flashAmt - dt * 2.4);

      const m = v.model;
      v.root.position.set(v.x.v + sx, v.y.v + sy);
      v.root.rotation = v.rot.v;
      const lift = Math.max(0, v.lift.v);
      v.root.scale.set(Math.max(0.01, v.sc.v));
      v.root.alpha = Math.max(0, Math.min(1, v.alpha.v));

      v.shadow.position.set(lift * 2, 3 + lift * 7);
      v.shadow.alpha = m.kind === 'pip' ? 0.35 : 0.5 + lift * 0.15;
      v.shadow.scale.set(1 + lift * 0.04);

      v.face.tint = m.tap && m.kind !== 'back' ? 0xb8b0a0 : 0xffffff;
      v.face.alpha = m.kind === 'pip' && m.tap ? 0.6 : 1;

      const hl = m.hl?.[0];
      if (hl && m.kind !== 'back') {
        const pulse = hl === 'playable' ? 0.35 + 0.15 * Math.sin(this.time * 3) : 0.65 + 0.3 * Math.sin(this.time * 5);
        v.glow.visible = true;
        v.glow.tint = hexNum(HIGHLIGHT_COLORS[hl] ?? '#c4a040');
        v.glow.alpha = pulse;
      } else {
        v.glow.visible = false;
      }

      if (v.flashAmt > 0.01) {
        v.flashSprite.visible = true;
        v.flashSprite.tint = v.flashColor;
        v.flashSprite.alpha = v.flashAmt * 0.6;
      } else {
        v.flashSprite.visible = false;
      }
    }

    this.drawFx(dt);
  }
}

// Canvas 2D painters for card faces, land pips and card backs.
// Each face is painted once into an offscreen canvas at high resolution and
// uploaded to Pixi as a texture. It is repainted only when its signature
// (model content, size, art) changes, never per frame.

import type { PixiCardModel, FrameKey } from './model';
import { parseCost } from './model';

export const FRAME_COLORS: Record<FrameKey, { bg: string; bd: string; glow: string; parch: string }> = {
  W: { bg: '#3a3424', bd: '#8a7438', glow: '#d4b870', parch: '#d8cfa6' },
  U: { bg: '#1a2638', bd: '#3d6fa8', glow: '#6a9ad0', parch: '#aac4dc' },
  B: { bg: '#241a2c', bd: '#5a3478', glow: '#8c5cb0', parch: '#b8a4c4' },
  R: { bg: '#2c1a16', bd: '#8a3422', glow: '#c4634a', parch: '#d4b0a0' },
  G: { bg: '#1c2818', bd: '#3d6a32', glow: '#6a9a5a', parch: '#b4c8a4' },
  A: { bg: '#1f2024', bd: '#6a6e76', glow: '#9aa0aa', parch: '#bcc0c8' },
};

export const MANA_COLORS: Record<string, string> = {
  W: '#e8d089', U: '#3d6fa8', B: '#5a3478', R: '#a83a22', G: '#3d7a32', C: '#7a6650',
};

/** Border colour by strongest highlight. Matches the old DOM card colours. */
export const HIGHLIGHT_COLORS: Record<string, string> = {
  selected: '#c4a040',
  target: '#ff7040',
  attacking: '#c45040',
  'blocker-pending': '#4de8d0',
  blocker: '#4da8c0',
  'attacker-target': '#5090ff',
  playable: '#7ab84a',
};

const FONT_DISPLAY = "'Cinzel', 'Times New Roman', serif";
const FONT_BODY = "'Crimson Text', Georgia, serif";
const FONT_MONO = "'Fira Code', monospace";

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function hexA(hex: string, a: number): string {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ctx.measureText(text.slice(0, mid) + '...').width <= maxW) lo = mid;
    else hi = mid - 1;
  }
  return lo > 0 ? text.slice(0, lo) + '...' : '';
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? cur + ' ' + w : w;
    if (ctx.measureText(next).width <= maxW || !cur) {
      cur = next;
    } else {
      lines.push(cur);
      cur = w;
      if (lines.length === maxLines) break;
    }
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    lines[maxLines - 1] = fitText(ctx, lines[maxLines - 1] + ' ...', maxW);
  }
  return lines;
}

function drawCornerTicks(ctx: CanvasRenderingContext2D, w: number, h: number, color: string, inset: number, len: number) {
  ctx.save();
  ctx.strokeStyle = hexA(color, 0.75);
  ctx.lineWidth = 1;
  const c = (x: number, y: number, dx: number, dy: number) => {
    ctx.beginPath();
    ctx.moveTo(x + dx * len, y);
    ctx.lineTo(x, y);
    ctx.lineTo(x, y + dy * len);
    ctx.stroke();
  };
  c(inset, inset, 1, 1);
  c(w - inset, inset, -1, 1);
  c(inset, h - inset, 1, -1);
  c(w - inset, h - inset, -1, -1);
  ctx.restore();
}

function drawManaSymbol(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, label: string, fill: string, textColor: string) {
  ctx.save();
  const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.35, r * 0.1, cx, cy, r);
  g.addColorStop(0, hexA(fill, 1));
  g.addColorStop(1, shade(fill, -0.35));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,12,4,.8)';
  ctx.lineWidth = Math.max(0.6, r * 0.14);
  ctx.stroke();
  ctx.fillStyle = textColor;
  ctx.font = `700 ${r * 1.25}px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, cy + r * 0.06);
  ctx.restore();
}

/** Lighten (amt > 0) or darken (amt < 0) a hex colour. */
export function shade(hex: string, amt: number): string {
  const h = hex.replace('#', '');
  const ch = (i: number) => {
    const v = parseInt(h.slice(i, i + 2), 16);
    const out = amt < 0 ? v * (1 + amt) : v + (255 - v) * amt;
    return Math.max(0, Math.min(255, Math.round(out)));
  };
  return `rgb(${ch(0)},${ch(2)},${ch(4)})`;
}

function drawArtCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const ir = img.naturalWidth / img.naturalHeight;
  const r = w / h;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;
  let sx = 0;
  let sy = 0;
  if (ir > r) { sw = sh * r; sx = (img.naturalWidth - sw) / 2; }
  else { sh = sw / r; sy = (img.naturalHeight - sh) / 2; }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

/** Paint a full card face into ctx at logical size w x h. */
export function paintCard(ctx: CanvasRenderingContext2D, m: PixiCardModel, w: number, h: number, art: HTMLImageElement | null): void {
  const fr = FRAME_COLORS[m.f ?? 'A'] ?? FRAME_COLORS.A;
  const hl = m.hl?.[0];
  const border = hl ? HIGHLIGHT_COLORS[hl] ?? fr.bd : fr.bd;
  const small = w < 70;
  const radius = Math.max(3, w * 0.065);
  const bw = small ? 1.5 : 2;

  // Body
  ctx.save();
  roundRectPath(ctx, 0, 0, w, h, radius);
  ctx.clip();
  const bg = ctx.createLinearGradient(0, 0, w * 0.6, h);
  bg.addColorStop(0, shade(fr.bg, 0.12));
  bg.addColorStop(0.55, fr.bg);
  bg.addColorStop(1, '#0a0806');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  // fine diagonal texture
  ctx.strokeStyle = 'rgba(255,255,255,.025)';
  ctx.lineWidth = 1;
  for (let i = -h; i < w; i += 4) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + h, h);
    ctx.stroke();
  }

  const pad = small ? 2.5 : 3.5;
  const nameH = Math.max(small ? 9 : 11, h * (small ? 0.13 : 0.115));
  const typeH = Math.max(small ? 7 : 9, h * 0.08);
  const hasText = !m.cmp && !small && w >= 80 && !!m.x;
  const textH = hasText ? h * 0.2 : (m.cmp || small ? 0 : h * 0.1);
  const artY = pad + nameH + 2;
  const artH = h - artY - typeH - textH - pad - 4;
  const innerW = w - pad * 2;

  // Name bar
  const nb = ctx.createLinearGradient(pad, 0, w - pad, 0);
  nb.addColorStop(0, hexA(fr.bd, 0.55));
  nb.addColorStop(1, hexA(fr.bd, 0.15));
  ctx.fillStyle = nb;
  roundRectPath(ctx, pad, pad, innerW, nameH, 2);
  ctx.fill();
  ctx.strokeStyle = hexA(fr.bd, 0.6);
  ctx.lineWidth = 0.75;
  ctx.stroke();

  // Cost
  const tokens = (m.cmp || small) ? [] : parseCost(m.c);
  const pipR = Math.min(nameH * 0.36, 5.5);
  let costW = 0;
  if (tokens.length) {
    costW = tokens.length * (pipR * 2 + 1.5);
    let cx = w - pad - 2 - costW + pipR;
    for (const t of tokens) {
      if (t.kind === 'sym') {
        drawManaSymbol(ctx, cx, pad + nameH / 2, pipR, t.sym, MANA_COLORS[t.sym] ?? '#5a4a32', t.sym === 'W' ? '#3a2f10' : '#f4ecd0');
      } else {
        drawManaSymbol(ctx, cx, pad + nameH / 2, pipR, t.n, '#4a3e2a', '#e8dcc0');
      }
      cx += pipR * 2 + 1.5;
    }
  }

  // Name
  const nameSize = Math.max(5, Math.min(nameH * 0.62, w * 0.09));
  ctx.font = `600 ${nameSize}px ${FONT_DISPLAY}`;
  ctx.fillStyle = '#f0e4c0';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.shadowColor = 'rgba(0,0,0,.9)';
  ctx.shadowBlur = 2;
  ctx.fillText(fitText(ctx, m.n ?? '', innerW - costW - 6), pad + 3, pad + nameH / 2 + 0.5);
  ctx.shadowBlur = 0;

  // Art window
  const ax = pad + 1;
  const aw = innerW - 2;
  ctx.save();
  roundRectPath(ctx, ax, artY, aw, Math.max(4, artH), 2);
  ctx.clip();
  if (art && art.complete && art.naturalWidth > 0) {
    drawArtCover(ctx, art, ax, artY, aw, artH);
  } else {
    const ph = ctx.createLinearGradient(ax, artY, ax + aw, artY + artH);
    ph.addColorStop(0, hexA(fr.glow, 0.35));
    ph.addColorStop(1, 'rgba(0,0,0,.55)');
    ctx.fillStyle = ph;
    ctx.fillRect(ax, artY, aw, artH);
    // faint sigil so empty art still reads as a card
    ctx.strokeStyle = hexA(fr.glow, 0.35);
    ctx.lineWidth = 1;
    const cx = ax + aw / 2;
    const cy = artY + artH / 2;
    const rr = Math.min(aw, artH) * 0.28;
    ctx.beginPath();
    ctx.arc(cx, cy, rr, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy - rr * 1.3); ctx.lineTo(cx + rr * 0.35, cy); ctx.lineTo(cx, cy + rr * 1.3); ctx.lineTo(cx - rr * 0.35, cy); ctx.closePath();
    ctx.stroke();
  }
  // vignette
  const vg = ctx.createRadialGradient(ax + aw / 2, artY + artH / 2, Math.min(aw, artH) * 0.3, ax + aw / 2, artY + artH / 2, Math.max(aw, artH) * 0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,.5)');
  ctx.fillStyle = vg;
  ctx.fillRect(ax, artY, aw, artH);
  if (m.sick && m.pt) {
    ctx.fillStyle = 'rgba(8,6,14,.55)';
    ctx.fillRect(ax, artY, aw, artH);
    ctx.font = `700 ${Math.max(5, w * 0.065)}px ${FONT_DISPLAY}`;
    ctx.fillStyle = 'rgba(220,200,140,.85)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SUMMONING', ax + aw / 2, artY + artH / 2);
  }
  ctx.restore();
  ctx.strokeStyle = hexA(fr.bd, 0.8);
  ctx.lineWidth = 1;
  roundRectPath(ctx, ax, artY, aw, Math.max(4, artH), 2);
  ctx.stroke();

  // Type bar
  const ty = artY + artH + 2;
  const tb = ctx.createLinearGradient(pad, 0, w - pad, 0);
  tb.addColorStop(0, hexA(fr.bd, 0.35));
  tb.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = tb;
  ctx.fillRect(pad, ty, innerW, typeH);
  ctx.strokeStyle = hexA(fr.bd, 0.45);
  ctx.lineWidth = 0.75;
  ctx.beginPath(); ctx.moveTo(pad, ty); ctx.lineTo(w - pad, ty); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(pad, ty + typeH); ctx.lineTo(w - pad, ty + typeH); ctx.stroke();
  ctx.font = `600 ${Math.max(4.5, typeH * 0.62)}px ${FONT_DISPLAY}`;
  ctx.fillStyle = fr.parch;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(fitText(ctx, m.t ?? '', innerW - 4), pad + 2.5, ty + typeH / 2 + 0.5);

  // Rules text box
  if (textH > 0) {
    const bx = pad;
    const by = ty + typeH + 2;
    const bh = h - by - pad;
    const tbg = ctx.createLinearGradient(0, by, 0, by + bh);
    tbg.addColorStop(0, '#2c2519');
    tbg.addColorStop(1, '#1b150f');
    ctx.fillStyle = tbg;
    roundRectPath(ctx, bx, by, innerW, bh, 2);
    ctx.fill();
    if (hasText) {
      const fs = Math.max(5.5, w * 0.075);
      ctx.font = `400 ${fs}px ${FONT_BODY}`;
      ctx.fillStyle = '#d8ccb0';
      ctx.textBaseline = 'top';
      const ptReserve = m.pt ? h * 0.12 : 0;
      const maxLines = Math.max(1, Math.floor((bh - 3 - ptReserve * 0.5) / (fs * 1.08)));
      const lines = wrapLines(ctx, m.x ?? '', innerW - 6, maxLines);
      lines.forEach((ln, i) => ctx.fillText(ln, bx + 3, by + 2 + i * fs * 1.08));
    }
  }
  ctx.restore(); // body clip

  // Border with bevel
  ctx.save();
  roundRectPath(ctx, bw / 2, bw / 2, w - bw, h - bw, radius);
  ctx.strokeStyle = border;
  ctx.lineWidth = bw;
  ctx.stroke();
  roundRectPath(ctx, bw + 0.5, bw + 0.5, w - bw * 2 - 1, h - bw * 2 - 1, Math.max(1, radius - bw));
  ctx.strokeStyle = 'rgba(255,240,200,.08)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
  drawCornerTicks(ctx, w, h, fr.glow, bw + 1.5, small ? 4 : 6);

  // P/T plaque
  if (m.pt) {
    const pw = Math.max(small ? 20 : 26, w * 0.36);
    const ph = Math.max(small ? 10 : 13, h * 0.115);
    const px = w - pw - 2;
    const py = h - ph - 2;
    const pg = ctx.createLinearGradient(0, py, 0, py + ph);
    pg.addColorStop(0, '#2e2416');
    pg.addColorStop(1, '#120d08');
    ctx.fillStyle = pg;
    roundRectPath(ctx, px, py, pw, ph, 3);
    ctx.fill();
    ctx.strokeStyle = shade(fr.bd, 0.25);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.font = `700 ${ph * 0.72}px ${FONT_DISPLAY}`;
    ctx.fillStyle = m.pto === 'hurt' ? '#ff6a50' : m.pto === 'buff' ? '#ffe080' : '#f0e4b8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,.9)';
    ctx.shadowBlur = 2;
    ctx.fillText(m.pt, px + pw / 2, py + ph / 2 + 0.5);
    ctx.shadowBlur = 0;
  }

  // Damage badge
  if ((m.dmg ?? 0) > 0) {
    const r = Math.max(6, w * 0.1);
    const cx = w - r - 3;
    const cy = nameH + pad + r + 2;
    const dg = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, 1, cx, cy, r);
    dg.addColorStop(0, '#ff5a4a');
    dg.addColorStop(1, '#8a1010');
    ctx.fillStyle = dg;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffb0a0';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.font = `700 ${r * 1.1}px ${FONT_MONO}`;
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(m.dmg), cx, cy + 0.5);
  }

  // Blocked tag
  if (m.blocked) {
    ctx.font = `700 ${Math.max(5, w * 0.075)}px ${FONT_DISPLAY}`;
    const label = 'BLOCKED';
    const tw = ctx.measureText(label).width + 8;
    const th = Math.max(8, w * 0.11);
    const tx = (w - tw) / 2;
    const tyy = 2;
    ctx.fillStyle = 'rgba(77,232,208,.9)';
    roundRectPath(ctx, tx, tyy, tw, th, 2);
    ctx.fill();
    ctx.fillStyle = '#001a16';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, w / 2, tyy + th / 2 + 0.5);
  }
}

/** Paint a land pip (small coloured tile with a vector mana glyph). */
export function paintPip(ctx: CanvasRenderingContext2D, m: PixiCardModel, w: number, h: number): void {
  const col = MANA_COLORS[m.m ?? 'C'] ?? MANA_COLORS.C;
  const hl = m.hl?.[0];
  const r = Math.min(w, h) * 0.17;
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, shade(col, 0.25));
  g.addColorStop(1, shade(col, -0.45));
  ctx.fillStyle = g;
  roundRectPath(ctx, 1, 1, w - 2, h - 2, r);
  ctx.fill();
  ctx.strokeStyle = hl ? HIGHLIGHT_COLORS[hl] ?? '#b48c46' : 'rgba(180,140,70,.55)';
  ctx.lineWidth = hl ? 2 : 1.25;
  ctx.stroke();
  // top sheen
  const sh = ctx.createLinearGradient(0, 0, 0, h * 0.5);
  sh.addColorStop(0, 'rgba(255,255,255,.22)');
  sh.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sh;
  roundRectPath(ctx, 2, 2, w - 4, h * 0.45, r * 0.8);
  ctx.fill();
  drawGlyph(ctx, m.m ?? 'C', w / 2, h / 2, Math.min(w, h) * 0.3);
}

function drawGlyph(ctx: CanvasRenderingContext2D, sym: string, cx: number, cy: number, r: number): void {
  ctx.save();
  ctx.fillStyle = 'rgba(255,248,230,.92)';
  ctx.strokeStyle = 'rgba(255,248,230,.92)';
  ctx.lineWidth = Math.max(1, r * 0.16);
  ctx.shadowColor = 'rgba(0,0,0,.6)';
  ctx.shadowBlur = 2;
  switch (sym) {
    case 'W': { // sun
      ctx.beginPath(); ctx.arc(cx, cy, r * 0.42, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r * 0.62, cy + Math.sin(a) * r * 0.62);
        ctx.lineTo(cx + Math.cos(a) * r * 0.95, cy + Math.sin(a) * r * 0.95);
        ctx.stroke();
      }
      break;
    }
    case 'U': { // drop
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.bezierCurveTo(cx + r * 0.2, cy - r * 0.5, cx + r * 0.75, cy, cx + r * 0.7, cy + r * 0.35);
      ctx.arc(cx, cy + r * 0.3, r * 0.7, 0.05, Math.PI - 0.05);
      ctx.bezierCurveTo(cx - r * 0.75, cy, cx - r * 0.2, cy - r * 0.5, cx, cy - r);
      ctx.fill();
      break;
    }
    case 'B': { // skull
      ctx.beginPath(); ctx.arc(cx, cy - r * 0.15, r * 0.72, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(cx - r * 0.42, cy + r * 0.35, r * 0.84, r * 0.5);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath(); ctx.arc(cx - r * 0.28, cy - r * 0.15, r * 0.2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + r * 0.28, cy - r * 0.15, r * 0.2, 0, Math.PI * 2); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      break;
    }
    case 'R': { // flame
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.bezierCurveTo(cx + r * 0.9, cy - r * 0.2, cx + r * 0.8, cy + r * 0.9, cx, cy + r * 0.9);
      ctx.bezierCurveTo(cx - r * 0.8, cy + r * 0.9, cx - r * 0.8, cy + r * 0.1, cx - r * 0.3, cy - r * 0.3);
      ctx.bezierCurveTo(cx - r * 0.2, cy + r * 0.1, cx, cy + r * 0.1, cx, cy - r);
      ctx.fill();
      break;
    }
    case 'G': { // leaf
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.8, cy + r * 0.8);
      ctx.quadraticCurveTo(cx - r * 0.8, cy - r * 0.9, cx + r * 0.85, cy - r * 0.85);
      ctx.quadraticCurveTo(cx + r * 0.9, cy + r * 0.8, cx - r * 0.8, cy + r * 0.8);
      ctx.fill();
      break;
    }
    default: { // colourless diamond
      ctx.beginPath();
      ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r * 0.7, cy); ctx.lineTo(cx, cy + r); ctx.lineTo(cx - r * 0.7, cy);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Paint a face-down card back. */
export function paintBack(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const radius = Math.max(3, w * 0.065);
  ctx.save();
  roundRectPath(ctx, 0, 0, w, h, radius);
  ctx.clip();
  const g = ctx.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, Math.max(w, h) * 0.7);
  g.addColorStop(0, '#3a2412');
  g.addColorStop(0.6, '#16090a');
  g.addColorStop(1, '#0a0406');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(160,100,50,.08)';
  for (let i = -h; i < w; i += 5) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + h, h); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(i + h, 0); ctx.lineTo(i, h); ctx.stroke();
  }
  ctx.restore();
  roundRectPath(ctx, 1, 1, w - 2, h - 2, radius);
  ctx.strokeStyle = '#5a3018';
  ctx.lineWidth = 2;
  ctx.stroke();
  const ins = Math.max(3, w * 0.06);
  roundRectPath(ctx, ins, ins, w - ins * 2, h - ins * 2, 3);
  ctx.strokeStyle = 'rgba(160,100,50,.45)';
  ctx.lineWidth = 1;
  ctx.stroke();
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) * 0.3;
  ctx.strokeStyle = 'rgba(170,110,50,.6)';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#6a3a1c';
  ctx.beginPath(); ctx.moveTo(cx, cy - r * 0.95); ctx.lineTo(cx + r * 0.22, cy); ctx.lineTo(cx, cy + r * 0.95); ctx.lineTo(cx - r * 0.22, cy); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(cx - r * 0.95, cy); ctx.lineTo(cx, cy - r * 0.22); ctx.lineTo(cx + r * 0.95, cy); ctx.lineTo(cx, cy + r * 0.22); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c08040';
  ctx.beginPath(); ctx.arc(cx, cy, Math.max(1.5, r * 0.12), 0, Math.PI * 2); ctx.fill();
}

/** Soft blurred rounded-rect sprite used for drop shadows and glows. */
export function paintSoftRect(ctx: CanvasRenderingContext2D, w: number, h: number, pad: number, blur: number, color: string): void {
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
  ctx.fillStyle = color;
  roundRectPath(ctx, pad, pad, w - pad * 2, h - pad * 2, Math.min(w, h) * 0.08);
  ctx.fill();
  ctx.restore();
}

/** Ring-only glow (hole in the middle) so the face shows through cleanly. */
export function paintGlowRing(ctx: CanvasRenderingContext2D, w: number, h: number, pad: number, blur: number): void {
  ctx.save();
  ctx.shadowColor = '#ffffff';
  ctx.shadowBlur = blur;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  roundRectPath(ctx, pad, pad, w - pad * 2, h - pad * 2, Math.min(w, h) * 0.08);
  ctx.stroke();
  ctx.stroke();
  ctx.restore();
}

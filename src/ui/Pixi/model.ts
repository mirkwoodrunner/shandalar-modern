// Pixi board data contract.
//
// Every DOM card the duel screens render (field card, land pip, hand card,
// card back) carries a `data-pixi` attribute holding one PixiCardModel as
// JSON. The Pixi board layer (BoardRenderer.ts) scans the DOM for these each
// frame, reads the element's on-screen box, and draws an animated card at
// that spot on a canvas laid over the board. The DOM card itself stays in
// place, invisible, so layout, click routing, data-testids, hover previews
// and the targeting arrow keep working unchanged.
//
// The model carries presentation only: what React already decided to show.
// It never carries GameState and the layer never dispatches anything.

export type PixiKind = 'card' | 'pip' | 'back';

export type FrameKey = 'W' | 'U' | 'B' | 'R' | 'G' | 'A';

export type PixiHighlight =
  | 'selected'
  | 'target'
  | 'attacking'
  | 'blocker-pending'
  | 'blocker'
  | 'attacker-target'
  | 'playable';

export interface PixiCardModel {
  /** Stable key. The card iid for real cards, `back:<side>:<i>` for backs. */
  k: string;
  kind: PixiKind;
  /** Card name. */
  n?: string;
  /** Mana cost string, same format the Cost component reads. */
  c?: string;
  /** Type line, already joined ("Creature -- Bear"). */
  t?: string;
  /** Rules text. */
  x?: string;
  /** Frame colour key. */
  f?: FrameKey;
  /** Mana colour a land pip shows. */
  m?: string;
  /** Power/toughness label, e.g. "2/2". Absent for non-creatures. */
  pt?: string;
  /** P/T tone: base, buffed (differs from printed) or hurt (has damage). */
  pto?: 'base' | 'buff' | 'hurt';
  /** Marked damage. */
  dmg?: number;
  /** Summoning sick creature. */
  sick?: boolean;
  /** Tapped. */
  tap?: boolean;
  /** Highlight states, strongest first. */
  hl?: PixiHighlight[];
  /** Casting / just-resolved flash. */
  flash?: boolean;
  /** Blocked attacker tag. */
  blocked?: boolean;
  /** Extra rotation in degrees the DOM applies (hand fan). */
  rot?: number;
  /** Extra scale the DOM applies (selected hand card). */
  s?: number;
  /** Zone hint used for z-order and entry animation. */
  z?: 'bf' | 'hand' | 'opphand';
  /** Compact face: hide rules text and cost (small mobile cards). */
  cmp?: boolean;
}

/** Spread onto a DOM card element: `<div {...pixiAttr(model)} />`. */
export function pixiAttr(model: PixiCardModel): { 'data-pixi': string } {
  return { 'data-pixi': JSON.stringify(model) };
}

/** Safe parse of a `data-pixi` attribute. Returns null on garbage. */
export function parsePixiModel(raw: string | null): PixiCardModel | null {
  if (!raw) return null;
  try {
    const m = JSON.parse(raw);
    if (!m || typeof m.k !== 'string' || typeof m.kind !== 'string') return null;
    return m as PixiCardModel;
  } catch {
    return null;
  }
}

/** Frame key for a card, mirroring src/ui/Card/frame.ts frameOf(). */
export function frameKeyOf(card: { type?: string; color?: string }): FrameKey {
  if (card.type === 'Artifact' || card.type?.startsWith('Artifact')) return 'A';
  const c = card.color as FrameKey | undefined;
  return c && 'WUBRG'.includes(c) ? c : 'A';
}

/** Type line text. Uses an ASCII double hyphen as the separator. */
export function typeLineOf(card: { type?: string; subtype?: string }): string {
  return card.subtype ? `${card.type} -- ${card.subtype}` : (card.type ?? '');
}

export type CostToken = { kind: 'sym'; sym: string } | { kind: 'num'; n: string };

/** Tokenise a cost string the same way src/ui/Card/Cost.tsx does, plus X. */
export function parseCost(cost: string | undefined | null): CostToken[] {
  if (!cost) return [];
  const norm = cost.replace(/\{([^}]+)\}/g, '$1').replace(/\//g, '');
  const out: CostToken[] = [];
  let i = 0;
  while (i < norm.length) {
    const ch = norm[i];
    if ('WUBRGC'.includes(ch)) {
      out.push({ kind: 'sym', sym: ch });
      i++;
    } else if (ch === 'X') {
      out.push({ kind: 'num', n: 'X' });
      i++;
    } else if (ch >= '0' && ch <= '9') {
      let n = '';
      while (i < norm.length && norm[i] >= '0' && norm[i] <= '9') { n += norm[i]; i++; }
      out.push({ kind: 'num', n });
    } else {
      i++;
    }
  }
  return out;
}

/** Signature of everything that changes the painted face (not motion). */
export function faceSignature(m: PixiCardModel, w: number, h: number, artUrl: string | null): string {
  return [
    m.kind, m.n, m.c, m.t, m.x, m.f, m.m, m.pt, m.pto, m.dmg, m.sick ? 1 : 0,
    (m.hl ?? []).join(','), m.blocked ? 1 : 0, m.cmp ? 1 : 0,
    Math.round(w), Math.round(h), artUrl ?? '',
  ].join('|');
}

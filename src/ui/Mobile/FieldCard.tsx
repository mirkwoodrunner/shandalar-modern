import { FilCorner } from '../Card/FilCorner';
import { Cost } from '../Card/Cost';
import { CardArtImage } from '../Card/CardArtImage';
import { frameOf } from '../Card/frame';
import type { CardData } from '../Card/types';
import s from './styles.module.css';
import { getDisplayPT, getPow, getTou, isCre as isCreEngine } from '../../engine/DuelCore.js';
import { pixiAttr, frameKeyOf, typeLineOf, type PixiHighlight } from '../Pixi/model';

interface FieldCardProps {
  card: CardData;
  selected?: boolean;
  attacking?: boolean;
  density?: 'creature' | 'perm';
  onClick?: () => void;
  isTarget?: boolean;
  isPendingAttackerTarget?: boolean;
  isBlockerSelected?: boolean;
  isAssignedBlocker?: boolean;
  state?: any;
}

export function FieldCard({ card, selected, attacking, density = 'creature', onClick, isTarget, isPendingAttackerTarget, isBlockerSelected, isAssignedBlocker, state }: FieldCardProps) {
  const frame = frameOf(card);
  const isCre = isCreEngine(card as any) || (card as any).isAnimatedLand === true;
  const tapped = card.tapped;
  const { power: dispPow, toughness: dispTou } = !isCre
    ? { power: 0, toughness: 0 }
    : state
      ? { power: getPow(card, state), toughness: getTou(card, state) }
      : getDisplayPT(card);
  const w = density === 'perm' ? 50 : 64;
  const h = density === 'perm' ? 70 : 90;
  const nameFontSize = density === 'perm' ? 5.5 : 6.5;
  const typeFontSize = density === 'perm' ? 5 : 5.5;
  const ptFontSize = density === 'perm' ? 8.5 : 8.5;

  const borderColor =
    isTarget               ? '#ff7040'
    : isPendingAttackerTarget ? 'rgba(80,140,255,.9)'
    : isBlockerSelected    ? '#4080ff'
    : isAssignedBlocker    ? 'rgba(80,140,255,.55)'
    : selected             ? 'var(--brass)'
    : attacking            ? 'var(--opp)'
    : frame.bd;

  const boxShadow =
    isTarget               ? '0 0 12px rgba(255,80,32,.7), inset 0 0 12px rgba(0,0,0,.5)'
    : isPendingAttackerTarget ? '0 0 10px rgba(80,140,255,.6), inset 0 0 10px rgba(0,0,0,.5)'
    : isBlockerSelected    ? '0 0 12px rgba(64,128,255,.8), inset 0 0 12px rgba(0,0,0,.5)'
    : isAssignedBlocker    ? '0 0 6px rgba(64,128,255,.4), inset 0 0 10px rgba(0,0,0,.5)'
    : selected             ? '0 0 10px rgba(255,208,96,.53), inset 0 0 12px rgba(0,0,0,.5)'
    : attacking            ? '0 0 8px rgba(232,84,32,.7), inset 0 0 12px rgba(0,0,0,.5)'
    : '0 2px 5px rgba(0,0,0,.7), inset 0 0 10px rgba(0,0,0,.4)';

  const hl: PixiHighlight[] = [];
  if (isTarget) hl.push('target');
  if (isPendingAttackerTarget) hl.push('attacker-target');
  if (isBlockerSelected) hl.push('blocker-pending');
  if (isAssignedBlocker) hl.push('blocker');
  if (selected) hl.push('selected');
  if (attacking) hl.push('attacking');
  const pixi = pixiAttr({
    k: card.iid, kind: 'card', z: 'bf', cmp: density === 'perm',
    n: card.name, c: card.cost, t: typeLineOf(card), x: card.text, f: frameKeyOf(card),
    pt: isCre ? `${dispPow}/${dispTou}` : undefined,
    pto: (card.damage ?? 0) > 0 ? 'hurt' : (dispPow !== (card.power ?? 0) || dispTou !== (card.toughness ?? 0)) ? 'buff' : 'base',
    dmg: card.damage ?? 0, sick: !!(isCre && card.summoningSick), tap: !!tapped, hl,
  });

  return (
    <div
      className={s.fieldCard}
      onClick={onClick}
      data-iid={card.iid}
      data-testid={`bf-card-${card.iid}`}
      {...pixi}
      style={{
        width: w,
        height: h,
        background: `linear-gradient(155deg, ${frame.bg}, var(--bg-deep) 75%)`,
        border: `1.5px solid ${borderColor}`,
        boxShadow,
        transform: tapped ? 'rotate(90deg)' : 'none',
      }}
    >
      <FilCorner corner="tl" color={frame.glow} />
      <FilCorner corner="tr" color={frame.glow} />
      <FilCorner corner="bl" color={frame.glow} />
      <FilCorner corner="br" color={frame.glow} />

      <div
        className={s.fieldName}
        style={{ background: `linear-gradient(90deg, ${frame.bd}55, ${frame.bd}22)`, borderBottomColor: `${frame.bd}88` }}
      >
        <span className={s.fieldNameText} style={{ fontSize: nameFontSize }}>{card.name}</span>
        {card.cost && density !== 'perm' && <Cost cost={card.cost} size={7} />}
      </div>

      <div className={s.fieldArt} style={{ border: `1px solid ${frame.bd}aa` }}>
        <CardArtImage cardName={card.name} frameColor={frame.glow} />
      </div>

      <div
        className={s.fieldType}
        style={{ background: `linear-gradient(90deg, ${frame.bd}33, transparent)`, borderTop: `1px solid ${frame.bd}66`, fontSize: typeFontSize, color: frame.parch }}
      >
        {card.subtype ? `${card.type} — ${card.subtype}` : card.type}
      </div>

      {isCre && (
        <div
          className={s.ptBadge}
          style={{ border: `1px solid ${frame.bd}`, fontSize: ptFontSize, color: (card.damage ?? 0) > 0
            ? 'var(--log-damage)'
            : (dispPow !== (card.power ?? 0) || dispTou !== (card.toughness ?? 0))
              ? 'var(--brass-hi)'
              : 'var(--ink-parchment)' }}
        >
          {dispPow}/{dispTou}
        </div>
      )}

      {isCre && card.summoningSick && (
        <div className={s.summonVeil}>
          <span className={s.summonText}>SUMMONING</span>
        </div>
      )}
    </div>
  );
}

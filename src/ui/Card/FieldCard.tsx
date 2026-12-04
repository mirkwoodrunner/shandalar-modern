import { memo } from 'react';
import { Cost } from './Cost';
import { FilCorner } from './FilCorner';
import { CardArtImage } from './CardArtImage';
import { frameOf } from './frame';
import type { CardData } from './types';
import styles from './FieldCard.module.css';
import { getDisplayPT, getPow, getTou, isCre as isCreEngine } from '../../engine/DuelCore.js';
import { pixiAttr, frameKeyOf, typeLineOf, type PixiHighlight } from '../Pixi/model';

interface FieldCardProps {
  card: CardData;
  selected?: boolean;
  attacking?: boolean;
  tapped?: boolean;
  casting?: boolean;
  sm?: boolean;
  onClick?: () => void;
  state?: any;
  /** Pixi board only: blocker highlight from the combat UI. */
  blockerState?: 'pending' | 'committed' | null;
  /** Pixi board only: attacker that has a blocker. */
  blocked?: boolean;
}

function FieldCardInner({ card, selected, attacking, tapped, casting, sm = false, onClick, state, blockerState, blocked }: FieldCardProps) {
  const frame = frameOf(card);
  const w = sm ? 78 : 96;
  const h = sm ? 109 : 134;
  const isCre = isCreEngine(card as any) || (card as any).isAnimatedLand === true;
  const fontSize = sm ? 7.5 : 8.5;
  // Full-state P/T (Layers 7a-7c: CDAs, animated-land P/T, lord/anthem effects
  // like Goblin King) when the caller passes a duel state. Falls back to the
  // old no-state approximation if state isn't supplied.
  const { power: dispPow, toughness: dispTou } = !isCre
    ? { power: 0, toughness: 0 }
    : state
      ? { power: getPow(card, state), toughness: getTou(card, state) }
      : getDisplayPT(card);

  const borderColor = casting ? 'var(--brass-hi)' : selected ? 'var(--brass)' : attacking ? 'var(--opp)' : frame.bd;
  const boxShadow = casting
    ? `0 0 20px var(--brass-glow), 0 0 6px var(--brass-hi), inset 0 0 18px rgba(0,0,0,.5)`
    : selected
    ? `0 0 14px var(--brass-glow), 0 0 4px var(--brass), inset 0 0 18px rgba(0,0,0,.5)`
    : attacking
    ? `0 0 12px rgba(196,80,64,.7), inset 0 0 18px rgba(0,0,0,.5)`
    : `0 3px 8px rgba(0,0,0,.7), inset 0 0 14px rgba(0,0,0,.4)`;

  const hl: PixiHighlight[] = [];
  if (selected) hl.push('selected');
  if (blockerState === 'pending') hl.push('blocker-pending');
  if (blockerState === 'committed') hl.push('blocker');
  if (attacking) hl.push('attacking');
  const pixi = pixiAttr({
    k: card.iid, kind: 'card', z: 'bf',
    n: card.name, c: card.cost, t: typeLineOf(card), x: card.text, f: frameKeyOf(card),
    pt: isCre ? `${dispPow}/${dispTou}` : undefined,
    pto: (card.damage ?? 0) > 0 ? 'hurt' : (dispPow !== (card.power ?? 0) || dispTou !== (card.toughness ?? 0)) ? 'buff' : 'base',
    dmg: card.damage ?? 0, sick: !!(card.summoningSick && isCre), tap: !!tapped,
    hl, flash: !!casting, blocked: !!blocked,
  });

  return (
    <div
      className={styles.card}
      onClick={onClick}
      data-iid={card.iid}
      data-testid={`bf-card-${card.iid}`}
      {...pixi}
      title={`${card.name}\n${card.text ?? ''}`}
      style={{
        width: w,
        height: h,
        background: `linear-gradient(155deg, ${frame.bg}, #0a0806 75%)`,
        border: `2px solid ${borderColor}`,
        boxShadow,
        transform: tapped ? 'rotate(90deg)' : 'none',
        padding: 3,
      }}
    >
      <FilCorner corner="tl" color={frame.glow} />
      <FilCorner corner="tr" color={frame.glow} />
      <FilCorner corner="bl" color={frame.glow} />
      <FilCorner corner="br" color={frame.glow} />

      <div
        className={styles.nameBar}
        style={{
          background: `linear-gradient(90deg, ${frame.bd}55, ${frame.bd}22)`,
          borderBottomColor: `${frame.bd}88`,
        }}
      >
        <span className={styles.cardName} style={{ fontSize }}>
          {card.name}
        </span>
        {card.cost && <Cost cost={card.cost} size={sm ? 9 : 10} />}
      </div>

      <div
        className={styles.artWindow}
        style={{ border: `1px solid ${frame.bd}aa`, boxShadow: 'inset 0 0 8px rgba(0,0,0,.7)' }}
      >
        <CardArtImage cardName={card.name} frameColor={frame.glow} />
      </div>

      <div
        className={styles.typeBar}
        style={{
          background: `linear-gradient(90deg, ${frame.bd}33, transparent)`,
          borderTopColor: `${frame.bd}66`,
          borderBottomColor: `${frame.bd}66`,
          fontSize: sm ? 6.5 : 7.5,
          color: frame.parch,
        }}
      >
        {card.subtype ? `${card.type} — ${card.subtype}` : card.type}
      </div>

      <div className={styles.textBox} style={{ minHeight: sm ? 16 : 22, fontSize: sm ? 6 : 7 }}>
        {card.text ?? ''}
      </div>

      {(card.damage ?? 0) > 0 && (
        <div style={{
          position: 'absolute',
          top: 4,
          right: 4,
          background: 'rgba(180,20,20,0.85)',
          color: '#fff',
          borderRadius: '50%',
          width: 22,
          height: 22,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 9,
          fontWeight: 'bold',
          fontFamily: "'Fira Code', monospace",
          border: '1px solid #ff4444',
          zIndex: 10,
          boxShadow: '0 0 4px rgba(255,0,0,0.5)',
          flexShrink: 0,
        }}>
          🩸{card.damage}
        </div>
      )}

      {isCre && (
        <div
          className={styles.ptPlaque}
          style={{
            border: `1px solid ${frame.bd}`,
            fontSize: sm ? 9.5 : 11,
            color: (card.damage ?? 0) > 0
              ? 'var(--opp)'
              : (dispPow !== (card.power ?? 0) || dispTou !== (card.toughness ?? 0))
                ? 'var(--brass-hi)'
                : '#f0e4b8',
          }}
        >
          {dispPow}/{dispTou}
        </div>
      )}

      {card.summoningSick && isCre && (
        <div className={styles.summoningOverlay}>
          <span className={styles.summoningLabel}>SUMMONING</span>
        </div>
      )}
    </div>
  );
}

export const FieldCard = memo(FieldCardInner);

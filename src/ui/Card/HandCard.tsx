import React, { memo } from 'react';
import { Cost } from './Cost';
import { FilCorner } from './FilCorner';
import { CardArtImage } from './CardArtImage';
import { frameOf } from './frame';
import type { CardData } from './types';
import styles from './HandCard.module.css';
import { pixiAttr, frameKeyOf, typeLineOf } from '../Pixi/model';

interface HandCardProps extends React.HTMLAttributes<HTMLDivElement> {
  card: CardData;
  selected?: boolean;
  playable?: boolean;
  fanAngle?: number;
  fanY?: number;
  onClick?: () => void;
  /** Leave this card out of the Pixi board (cards shown inside modals). */
  noPixi?: boolean;
}

function HandCardInner({ card, selected, playable, fanAngle = 0, fanY = 0, onClick, noPixi = false, ...rest }: HandCardProps) {
  const frame = frameOf(card);

  const borderColor = selected ? 'var(--brass)' : playable ? 'var(--you)' : frame.bd;
  const boxShadow = selected
    ? `0 0 18px rgba(196,160,64,.6), 0 -6px 22px rgba(255,208,96,.25), 0 6px 14px rgba(0,0,0,.7)`
    : playable
    ? `0 0 10px rgba(122,184,74,.45), 0 6px 14px rgba(0,0,0,.7)`
    : `0 6px 14px rgba(0,0,0,.8), inset 0 0 12px rgba(0,0,0,.4)`;

  const transform = selected
    ? `rotate(${fanAngle}deg) translateY(${fanY - 28}px) scale(1.08)`
    : `rotate(${fanAngle}deg) translateY(${fanY}px)`;

  return (
    <div
      className={styles.card}
      onClick={onClick}
      data-iid={card.iid}
      title={`${card.name}\n${card.text ?? ''}`}
      {...(noPixi ? {} : pixiAttr({
        k: card.iid, kind: 'card', z: 'hand',
        n: card.name, c: card.cost, t: typeLineOf(card), x: card.text, f: frameKeyOf(card),
        pt: (card.type === 'Creature' || card.type?.startsWith('Creature')) ? `${card.power}/${card.toughness}` : undefined,
        hl: selected ? ['selected'] : playable ? ['playable'] : [],
        rot: fanAngle, s: selected ? 1.08 : 1,
      }))}
      {...rest}
      style={{
        background: `linear-gradient(155deg, ${frame.bg}, #0a0806 80%)`,
        border: `2px solid ${borderColor}`,
        boxShadow,
        transform,
        zIndex: selected ? 100 : undefined,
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
        <span className={styles.cardName}>{card.name}</span>
        {card.cost && <Cost cost={card.cost} size={10} />}
      </div>

      <div
        className={styles.artWindow}
        style={{ border: `1px solid ${frame.bd}aa` }}
      >
        <CardArtImage cardName={card.name} frameColor={frame.glow} />
      </div>

      <div
        className={styles.typeBar}
        style={{
          background: `linear-gradient(90deg, ${frame.bd}33, transparent)`,
          borderTopColor: `${frame.bd}66`,
          borderBottomColor: `${frame.bd}66`,
          color: frame.parch,
        }}
      >
        {card.subtype ? `${card.type} — ${card.subtype}` : card.type}
      </div>

      <div className={styles.textBox}>{card.text ?? ''}</div>

      {(card.type === 'Creature' || card.type?.startsWith('Creature')) && (
        <div
          className={styles.ptPlaque}
          style={{ border: `1px solid ${frame.bd}` }}
        >
          {card.power}/{card.toughness}
        </div>
      )}

      {playable && !selected && <div className={styles.playableStrip} />}
    </div>
  );
}

export const HandCard = memo(HandCardInner);

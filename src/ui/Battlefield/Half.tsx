import React from 'react';
import { FieldCard } from '../Card/FieldCard';
import { LandPip } from '../Card/LandPip';
import { EnchantedCardSlot } from '../Card/EnchantedCardSlot';
import type { CardData } from '../Card/types';
import { isLand as isLandEngine, isCre as isCreEngine, getEffectiveBlockers } from '../../engine/DuelCore.js';

interface HalfProps {
  side: 'you' | 'opp';
  cards: CardData[];
  selCard: string | null;
  selTgt: string | null;
  attackers: string[];
  flashIids?: Set<string>;
  pendingBlockerIid?: string | null;
  blockers?: Record<string, string>;
  onCardClick?: (card: CardData) => void;
  onCardHover?: (iid: string | null) => void;
  state?: any;
}

const ROW_LABEL: React.CSSProperties = {
  fontSize: 8,
  fontFamily: 'var(--font-display)',
  letterSpacing: 1.5,
  marginBottom: 3,
  flexShrink: 0,
  textTransform: 'uppercase' as const,
};

export function Half({ side, cards, selCard, selTgt, attackers, flashIids, pendingBlockerIid, blockers, onCardClick, onCardHover, state }: HalfProps) {
  const isOpp = side === 'opp';
  // A land turned into a creature by a type-changing static effect (Living
  // Lands, Kormus Bell) or by Mishra's Factory's own isAnimatedLand toggle
  // renders in the creature row, not the land row, so it isn't shown twice.
  const isCreatureCard = (c: CardData): boolean =>
    isCreEngine(c as any) || (c as any).isAnimatedLand === true;

  const isLandCard = (c: CardData): boolean =>
    isLandEngine(c as any) && !isCreatureCard(c);

  const lands            = cards.filter(isLandCard);
  const nonLands         = cards.filter(c => !isLandCard(c));
  const creatures        = nonLands.filter(isCreatureCard);
  const nonCreaturePerms = nonLands.filter(c => !isCreatureCard(c));

  const landLabelColor  = isOpp ? 'var(--ink-faint)' : '#6a8848';
  const perm1LabelColor = isOpp ? 'var(--ink-faint)' : '#8a7040';
  const perm2LabelColor = isOpp ? 'var(--ink-faint)' : '#607070';
  const landBorderColor = isOpp ? 'rgba(120,90,40,.15)' : 'rgba(80,140,40,.2)';
  const landLabel = isOpp ? `LANDS (${lands.length})` : `YOUR LANDS (${lands.length})`;

  const isSelected = (iid: string) => {
    if (pendingBlockerIid && isOpp) {
      return attackers.includes(iid);
    }
    return selCard === iid || selTgt === iid;
  };

  // Iids being blocked: values in the blockers map (attacker iids)
  const blockedAttackerIids = blockers ? new Set(Object.values(blockers)) : new Set<string>();
  // Iids commited as blockers: keys in the blockers map
  const committedBlockerIids = blockers ? new Set(Object.keys(blockers)) : new Set<string>();

  const renderCardRow = (rowCards: CardData[], allowAttacking = false) => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignContent: 'flex-start' }}>
      {rowCards.map(c => {
        const cardW = isOpp ? 78 : 96;
        const cardH = isOpp ? 109 : 134;
        const enchantments = (c as any).enchantments ?? [];
        const isPendingBlocker = !isOpp && c.iid === pendingBlockerIid;
        // Blaze of Glory: a flagged creature never gets an entry in the
        // `blockers` dict (its extra coverage is read-time synthesis, not a
        // stored assignment -- see getEffectiveBlockers/getBlockerRecipients
        // in DuelCore.js), so both checks fall back to state-driven queries
        // when the plain dict-based check misses.
        const isCommittedBlocker = !isOpp && (committedBlockerIids.has(c.iid) || (c as any).blocksAllAttackers === true);
        const isBlockedAttacker = isOpp && (blockedAttackerIids.has(c.iid) || (state && getEffectiveBlockers(state, c.iid).length > 0));
        return (
          <div
            key={c.iid}
            style={{ position: 'relative' }}
            onMouseEnter={() => onCardHover?.(c.iid)}
            onMouseLeave={() => onCardHover?.(null)}
          >
            <EnchantedCardSlot
              cardWidth={cardW}
              cardHeight={cardH}
              enchantments={enchantments}
              isMobile={false}
            >
              <div style={isPendingBlocker ? { outline: '2px solid #4de8d0', borderRadius: 4 } : isCommittedBlocker ? { outline: '2px solid rgba(77,232,208,.45)', borderRadius: 4 } : undefined}>
                <FieldCard
                  card={c}
                  sm={isOpp}
                  selected={isSelected(c.iid)}
                  attacking={allowAttacking && attackers.includes(c.iid)}
                  tapped={c.tapped}
                  casting={flashIids?.has(c.iid)}
                  onClick={() => onCardClick?.(c)}
                  state={state}
                  blockerState={isPendingBlocker ? 'pending' : isCommittedBlocker ? 'committed' : null}
                  blocked={!!isBlockedAttacker}
                />
              </div>
            </EnchantedCardSlot>
            {isBlockedAttacker && (
              <div style={{
                position: 'absolute', top: 2, left: '50%', transform: 'translateX(-50%)',
                background: 'rgba(77,232,208,.85)', color: '#000',
                fontSize: 7, fontWeight: 700, fontFamily: 'var(--font-display)',
                letterSpacing: 1, padding: '1px 4px', borderRadius: 2,
                pointerEvents: 'none', whiteSpace: 'nowrap',
              }}>
                BLOCKED
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  const landRow = (
    <div style={{
      flexShrink: 0,
      padding: '5px 14px 4px',
      borderBottom: isOpp ? `1px dashed ${landBorderColor}` : undefined,
      borderTop: isOpp ? undefined : `1px dashed ${landBorderColor}`,
      background: 'rgba(0,0,0,.25)',
    }}>
      <div style={{ ...ROW_LABEL, color: landLabelColor }}>{landLabel}</div>
      <div style={{ display: 'flex', gap: 4, minHeight: 36 }}>
        {lands.map(c => (
          <LandPip
            key={c.iid}
            card={c}
            tapped={c.tapped}
            selected={isSelected(c.iid)}
            flashing={flashIids?.has(c.iid)}
            isPlayer={!isOpp}
            onClick={() => onCardClick?.(c)}
          />
        ))}
      </div>
    </div>
  );

  const permanentsArea = (
    <div style={{
      flex: isOpp ? undefined : 1,
      padding: '6px 14px 8px',
      minHeight: isOpp ? 130 : undefined,
      display: 'flex',
      flexDirection: 'column',
      gap: 8,
      overflow: 'auto',
    }}>
      {creatures.length > 0 && (
        <div>
          <div style={{ ...ROW_LABEL, color: perm1LabelColor }}>
            {isOpp ? `CREATURES (${creatures.length})` : `YOUR CREATURES (${creatures.length})`}
          </div>
          {renderCardRow(creatures, true)}
        </div>
      )}
      {nonCreaturePerms.length > 0 && (
        <div>
          <div style={{ ...ROW_LABEL, color: perm2LabelColor }}>
            {isOpp ? `SPELLS / ARTIFACTS (${nonCreaturePerms.length})` : `YOUR SPELLS / ARTIFACTS (${nonCreaturePerms.length})`}
          </div>
          {renderCardRow(nonCreaturePerms)}
        </div>
      )}
      {creatures.length === 0 && nonCreaturePerms.length === 0 && (
        <span style={{ fontSize: 9, color: 'var(--ink-faint)', fontStyle: 'italic' }}>—</span>
      )}
    </div>
  );

  // Height allocation. Both halves start from their content height and, when
  // the battlefield is short, both give up space in proportion to it. The
  // opponent's half used to be flexShrink: 0 with visible overflow (so it could
  // never go below its content) while the player's half was flex: 1 with a zero
  // basis (so it got only the leftover): every pixel of squeeze came out of the
  // player's half. Only the player's half grows into spare height, as before.
  return (
    <div style={{
      flex: isOpp ? '0 1 auto' : '1 1 auto',
      background: isOpp
        ? 'linear-gradient(180deg, rgba(40,16,8,.5), rgba(20,8,6,.6))'
        : 'linear-gradient(180deg, rgba(20,28,12,.5), rgba(14,18,8,.6))',
      borderBottom: isOpp ? '1px solid rgba(120,90,40,.2)' : undefined,
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden',
      minHeight: 0,
    }}>
      {isOpp ? (
        <>
          {landRow}
          {permanentsArea}
        </>
      ) : (
        <>
          {permanentsArea}
          {landRow}
        </>
      )}
    </div>
  );
}

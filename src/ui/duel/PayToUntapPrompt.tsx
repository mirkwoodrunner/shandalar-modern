// src/ui/duel/PayToUntapPrompt.tsx
// Upkeep choice for "you may pay [cost]. If you do, untap this" (Mana Vault,
// Island Fish Jasconius). Shared between DuelScreen and DuelScreenMobile.
// A strip across the top, not a full overlay: the player has to be able to tap
// lands for the cost while it is open.

export function PayToUntapPrompt({ cardName, cost, canPay, onResolve }: {
  cardName: string; cost: string; canPay: boolean; onResolve: (choice: string) => void;
}) {
  return (
    <div data-testid="pay-to-untap-prompt" style={{
      position: 'fixed', top: 60, left: '50%', transform: 'translateX(-50%)', zIndex: 1000,
      display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 10,
      maxWidth: '92vw', padding: '10px 16px', borderRadius: 6,
      border: '2px solid #c4a040', background: 'rgba(10,20,10,0.97)',
      color: '#ccc', fontFamily: 'var(--font-display)', fontSize: 13,
    }}>
      <span>Untap {cardName}? Tap mana for {`{${cost}}`} first.</span>
      <button className="mana-choice-btn" data-testid="pay-to-untap-pay" disabled={!canPay} onClick={() => onResolve('PAY')}>
        Pay {`{${cost}}`}
      </button>
      <button className="mana-choice-btn" data-testid="pay-to-untap-decline" onClick={() => onResolve('DECLINE')}>
        Leave it tapped
      </button>
    </div>
  );
}

// Mounts the PixiJS board renderer over a duel screen.
//
// Default on. `?board=dom` keeps the old DOM-drawn board (escape hatch for
// debugging and for comparing). If WebGL is unavailable the DOM board simply
// stays visible: the DOM cards are only hidden once the canvas is live.

import { useEffect, useRef } from 'react';

const ACTIVE_ATTR = 'data-pixi-board';
const STYLE_ID = 'pixi-board-style';

// While the Pixi board is live, the DOM cards stay in the layout (they hold
// space, take clicks and carry data-testids) but draw nothing. Transitions
// are switched off so their boxes jump straight to the final spot and the
// Pixi springs do all of the animating.
const HIDE_DOM_CARDS_CSS = `
html[${ACTIVE_ATTR}="on"] [data-pixi] {
  opacity: 0 !important;
  transition: none !important;
}`;

function ensureStyle(): void {
  if (document.getElementById(STYLE_ID)) return;
  const el = document.createElement('style');
  el.id = STYLE_ID;
  el.textContent = HIDE_DOM_CARDS_CSS;
  document.head.appendChild(el);
}

export function pixiBoardDisabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return new URLSearchParams(window.location.search).get('board') === 'dom';
  } catch {
    return false;
  }
}

export function PixiBoardLayer() {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (pixiBoardDisabled() || !hostRef.current) return;
    let cancelled = false;
    let renderer: { destroy(): void } | null = null;
    const host = hostRef.current;
    const reducedMotion = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    import('./BoardRenderer')
      .then(async ({ BoardRenderer }) => {
        if (cancelled) return;
        const r = new BoardRenderer({ host, reducedMotion });
        renderer = r;
        const ok = await r.start();
        if (ok && !cancelled) {
          ensureStyle();
          document.documentElement.setAttribute(ACTIVE_ATTR, 'on');
        }
      })
      .catch(err => {
        console.warn('[PixiBoard] failed to load, keeping DOM board:', err);
      });

    return () => {
      cancelled = true;
      document.documentElement.removeAttribute(ACTIVE_ATTR);
      renderer?.destroy();
    };
  }, []);

  return (
    <div
      ref={hostRef}
      data-testid="pixi-board-layer"
      style={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 30 }}
    />
  );
}

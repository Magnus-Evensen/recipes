import { useMobileLayout } from './useMobileLayout';
import { useLayoutEffect, useRef, useState, type ReactNode, type TouchEvent } from 'react';
import { jumpToPosition } from '../lib/smoothScroll';

const sections = [
  { id: 'ingredients', label: 'Ingredients' },
  { id: 'steps', label: 'Steps' },
  { id: 'nutrition', label: 'Nutrition' },
] as const;

export function RecipeSections({ children }: { children: ReactNode }) {
  const container = useRef<HTMLDivElement>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const mobile = useMobileLayout();
  const offsets = useRef<number[]>([]);
  const pending = useRef(false);
  const touch = useRef<{ x: number; y: number } | null>(null);

  // Measure the non-sticky wrapper. Its top stays at the same point in the
  // recipe even when changing to a short panel clamps the document scroll.
  function origin() {
    const header = document.querySelector('.site-header')?.getBoundingClientRect().height ?? 0;
    return window.scrollY + container.current!.getBoundingClientRect().top - header;
  }

  function switchTo(next: number) {
    if (next === active || !sections[next]) return;
    offsets.current[active] = window.scrollY - origin();
    pending.current = true;
    setActive(next);
  }

  useLayoutEffect(() => {
    if (!pending.current) return;
    pending.current = false;
    jumpToPosition(origin() + (offsets.current[active] ?? 0));
  }, [active]);

  function startSwipe(event: TouchEvent) {
    touch.current = null;
    if (!tabs.current?.offsetHeight || event.touches.length !== 1 || (event.target as Element).closest('input,textarea,select')) return;
    const { clientX: x, clientY: y } = event.touches[0];
    // Leave the browser's back/forward gestures alone.
    if (x > 22 && x < window.innerWidth - 22) touch.current = { x, y };
  }

  function finishSwipe(event: TouchEvent) {
    const start = touch.current;
    touch.current = null;
    if (!start || event.touches.length || !window.getSelection()?.isCollapsed) return;
    const end = event.changedTouches[0];
    const dx = end.clientX - start.x;
    const dy = end.clientY - start.y;
    if (Math.abs(dx) >= 48 && Math.abs(dx) > 1.5 * Math.abs(dy)) {
      switchTo(active + (dx < 0 ? 1 : -1));
    }
  }

  return (
    <div className="rp-cooking" ref={container} data-section={mobile ? sections[active].id : undefined}
      onTouchStart={startSwipe} onTouchEnd={finishSwipe} onTouchCancel={() => { touch.current = null; }}>
      {mobile && (
        <div className="rp-tabs" ref={tabs} role="tablist" aria-label="Recipe sections">
          {sections.map(({ id, label }, i) => (
            <button key={id} type="button" id={`tab-${id}`} role="tab" aria-selected={active === i}
              aria-controls="recipe-panel" tabIndex={active === i ? 0 : -1}
              onClick={() => switchTo(i)}
              onKeyDown={event => {
                const last = sections.length - 1;
                const next = event.key === 'ArrowRight' ? (i === last ? 0 : i + 1)
                  : event.key === 'ArrowLeft' ? (i === 0 ? last : i - 1)
                  : event.key === 'Home' ? 0 : event.key === 'End' ? last : -1;
                if (next < 0) return;
                event.preventDefault();
                switchTo(next);
                tabs.current?.querySelectorAll('button')[next].focus({ preventScroll: true });
              }}
            >{label}</button>
          ))}
        </div>
      )}
      <div id="recipe-panel" role={mobile ? 'tabpanel' : undefined} tabIndex={mobile ? 0 : undefined}
        aria-labelledby={mobile ? `tab-${sections[active].id}` : undefined}>
        {children}
      </div>
    </div>
  );
}

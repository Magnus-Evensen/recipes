// Shared pieces of the recipe format — used by the recipe page and the feast page.
import { Fragment, useState, useRef, useEffect } from 'react';
import type { CSSProperties, Dispatch, ReactNode, Ref, SetStateAction } from 'react';
import { ChefHat, ArrowLeft, Check, Minus, Plus } from 'lucide-react';
import { scaleIngredient } from '../lib/quantity.mjs';
import { parseIngredientSections } from '../lib/ingredientSections.mjs';

// ── Style constants ───────────────────────────────────────────────────────────

export const SERIF = "'EB Garamond', Georgia, serif";

export const EYEBROW: CSSProperties = {
  fontFamily: SERIF,
  fontWeight: 600,
  fontSize: 'var(--text-eyebrow)',
  textTransform: 'uppercase',
  letterSpacing: '0.24em',
  color: 'var(--color-oxblood)',
  margin: 0,
};

export const HAIRLINE: CSSProperties = {
  border: 'none',
  borderTop: '1px solid var(--color-hairline)',
  margin: 0,
};

const PLATE_HAIRLINE: CSSProperties = {
  border: 'none',
  borderTop: '1px solid var(--color-plate-hairline)',
  margin: 0,
};

// Annotate-mode affordance: dotted oxblood outline on a tappable anchor
export const ARMED: CSSProperties = { cursor: 'pointer', outline: '1px dotted var(--color-oxblood)', outlineOffset: 3 };

export const fmtMin = (m: number) =>
  m >= 60 ? `${Math.floor(m / 60)} h ${m % 60 ? (m % 60) + ' min' : ''}`.trim() : `${m} min`;

// ── Timers: persistence + chime ───────────────────────────────────────────────

export interface StepTimer {
  id: string;        // `${slug}:${stepIndex}:${segIndex}`
  slug: string;
  stepIndex: number;
  label: string;
  endsAt: number;    // epoch ms
  minutes: number;
  chimed?: boolean;
}

const TIMERS_KEY = 'recipes:timers';

function loadTimers(slug: string): StepTimer[] {
  try {
    const all = JSON.parse(localStorage.getItem(TIMERS_KEY) ?? '[]') as StepTimer[];
    // keep this recipe's timers; drop anything finished over an hour ago
    return all.filter((t) => t.slug === slug && t.endsAt > Date.now() - 3_600_000);
  } catch { return []; }
}

function saveTimers(slug: string, timers: StepTimer[]) {
  try {
    const others = (JSON.parse(localStorage.getItem(TIMERS_KEY) ?? '[]') as StepTimer[])
      .filter((t) => t.slug !== slug);
    localStorage.setItem(TIMERS_KEY, JSON.stringify([...others, ...timers]));
  } catch {}
}

function chime() {
  try {
    const ctx = new AudioContext();
    [0, 0.35, 0.7].forEach((t, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain); gain.connect(ctx.destination);
      osc.frequency.value = i === 2 ? 1174 : 880;
      gain.gain.setValueAtTime(0.001, ctx.currentTime + t);
      gain.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.3);
      osc.start(ctx.currentTime + t); osc.stop(ctx.currentTime + t + 0.32);
    });
    setTimeout(() => ctx.close().catch(() => {}), 1500);
  } catch {}
}

function fmtCountdown(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
    : `${m}:${String(sec).padStart(2, '0')}`;
}

/** Tap-to-start step timers for one step list; `slug` namespaces them in localStorage */
export function useStepTimers(slug: string) {
  const [timers, setTimers] = useState<StepTimer[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const didMount = useRef(false);

  useEffect(() => { setTimers(loadTimers(slug)); }, [slug]);
  useEffect(() => {
    if (!didMount.current) { didMount.current = true; return; }
    saveTimers(slug, timers);
  }, [timers]);

  // 1s tick while any timer is still counting down; stops once all are chimed
  useEffect(() => {
    if (!timers.some((t) => !t.chimed)) return;
    const iv = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(iv);
  }, [timers]);

  // chime once per timer on completion
  useEffect(() => {
    const due = timers.filter((t) => !t.chimed && t.endsAt <= now);
    if (due.length === 0) return;
    chime();
    setTimers((prev) => prev.map((t) => (!t.chimed && t.endsAt <= now ? { ...t, chimed: true } : t)));
  }, [now, timers]);

  function toggleTimer(id: string, stepIndex: number, label: string, minutes: number) {
    setTimers((prev) => {
      const existing = prev.find((t) => t.id === id);
      if (existing) return prev.filter((t) => t.id !== id); // tap again = clear
      return [...prev, { id, slug, stepIndex, label, minutes, endsAt: Date.now() + minutes * 60_000 }];
    });
  }

  return { slug, timers, now, toggleTimer };
}

// ── Step check-off + keep-awake ───────────────────────────────────────────────

/** Checked-off steps (by index) for one step list */
export function useCompleted() {
  const [completed, setCompleted] = useState<Set<number>>(new Set());
  function toggle(i: number) {
    setCompleted((prev) => {
      const next = new Set(prev);
      next.has(i) ? next.delete(i) : next.add(i);
      return next;
    });
  }
  return [completed, toggle] as const;
}

export function KeepAwakeToggle() {
  const [keepAwake, setKeepAwake] = useState(false);
  const wakeLockRef = useRef<any>(null);

  async function toggleWakeLock() {
    if (keepAwake) {
      await wakeLockRef.current?.release();
      wakeLockRef.current = null;
      setKeepAwake(false);
    } else {
      try {
        wakeLockRef.current = await (navigator as any).wakeLock?.request('screen');
        setKeepAwake(true);
      } catch {
        // API not supported — silently ignore
      }
    }
  }

  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer' }}>
      <span style={{ fontFamily: SERIF, fontSize: 'var(--text-meta)', color: 'var(--color-ink-muted)' }}>Keep screen on</span>
      <button
        onClick={toggleWakeLock}
        role="switch"
        aria-checked={keepAwake}
        style={{
          position: 'relative', width: '36px', height: '20px', borderRadius: '999px',
          border: 'none', cursor: 'pointer', padding: 0,
          backgroundColor: keepAwake ? 'var(--color-oxblood)' : 'var(--color-stone)',
          transition: 'background 0.2s', flexShrink: 0,
        }}
      >
        <span style={{
          position: 'absolute', top: '3px', left: keepAwake ? '19px' : '3px',
          width: '14px', height: '14px', borderRadius: '50%', backgroundColor: 'var(--color-paper)',
          transition: 'left 0.2s',
        }} />
      </button>
    </label>
  );
}

// ── Hero: back link + title, image, metadata bar ──────────────────────────────

/** Back link through the metadata fit the first screen; the image takes what's left.
    svh = the viewport with a phone's browser bars showing. */
export function RecipeHero({ backHref, backLabel, title, titleStyle, onTitleClick, image, tags, children }: {
  backHref: string;
  backLabel: string;
  title: string;
  titleStyle?: CSSProperties;
  onTitleClick?: () => void;
  /** Full image URL (base path included), or null for the placeholder */
  image: string | null;
  tags: string[];
  /** MetaItems for the metadata bar */
  children: ReactNode;
}) {
  return (
    <div className="rp-hero" style={{ minHeight: 'calc(100svh - var(--header-h) - 60px)', display: 'flex', flexDirection: 'column' }}>

      {/* Back + title */}
      <div style={{ maxWidth: '900px', margin: '0 auto', padding: 'var(--space-xl) var(--space-lg) var(--space-lg)', width: '100%', flexShrink: 0 }}>
        <a
          href={backHref}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: 'var(--color-ink-muted)', textDecoration: 'none', marginBottom: 'var(--space-lg)', ...EYEBROW }}
        >
          <ArrowLeft size={13} />
          {backLabel}
        </a>
        <h1
          onClick={onTitleClick}
          style={{
            fontSize: 'var(--text-title)', color: 'var(--color-ink)', margin: 0, lineHeight: 1.1,
            fontFamily: SERIF, fontWeight: 500,
            ...titleStyle,
          }}
        >
          {title}
        </h1>
      </div>

      {/* Hero image */}
      <div className="rp-photo" style={{ flex: 1, overflow: 'hidden', minHeight: 0, position: 'relative' }}>
        {image ? (
          <img
            src={image}
            alt={title}
            style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
          />
        ) : (
          <div style={{ position: 'absolute', inset: 0, backgroundColor: 'var(--color-stone)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <ChefHat size={48} color="var(--color-ink-muted)" />
          </div>
        )}
      </div>

      {/* Metadata bar */}
      <div style={{ flexShrink: 0, borderBottom: '1px solid var(--color-hairline)', backgroundColor: 'var(--color-paper)' }}>
        <div className="rp-meta" style={{ maxWidth: '900px', margin: '0 auto', padding: 'var(--space-lg) var(--space-lg)', display: 'flex', flexWrap: 'wrap', gap: 'var(--space-xl)', alignItems: 'center' }}>
          {children}

          {/* Tags — quiet muted text, never pills (olive is hover/seasonal-only) */}
          <p style={{ margin: '0 0 0 auto', fontSize: 'var(--text-eyebrow)', textTransform: 'uppercase', letterSpacing: '0.18em', color: 'var(--color-ink-muted)', fontFamily: SERIF, fontWeight: 600 }}>
            {tags.filter(Boolean).slice(0, 3).join(' · ')}
          </p>
        </div>
      </div>
    </div>
  );
}

export function MetaItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p style={{
        fontFamily: SERIF,
        fontWeight: 600,
        fontSize: 'var(--text-eyebrow)',
        textTransform: 'uppercase',
        letterSpacing: '0.24em',
        color: 'var(--color-oxblood)',
        margin: '0 0 4px',
      }}>
        {label}
      </p>
      <p style={{
        fontFamily: SERIF,
        fontSize: 'var(--text-body)',
        fontWeight: 500,
        color: 'var(--color-ink)',
        margin: 0,
      }}>
        {value}
      </p>
    </div>
  );
}

// ── Ingredient plate ──────────────────────────────────────────────────────────

/** The printed plate: solid oxblood, paper type, print grammar (squared, flat,
    no border/shadow). Holds the eyebrow, the servings stepper and the list. */
export function IngredientPlate({ ingredients, servings, setServings, ratio, plateRef, style, eyebrowStyle, onEyebrowClick }: {
  /** Flat string array; lines ending with ":" are section headers */
  ingredients: string[];
  servings: number;
  setServings: Dispatch<SetStateAction<number>>;
  /** servings / the recipe's default servings */
  ratio: number;
  plateRef?: Ref<HTMLDivElement>;
  style?: CSSProperties;
  eyebrowStyle?: CSSProperties;
  onEyebrowClick?: () => void;
}) {
  // Parse ingredients into sections (shared with the planner)
  const sections = parseIngredientSections(ingredients);
  const stepperButton: CSSProperties = { background: 'none', border: 'none', cursor: 'pointer', color: 'var(--color-plate-text)', padding: '2px', display: 'flex', lineHeight: 1 };

  return (
    <div className="rp-plate" ref={plateRef} style={{ backgroundColor: 'var(--color-oxblood)', padding: 'var(--space-xl) var(--space-lg)', ...style }}>
      <p
        onClick={onEyebrowClick}
        style={{ ...EYEBROW, color: 'var(--color-plate-text)', marginBottom: 'var(--space-sm)', ...eyebrowStyle }}
      >
        Ingredients
      </p>
      <hr style={PLATE_HAIRLINE} />

      {/* Servings stepper — on the plate (the mid-cooking surface) */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 'var(--space-xs) 0', borderBottom: '1px solid var(--color-plate-hairline)' }}>
        <span style={{ fontFamily: SERIF, fontSize: 'var(--text-meta)', fontWeight: 500, color: 'var(--color-plate-muted)' }}>Servings</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', fontFamily: SERIF, fontWeight: 500, color: 'var(--color-plate-text)' }}>
          <button onClick={() => setServings((s) => Math.max(1, s - 1))} aria-label="Fewer servings" style={stepperButton}>
            <Minus size={14} />
          </button>
          <span className="onum" style={{ minWidth: '1.5ch', textAlign: 'center', fontSize: 'var(--text-body)' }}>{servings}</span>
          <button onClick={() => setServings((s) => s + 1)} aria-label="More servings" style={stepperButton}>
            <Plus size={14} />
          </button>
        </div>
      </div>

      {sections.map((sec, si) => (
        <div key={si}>
          {sec.header && (
            <p style={{ ...EYEBROW, color: 'var(--color-plate-muted)', margin: 'var(--space-md) 0 var(--space-2xs)' }}>
              {sec.header}
            </p>
          )}
          <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {sec.items.map((item, ii) => (
              <li
                key={ii}
                style={{
                  display: 'flex',
                  alignItems: 'baseline',
                  gap: 'var(--space-xs)',
                  padding: 'var(--space-xs) 0',
                  borderBottom: '1px solid var(--color-plate-hairline)',
                  fontFamily: SERIF,
                  fontSize: 'var(--text-meta)',
                  fontWeight: 500, /* light serif optically thins on dark ground */
                  color: 'var(--color-plate-text)',
                  lineHeight: 1.45,
                }}
              >
                <span style={{ color: 'var(--color-plate-text)', fontSize: '0.5rem', flexShrink: 0, marginTop: '0.1rem' }}>●</span>
                <span>{scaleIngredient(item, ratio)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

// ── Step list ─────────────────────────────────────────────────────────────────

/** Pulse on a step number whose timer is due — include once in the page's <style> */
export const STEP_CSS = `
        @keyframes rp-pulse { 0%,100% { box-shadow: 0 0 0 0 rgba(126,38,37,0.5); } 50% { box-shadow: 0 0 0 6px rgba(126,38,37,0); } }
        .rp-step-due { animation: rp-pulse 1.2s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .rp-step-due { animation: none; } }
`;

/** One piece of step prose — see lib/stepAnnotations.mjs */
export interface StepSegment { type: string; text: string; minutes?: number }

/** Numbered, check-off steps. Timer segments become tap-to-start countdowns
    when `timers` is passed; without it every segment renders as plain prose. */
export function StepList({ steps, headings, completed, onNumberClick, timers, armed = false, liRef, renderAfter }: {
  /** Segments per step (plain steps: one text segment each) */
  steps: StepSegment[][];
  /** Section heading opening each step, index-aligned (null: none) — see lib/recipeBody.mjs */
  headings?: (string | null)[];
  completed: Set<number>;
  onNumberClick: (i: number) => void;
  timers?: ReturnType<typeof useStepTimers>;
  /** Annotate mode: outline the step numbers as note anchors */
  armed?: boolean;
  liRef?: (i: number, el: HTMLLIElement | null) => void;
  /** Extra content under a step's prose (journal notes, compose form) */
  renderAfter?: (i: number) => ReactNode;
}) {
  return (
    <ol style={{ listStyle: 'none', padding: 0, margin: 0 }}>
      {steps.map((segments, i) => {
        const done = completed.has(i);
        const heading = headings?.[i];
        // Hairline between steps; a section opens with space + its heading instead
        const ruled = i > 0 && !heading;
        return (
          <Fragment key={i}>
          {heading && (
            <li role="presentation" style={{ marginTop: i === 0 ? 0 : 'var(--space-3xl)' }}>
              <h3 style={{ ...EYEBROW, color: 'var(--color-ink-muted)', margin: 0 }}>{heading}</h3>
            </li>
          )}
          <li
            ref={liRef && ((el) => { liRef(i, el); })}
            style={{ display: 'flex', gap: 'var(--space-lg)', paddingTop: ruled ? 'var(--space-lg)' : 0, borderTop: ruled ? '1px solid var(--color-hairline)' : 'none', marginTop: ruled ? 'var(--space-lg)' : heading ? 'var(--space-md)' : 0 }}
          >
            <button
              onClick={() => onNumberClick(i)}
              aria-label={`Step ${i + 1}${done ? ' — done' : ''}`}
              className={timers?.timers.some((t) => t.stepIndex === i && t.endsAt <= timers.now) ? 'rp-step-due' : undefined}
              style={{
                flexShrink: 0, width: '28px', height: '28px', borderRadius: '50%',
                cursor: 'pointer', fontSize: 'var(--text-eyebrow)', fontFamily: SERIF, fontWeight: 600,
                backgroundColor: done ? 'var(--color-oxblood)' : 'transparent',
                border: done ? 'none' : '1.5px solid var(--color-hairline)',
                color: done ? 'var(--color-paper)' : 'var(--color-ink-muted)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                transition: 'all 0.15s', marginTop: '2px',
                ...(armed ? { outline: ARMED.outline, outlineOffset: ARMED.outlineOffset } : {}),
              }}
            >
              {done ? <Check size={13} /> : i + 1}
            </button>
            {/* flex:1 wrapper — keeps anything from renderAfter stacked under the step text
                instead of becoming a third item in this flex row (see button above) */}
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{
                margin: 0, lineHeight: 1.7,
                whiteSpace: 'pre-line', /* keep the line breaks written inside a step */
                fontFamily: SERIF,
                fontSize: 'var(--text-body)',
                color: done ? 'var(--color-ink-muted)' : 'var(--color-ink)',
                textDecoration: done ? 'line-through' : 'none',
                transition: 'color 0.2s',
                opacity: done ? 0.5 : 1,
              }}>
                {segments.map((seg, si) => {
                  if (seg.type === 'amount') {
                    return (
                      <span key={si} className="onum" style={{ color: 'var(--color-ink-muted)' }}>
                        {seg.text}
                      </span>
                    );
                  }
                  if (seg.type !== 'timer' || !timers) return <span key={si}>{seg.text}</span>;
                  const id = `${timers.slug}:${i}:${si}`;
                  const running = timers.timers.find((t) => t.id === id);
                  const remaining = running ? running.endsAt - timers.now : 0;
                  return (
                    <button
                      key={si}
                      onClick={() => timers.toggleTimer(id, i, seg.text, seg.minutes ?? 0)}
                      title={running ? 'Tap to clear the timer' : `Start a ${seg.text} timer`}
                      style={{
                        background: 'none', border: 'none', cursor: 'pointer', padding: 0,
                        fontFamily: SERIF, fontSize: 'inherit', lineHeight: 'inherit',
                        color: 'var(--color-oxblood)',
                        borderBottom: running ? 'none' : '1px dotted var(--color-oxblood)',
                      }}
                    >
                      {seg.text}
                      {running && (
                        <span className="onum" style={{ marginLeft: '0.4em', fontWeight: 500 }}>
                          {remaining > 0 ? `· ${fmtCountdown(remaining)}` : '· done'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </p>
              {renderAfter?.(i)}
            </div>
          </li>
          </Fragment>
        );
      })}
    </ol>
  );
}

// ── Closing note ──────────────────────────────────────────────────────────────

/** Author's voice after the last step, aligned with the step text column */
export function ClosingNote({ paragraphs }: { paragraphs: string[] }) {
  if (paragraphs.length === 0) return null;
  return (
    <div style={{ marginTop: 'var(--space-2xl)', paddingLeft: 'calc(28px + var(--space-lg))', maxWidth: '62ch' }}>
      {paragraphs.map((para, i) => (
        <p key={i} style={{
          margin: i === 0 ? 0 : 'var(--space-md) 0 0',
          fontFamily: SERIF,
          fontStyle: 'italic',
          fontSize: 'var(--text-body)',
          lineHeight: 1.7,
          color: 'var(--color-ink)',
        }}>
          {para}
        </p>
      ))}
    </div>
  );
}

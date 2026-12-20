import { RecipeSections } from './RecipeSections';
import { useState, useRef, useLayoutEffect, useMemo } from 'react';
import { Pencil } from 'lucide-react';
import { workBack, formatClock } from '../lib/recipeTime.mjs';
import { buildStepSegments } from '../lib/stepAnnotations.mjs';
import { layoutMarginNotes } from '../lib/marginalia.mjs';
import { annotateEnabled, loggedIn, login } from '../lib/identity';
import { commitNote } from '../lib/journalStore';
import type { NutritionPerServing, EnrichedStep, EnrichedIngredient } from '../lib/enrichment';
import {
  EYEBROW, HAIRLINE, ARMED, STEP_CSS, fmtMin, useStepTimers, useCompleted,
  KeepAwakeToggle, RecipeHero, MetaItem, IngredientPlate, StepList, ClosingNote,
} from './recipeParts';

export interface JournalAnchor { type: 'top' | 'ingredients' | 'step'; n?: number }
export interface JournalEntry { date: string; note: string; anchor: JournalAnchor; seed: number }

// Annotate mode: off → login (if needed) → arm (pick an anchor) → compose (write it)
type AnnotateState =
  | { mode: 'off' }
  | { mode: 'login' }
  | { mode: 'arm' }
  | { mode: 'compose'; anchor: JournalAnchor };

export interface RecipePageProps {
  title: string;
  slug: string;
  /** Optional headnote (Norwegian); italic body above the columns */
  intro: string | null;
  cuisine: string;
  totalTimeMinutes: number | null;
  prepTimeMinutes: number | null;
  cookTimeMinutes: number | null;
  marinadeTimeMinutes: number | null;
  servings: number;
  image: string | null;
  foodType: string | null;
  tags: string[];
  /** Flat string array; lines ending with ":" are section headers */
  ingredients: string[];
  /** Plain-text steps, one per array entry */
  steps: string[];
  /** Section heading opening each step, index-aligned (null: none) */
  stepHeadings?: (string | null)[];
  /** Closing note paragraphs after the last step (empty when none) */
  note?: string[];
  /** Per-serving macros from the KG export; null when not in the graph */
  nutrition: NutritionPerServing | null;
  /** LLM-linked ingredient references per step, index-aligned with `steps`; null when not in the graph */
  enrichedSteps: EnrichedStep[] | null;
  /** Same ingredient list as `ingredients`, enriched with scaled quantities; null when not in the graph */
  enrichedIngredients: EnrichedIngredient[] | null;
  /** Kitchen-journal marginalia entries for this recipe; empty when none exist */
  journal: JournalEntry[];
  basePath: string;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function RecipePageIsland({
  title, slug, intro, cuisine, totalTimeMinutes, prepTimeMinutes, cookTimeMinutes, marinadeTimeMinutes,
  servings: defaultServings,
  image, foodType, tags, ingredients, steps, stepHeadings, note = [], nutrition, enrichedSteps, enrichedIngredients, journal, basePath,
}: RecipePageProps) {
  const [servings, setServings] = useState(defaultServings);

  // Kitchen-journal marginalia: entries kept in state for a later task's optimistic writes
  const [journalEntries, setJournalEntries] = useState(journal);
  const contentRef = useRef<HTMLDivElement>(null);
  const stepLiRefs = useRef<(HTMLLIElement | null)[]>([]);
  const plateRef = useRef<HTMLDivElement>(null);
  const noteRefs = useRef(new Map<number, HTMLDivElement>());
  const [noteLayout, setNoteLayout] = useState<Map<number, { top: number; dx: number }> | null>(null);

  // Annotate mode: off → login (if needed) → arm (pick anchor) → compose (write + commit)
  const [annotate, setAnnotate] = useState<AnnotateState>({ mode: 'off' });
  const [noteDraft, setNoteDraft] = useState('');
  const [noteStatus, setNoteStatus] = useState<'idle' | 'saving' | 'error'>('idle');

  const [completed, toggleStep] = useCompleted();
  const [targetTime, setTargetTime] = useState('18:00');
  const stepTimers = useStepTimers(slug);

  const ratio = defaultServings > 0 ? servings / defaultServings : 1;

  const timeLabel = totalTimeMinutes ? fmtMin(totalTimeMinutes) : null;

  // Work-back schedule from the chosen "on the table" time
  const [targetH, targetM] = targetTime.split(':').map(Number);
  const plan = workBack(targetH * 60 + targetM, { prepTimeMinutes, cookTimeMinutes, marinadeTimeMinutes });

  // Step prose → ordered segments (plain text + tappable timers + scaled amounts)
  const stepSegments = useMemo(
    () => steps.map((step, i) =>
      buildStepSegments(step, {
        refs: enrichedSteps?.[i]?.refs ?? null,
        ingredients: enrichedIngredients,
        ratio,
      })
    ),
    [steps, enrichedSteps, enrichedIngredients, ratio]
  );

  // Marginalia layout: measure anchor positions + note heights, then seeded-jitter +
  // collision-resolve (pure engine lives in lib/marginalia.mjs). Re-measures on resize
  // and whenever servings scaling may have reflowed the steps column.
  useLayoutEffect(() => {
    if (journalEntries.length === 0 || !contentRef.current) return;
    const measure = () => {
      const containerTop = contentRef.current!.getBoundingClientRect().top;
      const anchorTopFor = (a: JournalAnchor): number => {
        if (a.type === 'step' && a.n != null) {
          const li = stepLiRefs.current[a.n - 1];
          if (li) return li.getBoundingClientRect().top - containerTop;
        }
        if (a.type === 'ingredients' && plateRef.current) {
          return plateRef.current.getBoundingClientRect().top - containerTop;
        }
        return 0; // 'top' and dangling step anchors
      };
      setNoteLayout(
        layoutMarginNotes(
          journalEntries.map((e, idx) => ({
            id: idx,
            anchorTop: anchorTopFor(e.anchor),
            seed: e.seed,
            height: noteRefs.current.get(idx)?.offsetHeight ?? 60,
          }))
        )
      );
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [journalEntries, servings]);

  // Annotate mode: commit the draft note via git-gateway, then optimistically
  // append to journalEntries (a rebuild will supersede this once it lands).
  async function saveNote() {
    if (annotate.mode !== 'compose') return;
    const entry: JournalEntry = {
      date: new Date().toISOString().slice(0, 10),
      note: noteDraft.trim(),
      anchor: annotate.anchor,
      seed: Math.floor(Math.random() * 1_000_000),
    };
    setNoteStatus('saving');
    try {
      await commitNote(slug, entry);
      setJournalEntries((prev) => [...prev, entry]); // optimistic — rebuild catches up
      setAnnotate({ mode: 'off' });
      setNoteDraft('');
      setNoteStatus('idle');
    } catch {
      setNoteStatus('error');
    }
  }

  // Compose form JSX — rendered at exactly one of three sites depending on
  // annotate.anchor (step / ingredients / top). Reads only noteDraft/noteStatus,
  // so it's safe to compute unconditionally; each call site guards the anchor match.
  const composeForm = (
    <div style={{ margin: 'var(--space-sm) 0' }}>
      <textarea
        value={noteDraft}
        onChange={(e) => setNoteDraft(e.target.value)}
        rows={3}
        autoFocus
        placeholder="Skriv i margen…"
        style={{ width: '100%', boxSizing: 'border-box', border: '1px solid var(--color-hairline)', background: 'var(--color-paper)', fontFamily: "'EB Garamond', Georgia, serif", fontStyle: 'italic', fontSize: 'var(--text-meta)', padding: '8px 10px', outline: 'none', resize: 'vertical' }}
      />
      <div style={{ display: 'flex', gap: 'var(--space-sm)', alignItems: 'baseline', marginTop: 'var(--space-2xs)' }}>
        <button onClick={saveNote} disabled={noteStatus === 'saving' || !noteDraft.trim()} style={{ border: 'none', background: 'var(--color-oxblood)', color: 'var(--color-paper)', fontFamily: "'EB Garamond', Georgia, serif", fontSize: 'var(--text-meta)', padding: '6px 14px', cursor: 'pointer' }}>
          {noteStatus === 'saving' ? 'Writing…' : 'Write it in'}
        </button>
        <button onClick={() => { setAnnotate({ mode: 'off' }); setNoteDraft(''); }} style={{ background: 'none', border: 'none', cursor: 'pointer', fontFamily: "'EB Garamond', Georgia, serif", fontSize: 'var(--text-meta)', color: 'var(--color-ink-muted)' }}>Cancel</button>
        {noteStatus === 'error' && <span style={{ fontFamily: "'EB Garamond', Georgia, serif", fontSize: 'var(--text-eyebrow)', fontStyle: 'italic', color: 'var(--color-ink-muted)' }}>Couldn't reach the book — try again.</span>}
      </div>
    </div>
  );

  return (
    <div className="rp-page" style={{ minHeight: '100vh', backgroundColor: 'var(--color-paper)', paddingTop: '60px' }}>
      <style>{`${STEP_CSS}
        /* Kitchen-journal marginalia: right-gutter rail on wide screens, tucked inline below */
        .rp-margin { display: none; }
        .rp-note-inline { display: block; margin-top: var(--space-xs); }
        @media (min-width: 1320px) {
          .rp-margin { display: block; }
          .rp-note-inline { display: none; }
        }
      `}</style>

      {/* ── Hero: back link + title, image, metadata bar ── */}
      <RecipeHero
        backHref={`${basePath}/recipes`}
        backLabel="All recipes"
        title={title}
        titleStyle={annotate.mode === 'arm' ? ARMED : undefined}
        onTitleClick={() => { if (annotate.mode === 'arm') setAnnotate({ mode: 'compose', anchor: { type: 'top' } }); }}
        image={image ? `${basePath}${image}` : null}
        tags={tags}
      >
        <MetaItem label="Cuisine" value={cuisine} />
        {prepTimeMinutes != null && <MetaItem label="Prep" value={fmtMin(prepTimeMinutes)} />}
        {cookTimeMinutes != null && <MetaItem label="Cook" value={fmtMin(cookTimeMinutes)} />}
        {prepTimeMinutes == null && cookTimeMinutes == null && timeLabel && (
          <MetaItem label="Total time" value={timeLabel} />
        )}
        {marinadeTimeMinutes != null && <MetaItem label="Marinade" value={fmtMin(marinadeTimeMinutes)} />}
        {foodType && <MetaItem label="Type" value={foodType} />}
      </RecipeHero>

      {/* ── Content: ingredients + steps ── */}
      <div style={{ maxWidth: '900px', margin: '0 auto', padding: 'var(--space-2xl) var(--space-lg) var(--space-4xl)' }}>
        {/* Work-back schedule — one calm line under the metadata bar */}
        {plan && (
          <p style={{ fontFamily: "'EB Garamond', Georgia, serif", fontSize: 'var(--text-body)', color: 'var(--color-ink)', margin: '0 0 var(--space-2xl)', display: 'flex', alignItems: 'baseline', gap: 'var(--space-xs)', flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', alignItems: 'baseline', gap: 'var(--space-xs)' }}>
              <span style={{ color: 'var(--color-ink-muted)' }}>On the table at</span>
              <input
                type="time"
                value={targetTime}
                onChange={(e) => e.target.value && setTargetTime(e.target.value)}
                className="onum"
                style={{ border: 'none', borderBottom: '1px solid var(--color-hairline)', backgroundColor: 'transparent', color: 'var(--color-oxblood)', fontFamily: "'EB Garamond', Georgia, serif", fontSize: 'var(--text-body)', padding: '0 2px', outline: 'none' }}
              />
            </label>
            <span style={{ color: 'var(--color-ink-muted)' }}>—</span>
            {plan.marinadeFrom != null && (
              <span>
                marinate from <span className="onum">{plan.marinadeFrom < 0 ? 'the evening before' : formatClock(plan.marinadeFrom)}</span>,
              </span>
            )}
            <span>start cooking by <span className="onum" style={{ fontWeight: 500 }}>{formatClock(plan.startBy)}</span>{plan.startBy < 0 ? ' the day before' : ''}.</span>
          </p>
        )}
        {/* Headnote — italic Garamond body, author's voice before the columns */}
        {intro && (
          <p style={{
            fontFamily: "'EB Garamond', Georgia, serif",
            fontStyle: 'italic',
            fontSize: 'var(--text-body)',
            lineHeight: 1.7,
            color: 'var(--color-ink)',
            maxWidth: '62ch',
            margin: '0 0 var(--space-2xl)',
          }}>
            {intro}
          </p>
        )}

        {/* Narrow screens: top/ingredients-anchored notes surface once, above the columns
            (step-anchored notes render inline under their own step instead — see below) */}
        {journalEntries.some((e) => e.anchor.type !== 'step') && (
          <div className="rp-note-inline" style={{ marginBottom: 'var(--space-xl)' }}>
            {journalEntries
              .filter((e) => e.anchor.type !== 'step')
              .map((entry, idx) => (
                <div key={idx} style={{ marginTop: idx === 0 ? 0 : 'var(--space-sm)' }}>
                  <NoteBody entry={entry} />
                </div>
              ))}
          </div>
        )}

        {annotate.mode === 'compose' && annotate.anchor.type === 'top' && composeForm}

        <RecipeSections>
        <div className="rp-columns" ref={contentRef} style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 'var(--space-3xl)', alignItems: 'start', position: 'relative' }}>

          {/* Left column: ingredients + nutrition */}
          <div className="rp-sides">
            {/* Ingredients — the printed plate (servings stepper lives on it) */}
            <IngredientPlate
              ingredients={ingredients}
              servings={servings}
              setServings={setServings}
              ratio={ratio}
              plateRef={plateRef}
              style={{ marginBottom: 'var(--space-2xl)' }}
              eyebrowStyle={annotate.mode === 'arm' ? ARMED : undefined}
              onEyebrowClick={() => { if (annotate.mode === 'arm') setAnnotate({ mode: 'compose', anchor: { type: 'ingredients' } }); }}
            />

            {annotate.mode === 'compose' && annotate.anchor.type === 'ingredients' && composeForm}

            {/* Nutrition — per-serving macros from the KG export (estimated).
                Per-serving values don't change with the servings stepper. */}
            <div className="rp-nutrition">
              <p style={{ ...EYEBROW, marginBottom: 'var(--space-sm)' }}>Nutrition</p>
              <hr style={HAIRLINE} />
              {(nutrition
                ? ([
                    ['Calories', `${nutrition.kcal}`],
                    ['Protein', `${nutrition.proteinG} g`],
                    ['Carbohydrates', `${nutrition.carbsG} g`],
                    ['Fat', `${nutrition.fatG} g`],
                    ...(nutrition.fibreG != null ? [['Fibre', `${nutrition.fibreG} g`]] : []),
                    ...(nutrition.sodiumMg != null ? [['Sodium', `${nutrition.sodiumMg} mg`]] : []),
                  ] as [string, string][])
                : ([
                    ['Calories', '—'],
                    ['Protein', '—'],
                    ['Carbohydrates', '—'],
                    ['Fat', '—'],
                  ] as [string, string][])
              ).map(([label, value]) => (
                <div
                  key={label}
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: 'var(--space-xs) 0', borderBottom: '1px solid var(--color-hairline)' }}
                >
                  <span style={{ fontFamily: "'EB Garamond', Georgia, serif", fontSize: 'var(--text-meta)', color: 'var(--color-ink)' }}>{label}</span>
                  <span className="onum" style={{ fontFamily: "'EB Garamond', Georgia, serif", fontSize: 'var(--text-meta)', color: 'var(--color-ink-muted)' }}>{value}</span>
                </div>
              ))}
              <p style={{ fontFamily: "'EB Garamond', Georgia, serif", fontSize: 'var(--text-eyebrow)', color: 'var(--color-ink-muted)', marginTop: 'var(--space-sm)', fontStyle: 'italic' }}>
                {nutrition ? 'Estimated per serving from ingredient data.' : 'Nutrition data coming soon.'}
              </p>
            </div>
          </div>

          {/* Steps */}
          <div className="rp-steps">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 'var(--space-xl)' }}>
              <p style={{ ...EYEBROW, margin: 0 }}>Instructions</p>

              <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-md)' }}>
                <KeepAwakeToggle />

                {/* Margin note (annotate mode) — pencil affordance, gated by PUBLIC_ANNOTATE_ORIGIN */}
                {annotateEnabled() && (
                  <button
                    onClick={() => {
                      setNoteStatus('idle'); // clear any stale login/save error on open or close
                      if (annotate.mode !== 'off') setAnnotate({ mode: 'off' });
                      else setAnnotate(loggedIn() ? { mode: 'arm' } : { mode: 'login' });
                    }}
                    style={{ display: 'flex', alignItems: 'center', gap: '6px', background: 'none', border: 'none', cursor: 'pointer', padding: 0, fontFamily: "'EB Garamond', Georgia, serif", fontSize: 'var(--text-meta)', color: annotate.mode !== 'off' ? 'var(--color-oxblood)' : 'var(--color-ink-muted)' }}
                  >
                    <Pencil size={13} /> {annotate.mode !== 'off' ? 'Close' : 'Margin note'}
                  </button>
                )}
              </div>
            </div>

            {annotate.mode === 'login' && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const fd = new FormData(e.currentTarget);
                  try {
                    await login(String(fd.get('email')), String(fd.get('password')));
                    setAnnotate({ mode: 'arm' });
                    setNoteStatus('idle');
                  } catch { setNoteStatus('error'); }
                }}
                style={{ display: 'flex', gap: 'var(--space-xs)', flexWrap: 'wrap', margin: '0 0 var(--space-lg)' }}
              >
                <input name="email" type="email" required placeholder="email" style={{ border: '1px solid var(--color-hairline)', background: 'var(--color-paper)', fontFamily: "'EB Garamond', Georgia, serif", fontSize: 'var(--text-meta)', padding: '7px 10px', outline: 'none' }} />
                <input name="password" type="password" required placeholder="password" style={{ border: '1px solid var(--color-hairline)', background: 'var(--color-paper)', fontFamily: "'EB Garamond', Georgia, serif", fontSize: 'var(--text-meta)', padding: '7px 10px', outline: 'none' }} />
                <button type="submit" style={{ border: 'none', background: 'var(--color-oxblood)', color: 'var(--color-paper)', fontFamily: "'EB Garamond', Georgia, serif", fontSize: 'var(--text-meta)', padding: '7px 14px', cursor: 'pointer' }}>Sign in</button>
                {noteStatus === 'error' && <p style={{ width: '100%', fontFamily: "'EB Garamond', Georgia, serif", fontSize: 'var(--text-eyebrow)', fontStyle: 'italic', color: 'var(--color-ink-muted)', margin: 0 }}>That didn't work — check the details.</p>}
              </form>
            )}

            {annotate.mode === 'arm' && (
              <p style={{ fontFamily: "'EB Garamond', Georgia, serif", fontStyle: 'italic', fontSize: 'var(--text-meta)', color: 'var(--color-ink-muted)', margin: '0 0 var(--space-lg)' }}>
                Tap a step number, the ingredient plate, or the title to place the note.
              </p>
            )}

            <StepList
              steps={stepSegments}
              headings={stepHeadings}
              completed={completed}
              onNumberClick={(i) => {
                if (annotate.mode === 'arm') setAnnotate({ mode: 'compose', anchor: { type: 'step', n: i + 1 } });
                else toggleStep(i);
              }}
              timers={stepTimers}
              armed={annotate.mode === 'arm'}
              liRef={(i, el) => { stepLiRefs.current[i] = el; }}
              renderAfter={(i) => (
                <>
                  {journalEntries
                    .filter((e) => e.anchor.type === 'step' && e.anchor.n === i + 1)
                    .map((entry, ni) => (
                      <div key={ni} className="rp-note-inline">
                        <NoteBody entry={entry} />
                      </div>
                    ))}
                  {annotate.mode === 'compose' && annotate.anchor.type === 'step' && annotate.anchor.n === i + 1 && composeForm}
                </>
              )}
            />

            <ClosingNote paragraphs={note} />
          </div>

          {/* Right-gutter margin rail — wide screens only; narrow screens use .rp-note-inline
              instead (rendered above and within the columns). See .rp-margin toggle above. */}
          {journalEntries.length > 0 && (
            <div className="rp-margin" aria-label="Kitchen journal" style={{ position: 'absolute', left: '100%', top: 0, bottom: 0, width: '190px', paddingLeft: 'var(--space-lg)' }}>
              {journalEntries.map((entry, idx) => {
                const pos = noteLayout?.get(idx);
                return (
                  <div
                    key={idx}
                    ref={(el) => { if (el) noteRefs.current.set(idx, el); }}
                    style={{
                      position: 'absolute',
                      top: pos?.top ?? 0,
                      left: `calc(var(--space-lg) + ${pos?.dx ?? 0}px)`,
                      width: '170px',
                      visibility: pos ? 'visible' : 'hidden',
                    }}
                  >
                    <NoteBody entry={entry} />
                  </div>
                );
              })}
            </div>
          )}
        </div>
        </RecipeSections>
      </div>
    </div>
  );
}

function NoteBody({ entry }: { entry: JournalEntry }) {
  return (
    <>
      <p className="onum" style={{ fontFamily: "'EB Garamond', Georgia, serif", fontSize: 'var(--text-eyebrow)', color: 'var(--color-ink-muted)', margin: '0 0 2px' }}>
        {entry.date}
      </p>
      <p style={{ fontFamily: "'EB Garamond', Georgia, serif", fontStyle: 'italic', fontSize: 'var(--text-meta)', lineHeight: 1.5, color: 'var(--color-ink-muted)', margin: 0 }}>
        {entry.note}
      </p>
    </>
  );
}

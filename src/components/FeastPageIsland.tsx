import { useState, useMemo } from 'react';
import type { MouseEvent } from 'react';
import { buildStepSegments } from '../lib/stepAnnotations.mjs';
import { groupByCourse, courseLabel, dishAnchor } from '../lib/feast.mjs';
import { smoothScrollTo } from '../lib/smoothScroll';
import {
  SERIF, EYEBROW, STEP_CSS, fmtMin, useStepTimers, useCompleted,
  KeepAwakeToggle, RecipeHero, MetaItem, IngredientPlate, StepList, ClosingNote,
} from './recipeParts';

export interface FeastDish {
  title: string;
  /** Starter / Main / Side / … — groups the menu; null files it under "Dish" */
  course: string | null;
  servings: number;
  prepTimeMinutes: number | null;
  cookTimeMinutes: number | null;
  marinadeTimeMinutes: number | null;
  /** Flat string array; lines ending with ":" are section headers */
  ingredients: string[];
  steps: string[];
  /** Section heading opening each step, index-aligned (null: none) */
  headings: (string | null)[];
  note: string[];
}

export interface FeastPageProps {
  title: string;
  slug: string;
  intro: string | null;
  cuisine: string;
  season: string | null;
  /** Display date the dinner was cooked; null when unrecorded */
  cooked: string | null;
  servings: number | null;
  image: string | null;
  tags: string[];
  dishes: FeastDish[];
  /** The day's plan: numbered steps from the feast body */
  plan: string[];
  /** Section heading opening each plan step, index-aligned (null: none) */
  planHeadings: (string | null)[];
  /** Closing note paragraphs after the plan (empty when none) */
  note: string[];
  basePath: string;
}

// ── Page ──────────────────────────────────────────────────────────────────────

export function FeastPageIsland({
  title, slug, intro, cuisine, season, cooked, servings, image, tags, dishes, plan, planHeadings, note, basePath,
}: FeastPageProps) {
  const [planDone, togglePlan] = useCompleted();
  const courses = useMemo(() => groupByCourse(dishes), [dishes]);

  // Menu links glide to their dish, clear of the sticky header
  function jumpTo(e: MouseEvent<HTMLAnchorElement>, id: string) {
    const target = document.getElementById(id);
    if (!target) return;
    e.preventDefault();
    const headerHeight = document.querySelector('.site-header')?.getBoundingClientRect().height ?? 0;
    smoothScrollTo(target.getBoundingClientRect().top + window.scrollY - headerHeight - 24);
  }

  return (
    <div className="fp-page" style={{ minHeight: '100vh', backgroundColor: 'var(--color-paper)', paddingTop: '60px' }}>
      <style>{`${STEP_CSS}
        /* Recipe columns: narrow left (menu / plate), wide right (steps); stacked on phones */
        .fp-columns { display: grid; grid-template-columns: 1fr 2fr; gap: var(--space-3xl); align-items: start; }
        .fp-dish { scroll-margin-top: calc(var(--header-h) + var(--space-lg)); }
        @media (max-width: 767px) {
          .fp-columns { grid-template-columns: 1fr; gap: var(--space-xl); }
        }
      `}</style>

      {/* ── Hero: back link + title, image, metadata bar ── */}
      <RecipeHero
        backHref={`${basePath}/feasts`}
        backLabel="All feasts"
        title={title}
        image={image ? `${basePath}${image}` : null}
        tags={tags}
      >
        <MetaItem label="Cuisine" value={cuisine} />
        {season && <MetaItem label="Season" value={season} />}
        {cooked && <MetaItem label="Cooked" value={cooked} />}
        {servings != null && <MetaItem label="Serves" value={String(servings)} />}
        <MetaItem label="Dishes" value={String(dishes.length)} />
      </RecipeHero>

      <div style={{ maxWidth: '900px', margin: '0 auto', padding: 'var(--space-2xl) var(--space-lg) var(--space-4xl)' }}>
        {/* Headnote — italic Garamond body, author's voice before the columns */}
        {intro && (
          <p style={{ fontFamily: SERIF, fontStyle: 'italic', fontSize: 'var(--text-body)', lineHeight: 1.7, color: 'var(--color-ink)', maxWidth: '62ch', margin: '0 0 var(--space-2xl)' }}>
            {intro}
          </p>
        )}

        {/* ── The menu (left) + the day's plan (right) ── */}
        <div className="fp-columns">
          <nav aria-label="The menu">
            <p style={{ ...EYEBROW, marginBottom: 'var(--space-sm)' }}>The menu</p>
            {courses.map((group) => (
              <div key={group.course}>
                <p style={{ ...EYEBROW, color: 'var(--color-ink-muted)', margin: 'var(--space-md) 0 var(--space-2xs)' }}>
                  {courseLabel(group.course, group.dishes.length)}
                </p>
                {group.dishes.map((dish) => (
                  <a
                    key={dish.index}
                    href={`#${dishAnchor(dish.title)}`}
                    onClick={(e) => jumpTo(e, dishAnchor(dish.title))}
                    style={{ display: 'block', padding: 'var(--space-xs) 0', borderBottom: '1px solid var(--color-hairline)', fontFamily: SERIF, fontSize: 'var(--text-body)', lineHeight: 1.45, color: 'var(--color-oxblood)', textDecoration: 'none' }}
                  >
                    {dish.title}
                  </a>
                ))}
              </div>
            ))}
          </nav>

          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 'var(--space-xl)' }}>
              <p style={EYEBROW}>The plan</p>
              <KeepAwakeToggle />
            </div>
            {/* Plain prose: the plan's "4 hours before…" are clock offsets, not timers */}
            <StepList
              steps={plan.map((text) => [{ type: 'text', text }])}
              headings={planHeadings}
              completed={planDone}
              onNumberClick={togglePlan}
            />
            <ClosingNote paragraphs={note} />
          </div>
        </div>

        {/* ── The dishes, course by course ── */}
        {courses.map((group) => (
          <section key={group.course} style={{ marginTop: 'var(--space-4xl)' }}>
            <div className="section-tick" />
            <p style={EYEBROW}>{courseLabel(group.course, group.dishes.length)}</p>
            {group.dishes.map((dish, i) => (
              <DishSection
                key={dish.index}
                dish={dish}
                timerKey={`feast:${slug}:${dish.index}`}
                first={i === 0}
              />
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}

// ── One dish: a small recipe in the page's recipe format ──────────────────────

function DishSection({ dish, timerKey, first }: { dish: FeastDish; timerKey: string; first: boolean }) {
  const [servings, setServings] = useState(dish.servings);
  const [completed, toggleStep] = useCompleted();
  const timers = useStepTimers(timerKey);
  const ratio = dish.servings > 0 ? servings / dish.servings : 1;

  // Step prose → segments (plain text + tappable timers); no KG refs for feasts
  const segments = useMemo(() => dish.steps.map((step) => buildStepSegments(step)), [dish.steps]);

  const times = [
    dish.prepTimeMinutes ? `Prep ${fmtMin(dish.prepTimeMinutes)}` : null,
    dish.cookTimeMinutes ? `Cook ${fmtMin(dish.cookTimeMinutes)}` : null,
    dish.marinadeTimeMinutes ? `Marinade ${fmtMin(dish.marinadeTimeMinutes)}` : null,
  ].filter(Boolean); // zero-minute parts (a no-cook salad) are left out

  return (
    <article id={dishAnchor(dish.title)} className="fp-dish" style={{ marginTop: first ? 'var(--space-md)' : 'var(--space-3xl)' }}>
      <h2 style={{ fontFamily: SERIF, fontWeight: 500, fontSize: 'var(--text-section)', lineHeight: 1.15, color: 'var(--color-ink)', margin: 0 }}>
        {dish.title}
      </h2>
      {times.length > 0 && (
        <p className="onum" style={{ fontFamily: SERIF, fontSize: 'var(--text-meta)', color: 'var(--color-ink-muted)', margin: 'var(--space-2xs) 0 0' }}>
          {times.join(' · ')}
        </p>
      )}

      <div className="fp-columns" style={{ marginTop: 'var(--space-lg)' }}>
        <IngredientPlate ingredients={dish.ingredients} servings={servings} setServings={setServings} ratio={ratio} />
        <div>
          <p style={{ ...EYEBROW, marginBottom: 'var(--space-xl)' }}>Instructions</p>
          <StepList steps={segments} headings={dish.headings} completed={completed} onNumberClick={toggleStep} timers={timers} />
          <ClosingNote paragraphs={dish.note} />
        </div>
      </div>
    </article>
  );
}

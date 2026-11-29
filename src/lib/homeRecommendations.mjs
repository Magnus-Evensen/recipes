// Homepage editorial choices are derived from existing recipe metadata.
// Ratings are supplied separately: the mockup never writes invented scores to recipes.
export function calendarInOslo(date = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Oslo', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date).map(p => [p.type, p.value]));
  return { weekday: ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(parts.weekday), month: Number(parts.month)-1, date: `${parts.year}-${parts.month}-${parts.day}` };
}

export function seasonForMonth(month) {
  return ['Winter','Winter','Spring','Spring','Spring','Summer','Summer','Summer','Autumn','Autumn','Autumn','Winter'][month];
}

export function seasonalMatches(recipe, produce = []) {
  const ingredients = (recipe.ingredients ?? []).join(' ').toLowerCase();
  return produce.filter(name => {
    // Both singular and plural; boundaries avoid e.g. "pear" matching "pearl".
    const singular = name.toLowerCase().replace(/ies$/, 'y').replace(/s$/, '');
    const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b(?:${escape(name.toLowerCase())}|${escape(singular)})\\b`, 'i').test(ingredients);
  });
}

export function recommendForDay(recipes, { weekday, month, produce = [], limit = 3 }) {
  const kind = weekday === 5 ? 'friday' : weekday === 0 || weekday === 6 ? 'weekend' : 'weekday';
  const season = seasonForMonth(month);
  const score = recipe => {
    const explicit = (recipe.season ?? '').toLowerCase();
    return (explicit.includes(season.toLowerCase()) ? 4 : /all/.test(explicit) ? 1 : 0) + Math.min(3, seasonalMatches(recipe, produce).length);
  };
  const eligible = recipes.filter(recipe => {
    if (kind === 'friday') return /\btacos?\b/i.test([recipe.title,recipe.foodType,...(recipe.tags ?? [])].join(' '));
    if (!Number.isFinite(recipe.minutes) || recipe.minutes <= 0) return false;
    if (kind === 'weekday') return recipe.minutes + (recipe.marinade ?? 0) <= 45;
    return recipe.minutes >= 90 || (recipe.tags ?? []).some(tag => /slow[- ]?cook|brais/i.test(tag));
  });
  eligible.sort((a,b) => score(b)-score(a) || (kind === 'weekday' ? a.minutes-b.minutes : 0) || a.title.localeCompare(b.title));
  const copy = {
    weekday: ['Quick and easy', 'Everyday recipes that takes less than 45 min, with the season in mind'],
    friday: ['Taco fredag', 'Taco can be so much more than ground beef with a spice mix'],
    weekend: ['Dinner projects for the weekend', 'The best way to spend your whole weekend'],
  };
  return { kind, season, title: copy[kind][0], description: copy[kind][1], recipes: eligible.slice(0,limit) };
}

export function chooseFeatured(recipes, ratings = {}, curatedIds = []) {
  const score = recipe => Number.isInteger(ratings[recipe.id]) && ratings[recipe.id] >= 1 && ratings[recipe.id] <= 5 ? ratings[recipe.id] : 0;
  const order = recipe => { const index = curatedIds.indexOf(recipe.id); return index < 0 ? Number.MAX_SAFE_INTEGER : index; };
  return recipes.filter(recipe => recipe.image).sort((a,b) => score(b)-score(a) || order(a)-order(b) || a.title.localeCompare(b.title))[0] ?? null;
}

export function findByIngredients(recipes, query) {
  const normalize = value => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const terms = normalize(query).split(/[\s,]+/).filter(Boolean);
  if (!terms.length) return [];
  return recipes.filter(recipe => {
    const ingredients = normalize((recipe.ingredients ?? []).join(' '));
    return terms.every(term => ingredients.includes(term));
  });
}

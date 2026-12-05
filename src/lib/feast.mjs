// Feast helpers: course grouping, dish anchors, course labels. Pure.

/** In-page anchor id for a dish title ("Salsa verde" → "dish-salsa-verde") */
export function dishAnchor(title) {
  const slug = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `dish-${slug}`;
}

/**
 * Group dishes by course in first-appearance order. Each dish keeps its
 * position in the feast as `index` (stable key for timers and state).
 * @template {{ course?: string | null }} D
 * @param {D[]} dishes
 * @returns {{ course: string, dishes: (D & { index: number })[] }[]}
 */
export function groupByCourse(dishes) {
  const groups = [];
  dishes.forEach((dish, index) => {
    const course = dish.course || 'Dish';
    let group = groups.find((g) => g.course === course);
    if (!group) groups.push((group = { course, dishes: [] }));
    group.dishes.push({ ...dish, index });
  });
  return groups;
}

/** Section label: plural when the course holds several dishes */
export function courseLabel(course, count) {
  if (count < 2 || /s$/i.test(course)) return course;
  return /sh$|ch$/i.test(course) ? `${course}es` : `${course}s`;
}

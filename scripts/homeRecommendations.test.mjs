import test from 'node:test';
import assert from 'node:assert/strict';
import { recommendForDay, chooseFeatured, calendarInOslo, seasonalMatches } from '../src/lib/homeRecommendations.mjs';

const recipe = (id, data = {}) => ({ id, title: id, minutes: 30, marinade: 0, tags: [], ingredients: [], ...data });
const book = [
  recipe('summer-quick', { season: 'Summer', minutes: 20 }),
  recipe('autumn-quick', { season: 'Autumn', minutes: 35 }),
  recipe('overnight', { tags: ['Quick'], minutes: 20, marinade: 480 }),
  recipe('carnitas', { foodType: 'Taco', minutes: 300 }),
  recipe('steak', { title: 'Carne asada tacos', minutes: 35, marinade: 60 }),
  recipe('aguachile', { cuisine: 'mexican', minutes: 25 }),
  recipe('winter-stew', { season: 'Winter', tags: ['Slow-Cook'], minutes: 180 }),
  recipe('autumn-braise', { season: 'Autumn', minutes: 120 }),
];

test('weekdays choose genuinely quick recipes, accounting for marinade time', () => {
  const result = recommendForDay(book, { weekday: 2, month: 10 });
  assert.equal(result.kind, 'weekday');
  assert.equal(result.recipes[0].id, 'autumn-quick');
  assert.ok(result.recipes.every(r => r.minutes + r.marinade <= 45));
  assert.ok(!result.recipes.some(r => r.id === 'overnight'));
});
test('Friday is taco-only, using food type and titles rather than Mexican cuisine', () => {
  const result = recommendForDay(book, { weekday: 5, month: 10 });
  assert.equal(result.kind, 'friday');
  assert.deepEqual(result.recipes.map(r => r.id).sort(), ['carnitas', 'steak']);
});
test('both weekend days choose slow food and prefer the current season', () => {
  for (const weekday of [0,6]) {
    const result = recommendForDay(book, { weekday, month: 10 });
    assert.equal(result.kind, 'weekend');
    assert.equal(result.recipes[0].id, 'autumn-braise');
    assert.ok(result.recipes.every(r => r.minutes >= 90));
  }
});
test('changing the season changes the ranking without inventing recipes', () => {
  assert.equal(recommendForDay(book, { weekday: 1, month: 6 }).recipes[0].id, 'summer-quick');
  assert.equal(recommendForDay(book, { weekday: 6, month: 0 }).recipes[0].id, 'winter-stew');
});
test('empty eligible pools stay honest and do not fill Taco Friday with other dishes', () => {
  assert.deepEqual(recommendForDay([recipe('salad')], { weekday: 5, month: 10 }).recipes, []);
  assert.deepEqual(recommendForDay([recipe('unknown', { minutes: null })], { weekday: 1, month: 10 }).recipes, []);
});
test('featured photograph follows real ratings, with a curated fallback and no made-up score', () => {
  const photos = [recipe('pasta', { image: '/pasta.jpg' }), recipe('tacos', { image: '/tacos.jpg' }), recipe('no-photo')];
  assert.equal(chooseFeatured(photos, {}, ['pasta']).id, 'pasta');
  assert.equal(chooseFeatured(photos, { tacos: 5, pasta: 3, 'no-photo': 5 }, ['pasta']).id, 'tacos');
  assert.equal(chooseFeatured(photos, { tacos: 99, pasta: 4 }, ['pasta']).id, 'pasta');
  assert.equal(chooseFeatured([], {}, []), null);
});
test('Nordic day and month use Oslo time across the UTC date boundary', () => {
  assert.deepEqual(calendarInOslo(new Date('2026-11-05T23:30:00Z')), { weekday: 5, month: 10, date: '2026-11-06' });
});
test('seasonal ingredients use word boundaries instead of matching pear in pearl barley', () => {
  assert.deepEqual(seasonalMatches(recipe('barley', { ingredients: ['100g pearl barley'] }), ['Pears']), []);
  assert.deepEqual(seasonalMatches(recipe('soup', { ingredients: ['1 small celeriac, diced'] }), ['Celeriac', 'Pears']), ['Celeriac']);
});

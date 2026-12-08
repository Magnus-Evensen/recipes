import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitBody } from '../src/lib/recipeBody.mjs';

test('plain numbered steps have no note', () => {
  const r = splitBody('1. Mix\n\n2. Bake\n');
  assert.deepEqual(r, { steps: ['Mix', 'Bake'], headings: [null, null], note: [] });
});

test('trailing paragraphs become the note, not part of the last step', () => {
  const r = splitBody('1. Mix\n\n2. Bake until set\n\nBetter the next day.\n\nFreezes well.\n');
  assert.deepEqual(r.steps, ['Mix', 'Bake until set']);
  assert.deepEqual(r.note, ['Better the next day.', 'Freezes well.']);
});

test('a note that starts with a digit-free sentence is still split off', () => {
  const r = splitBody('1. Cook\n\nServe with rice.');
  assert.deepEqual(r, { steps: ['Cook'], headings: [null], note: ['Serve with rice.'] });
});

test('empty body gives empty result', () => {
  assert.deepEqual(splitBody(''), { steps: [], headings: [], note: [] });
});

test('section headings open on the following step and never become steps', () => {
  const r = splitBody(
    'Filling:\n\n1. Toast\n\n2. Grind\n\nPrepping the meat:\n\n3. Roll\n\nCooking (2 h):\n\n4. Roast\n\nServe warm.\n'
  );
  assert.deepEqual(r.steps, ['Toast', 'Grind', 'Roll', 'Roast']);
  assert.deepEqual(r.headings, ['Filling', null, 'Prepping the meat', 'Cooking (2 h)']);
  assert.deepEqual(r.note, ['Serve warm.']);
});

test('sections that restart their numbering still split', () => {
  const r = splitBody('Chops:\n\n1. Salt\n\n2. Sear\n\nSalad:\n\n1. Char\n');
  assert.deepEqual(r.steps, ['Salt', 'Sear', 'Char']);
  assert.deepEqual(r.headings, ['Chops', null, 'Salad']);
});

test('a step ending in a colon keeps its text when no blank line precedes it', () => {
  const r = splitBody('1. Make the dressing:\n2. Toss\n');
  assert.deepEqual(r.steps, ['Make the dressing:', 'Toss']);
  assert.deepEqual(r.headings, [null, null]);
});

test('line breaks inside a step are kept', () => {
  const r = splitBody('1. Make the filling.\nFor the mortar: smash.\nFor a knife: chop.\n\n2. Roll\n');
  assert.deepEqual(r.steps, ['Make the filling.\nFor the mortar: smash.\nFor a knife: chop.', 'Roll']);
});

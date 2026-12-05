import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dishAnchor, groupByCourse, courseLabel } from '../src/lib/feast.mjs';

test('dishAnchor slugs the title and strips accents', () => {
  assert.equal(dishAnchor('Salsa verde'), 'dish-salsa-verde');
  assert.equal(dishAnchor('Polenta with mushroom and chestnut ragù'), 'dish-polenta-with-mushroom-and-chestnut-ragu');
  assert.equal(dishAnchor('Fennel, pear and walnut salad'), 'dish-fennel-pear-and-walnut-salad');
});

test('groupByCourse keeps first-appearance order and feast-wide indexes', () => {
  const groups = groupByCourse([
    { title: 'A', course: 'Starter' },
    { title: 'B', course: 'Main' },
    { title: 'C', course: 'Starter' },
  ]);
  assert.deepEqual(groups, [
    { course: 'Starter', dishes: [{ title: 'A', course: 'Starter', index: 0 }, { title: 'C', course: 'Starter', index: 2 }] },
    { course: 'Main', dishes: [{ title: 'B', course: 'Main', index: 1 }] },
  ]);
});

test('groupByCourse files course-less dishes under "Dish"', () => {
  assert.deepEqual(groupByCourse([{ title: 'A' }]), [{ course: 'Dish', dishes: [{ title: 'A', index: 0 }] }]);
});

test('courseLabel pluralises only when a course holds several dishes', () => {
  assert.equal(courseLabel('Starter', 2), 'Starters');
  assert.equal(courseLabel('Sauce', 1), 'Sauce');
  assert.equal(courseLabel('Sides', 3), 'Sides');
  assert.equal(courseLabel('Dish', 2), 'Dishes');
});

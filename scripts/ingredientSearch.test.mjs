import test from 'node:test';
import assert from 'node:assert/strict';
import { findByIngredients } from '../src/lib/homeRecommendations.mjs';
const recipes=[
 {id:'lemon',title:'Roast supper',ingredients:['1 lemon','2 cloves garlic','chicken thighs']},
 {id:'title-only',title:'Lemon cake',ingredients:['flour','sugar']},
 {id:'salad',title:'Salad',ingredients:['Chickpeas','Lemon juice']},
];
test('pantry search checks ingredients, not just dish names',()=>{
 assert.deepEqual(findByIngredients(recipes,'LEMON').map(r=>r.id),['lemon','salad']);
});
test('multiple pantry ingredients narrow the selection',()=>{
 assert.deepEqual(findByIngredients(recipes,'lemon, garlic').map(r=>r.id),['lemon']);
});
test('blank and unmatched searches stay empty',()=>{
 assert.deepEqual(findByIngredients(recipes,'  '),[]);
 assert.deepEqual(findByIngredients(recipes,'truffle'),[]);
});

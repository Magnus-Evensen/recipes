import test from 'node:test';
import assert from 'node:assert/strict';

test('recipe images work on both root and subdirectory deployments',async()=>{
 const {recipeImageUrl}=await import('../src/lib/recipeImages.mjs');
 assert.equal(recipeImageUrl('/images/recipes/carnitas.webp','/recipes'),'/recipes/images/recipes/carnitas.webp');
 assert.equal(recipeImageUrl('/images/recipes/carnitas.webp',''),'/images/recipes/carnitas.webp');
 assert.equal(recipeImageUrl('images/recipes/carnitas.webp','/recipes/'),'/recipes/images/recipes/carnitas.webp');
});
test('old planner meals with an already-prefixed image do not duplicate the deployment path',async()=>{
 const {recipeImageUrl}=await import('../src/lib/recipeImages.mjs');
 assert.equal(recipeImageUrl('/recipes/images/recipes/bolognese.jpg','/recipes'),'/recipes/images/recipes/bolognese.jpg');
 assert.equal(recipeImageUrl('/recipes/recipes/images/recipes/bolognese.jpg','/recipes'),'/recipes/images/recipes/bolognese.jpg');
 assert.equal(recipeImageUrl('/recipes-extra/image.jpg','/recipes'),'/recipes/recipes-extra/image.jpg');
});
test('absolute image URLs stay intact and missing images stay absent',async()=>{
 const {recipeImageUrl}=await import('../src/lib/recipeImages.mjs');
 assert.equal(recipeImageUrl('https://example.com/food.jpg','/recipes'),'https://example.com/food.jpg');
 assert.equal(recipeImageUrl('//example.com/food.jpg','/recipes'),'//example.com/food.jpg');
 assert.equal(recipeImageUrl(null,'/recipes'),undefined);
});

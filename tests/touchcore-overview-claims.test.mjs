import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, existsSync} from 'node:fs';

// Added by the assistant after a browser review found the overview saying "four"
// recipes while seven exist. The page text must match the folders on disk.
const root = new URL('../touchcore/', import.meta.url);
const words = ['zero','one','two','three','four','five','six','seven','eight','nine','ten'];
const recipes = readdirSync(new URL('recipes/', root), {withFileTypes: true})
  .filter(d => d.isDirectory() && existsSync(new URL(`recipes/${d.name}/index.html`, root)))
  .map(d => d.name).filter(n => n !== 'shared');

test('the overview and the recipes page state the real number of recipes', () => {
  const n = recipes.length;
  assert.ok(n >= 1 && n <= 10);
  const overview = readFileSync(new URL('index.html', root), 'utf8');
  const recipePage = readFileSync(new URL('recipes/index.html', root), 'utf8');
  assert.match(overview, new RegExp(`${words[n]} small non-game recipes`, 'i'));
  assert.match(recipePage, new RegExp(`${words[n]} small recipes`, 'i'));
  assert.match(readFileSync(new URL('README.md', root), 'utf8'), new RegExp(`${words[n]} small non-game examples`, 'i'));
});

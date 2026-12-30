// Testes do solver com receitas mínimas escritas à mão (não precisam de internet).
const test = require('node:test');
const assert = require('node:assert/strict');
const { solve, dayHash } = require('../colmeia-bot.user.js');

const TAGS = { planks: ['birch_planks', 'oak_planks'] };
const expand = (o) => (o[0] === '#' ? TAGS[o.slice(1)] || [] : [o]);
const shaped = (out, pattern, key) => ({ type: 'crafting_shaped', out, pattern, key });
const shapeless = (out, ...ingredients) => ({ type: 'crafting_shapeless', out, ingredients });
const outs = (hive, recipes) => solve(hive, recipes, expand).map((a) => a.out);

test('monta receita com forma nas casas certas', () => {
  const pickaxe = shaped('diamond_pickaxe', ['XXX', ' # ', ' # '], { X: ['diamond'], '#': ['stick'] });
  const [a] = solve(['stick', 'diamond'], [pickaxe], expand);
  assert.deepEqual(a.grid, ['diamond', 'diamond', 'diamond', null, 'stick', null, null, 'stick', null]);
});

test('tag aceita qualquer item dela que esteja na colmeia', () => {
  const [a] = solve(['oak_planks'], [shaped('stick', ['#', '#'], { '#': ['#planks'] })], expand);
  assert.deepEqual(a.grid, ['oak_planks', null, null, 'oak_planks', null, null, null, null, null]);
});

test('ignora receita com ingrediente fora da colmeia', () => {
  assert.deepEqual(outs(['coal'], [shapeless('torch', ['coal'], ['stick'])]), []);
});

test('receita sem forma pode repetir o mesmo item', () => {
  const [a] = solve(['paper', 'leather'], [shapeless('book', ['paper'], ['paper'], ['paper'], ['leather'])], expand);
  assert.deepEqual(a.grid.slice(0, 5), ['paper', 'paper', 'paper', 'leather', null]);
});

test('duas receitas do mesmo item contam uma vez, usando a que dá pra fazer', () => {
  const recipes = [shapeless('dye', ['poppy']), shapeless('dye', ['beetroot']), shapeless('dye', ['rose'])];
  assert.deepEqual(outs(['beetroot', 'rose'], recipes), ['dye']);
});

test('fornalha não entra', () => {
  assert.deepEqual(outs(['sand'], [{ type: 'smelting', out: 'glass', ingredients: [['sand']] }]), []);
});

test('link de outra data sai no formato que o jogo aceita', () => {
  // link conferido no site: abre a colmeia de 31/12/2026
  assert.equal(dayHash('2026-12-31'), '#d=eyJnIjoiY29sbWVpYSIsInMiOiJjb2xtZWlhLWRpYS0yMDI2LTEyLTMxIiwibyI6e30sInIiOjAsInNjIjp7'
    + 'Im4iOjAsIm9mIjowfSwidCI6MCwibiI6IkRpYSAzMS8xMiJ9fGl2OHZvZA');
});

// Testes das regras do Cave Fundo (não precisam de internet).
const test = require('node:test');
const assert = require('node:assert/strict');
const { rankAnswers, canonicalItem, dayHash } = require('../cave-fundo-bot.user.js');

const fame = (table) => (id) => table[id] || 1;

test('sem respostas reais, prefere a menos famosa', () => {
  const [best, , worst] = rankAnswers(['creeper', 'vex', 'zombie'], fame({ creeper: 10, zombie: 9, vex: 2 }));
  assert.equal(best.id, 'vex');
  assert.equal(worst.id, 'creeper');
});

test('resposta que ninguém deu vale 25 quando já tem gente suficiente', () => {
  const [best, next] = rankAnswers(['a', 'b', 'c'], fame({}), 30, { a: 20, b: 10 });
  assert.deepEqual(best, { id: 'c', pts: 25 });
  assert.equal(next.id, 'b');
});

test('com pouca gente, inédita ainda não ganha o máximo', () => {
  assert.ok(rankAnswers(['a', 'b'], fame({}), 29, { a: 29 }).every((r) => r.pts <= 22));
});

test('pontos ficam entre 2 e 22 fora do caso inédito', () => {
  const ids = Array.from({ length: 200 }, (_, i) => 'x' + i);
  const ranked = rankAnswers(['famosa', ...ids], fame({ famosa: 10 }));
  assert.equal(ranked[0].pts, 22);
  assert.equal(ranked.at(-1).id, 'famosa');
  assert.ok(ranked.every((r) => r.pts >= 2 && r.pts <= 22));
});

test('variações do mesmo item viram uma resposta só', () => {
  const items = new Set(['candle', 'red_candle', 'white_bed', 'blue_bed', 'copper_bulb', 'iron_ore', 'deepslate_iron_ore', 'red_sand', 'sand']);
  const canon = (id) => canonicalItem(id, (x) => items.has(x));
  assert.equal(canon('red_candle'), 'candle');
  assert.equal(canon('blue_bed'), 'white_bed');
  assert.equal(canon('waxed_oxidized_copper_bulb'), 'copper_bulb');
  assert.equal(canon('deepslate_iron_ore'), 'iron_ore');
  assert.equal(canon('red_sand'), 'red_sand');
});

test('link de outra data leva os dados da partida', () => {
  const raw = Buffer.from(dayHash('2026-12-31').slice(3), 'base64url').toString();
  assert.equal(JSON.parse(raw.slice(0, raw.lastIndexOf('|'))).s, 'cava-dia-2026-12-31');
});

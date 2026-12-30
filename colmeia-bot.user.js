// ==UserScript==
// @name         Bot da Colmeia de Crafting
// @namespace    projeto-mine
// @version      1.0.0
// @description  Acha e monta todas as receitas da Colmeia de Crafting (MinePuzzle)
// @match        https://minepuzzle.net/pt/colmeia-de-crafting/*
// @match        https://minepuzzle.net/en/crafting-hive/*
// @match        https://minepuzzle.net/es/colmena-de-crafteo/*
// @match        https://minepuzzle.net/games/colmeia/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==
(function () {
  'use strict';

  // ---------------------------------------------------------------- solver (sem DOM, testável no Node)

  // Todas as receitas da bancada que dá pra montar só com os itens da colmeia, uma por item fabricado.
  // recipes: formato do jogo; expand: '#planks' -> itens da tag, 'stick' -> ['stick'].
  // Devolve [{ out, grid }], com grid = 9 casas (id do item ou null).
  function solve(hive, recipes, expand) {
    const pick = (options) => {
      const accepted = new Set(options.flatMap(expand));
      return hive.find((id) => accepted.has(id)) || null;
    };
    const byOut = new Map();
    for (const r of recipes) {
      if (byOut.has(r.out)) continue;
      const grid = gridFor(r, pick);
      if (grid) byOut.set(r.out, { out: r.out, grid });
    }
    return [...byOut.values()];
  }

  // Mesa 3x3 preenchida com a receita, ou null se faltar algum ingrediente.
  function gridFor(recipe, pick) {
    const grid = Array(9).fill(null);
    let cells;
    if (recipe.type === 'crafting_shaped') {
      cells = recipe.pattern.flatMap((row, y) =>
        [...row].map((ch, x) => [y * 3 + x, ch]).filter(([, ch]) => ch !== ' ').map(([i, ch]) => [i, recipe.key[ch]]));
    } else if (recipe.type === 'crafting_shapeless') {
      cells = recipe.ingredients.map((options, i) => [i, options]);
    } else {
      return null; // fornalha, cortador de pedra etc.
    }
    for (const [i, options] of cells) {
      grid[i] = pick(options);
      if (!grid[i]) return null;
    }
    return cells.length ? grid : null;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { solve };
    return;
  }

  // ---------------------------------------------------------------- ler e jogar pela tela

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => [...document.querySelectorAll(sel)];
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  const iconId = (img) => { const m = img && img.src.match(/\/icons\/([^/]+)\.png/); return m ? m[1] : null; };

  const readHive = () => $$('#hive .hex').map((hex) => hex.dataset.id);
  const readFound = () => new Set($$('#found .fi img').map(iconId));
  const readGrid = () => $$('#grid .cell').map((cell) => iconId(cell.querySelector('img')));
  const readOutput = () => iconId($('#out img'));
  const isOver = () => !$('#result').hidden || !!$('#dailyCard');

  // O jogo escuta pointerdown/pointerup no document e redesenha tudo a cada jogada:
  // por isso o elemento é sempre buscado de novo antes do toque.
  function tap(sel) {
    const target = $(sel);
    const init = { bubbles: true, cancelable: true, button: 0, pointerId: 1, isPrimary: true };
    target.dispatchEvent(new PointerEvent('pointerdown', { ...init, buttons: 1 }));
    document.dispatchEvent(new PointerEvent('pointerup', init));
  }

  class Stopped extends Error {}
  let running = false;

  async function pause(ms) {
    await sleep(ms);
    if (!running) throw new Stopped();
  }

  // Monta a receita na mesa, sem testar.
  async function place(answer, delay) {
    if (readGrid().some(Boolean)) $('#bClear').click();
    for (const id of new Set(answer.grid.filter(Boolean))) {
      if (!$(`#hive .hex[data-id="${id}"]`).classList.contains('held')) {
        tap(`#hive .hex[data-id="${id}"]`);
        await pause(delay);
      }
      for (let i = 0; i < 9; i++) {
        if (answer.grid[i] !== id) continue;
        tap(`#grid .cell[data-i="${i}"]`);
        await pause(delay);
      }
    }
    if (readOutput() !== answer.out) throw new Error(`a mesa não formou ${window.MC.name(answer.out)}`);
  }

  function pending() {
    const found = readFound();
    return solve(readHive(), window.MC.recipes, window.MC.expand).filter((a) => !found.has(a.out));
  }

  async function playAll(delay) {
    const failed = [];
    const todo = pending();
    for (const [n, answer] of todo.entries()) {
      say(`${n + 1}/${todo.length}: ${window.MC.name(answer.out)}`);
      try {
        await place(answer, delay);
      } catch (e) {
        if (e instanceof Stopped) throw e;
        failed.push(window.MC.name(answer.out));
        continue;
      }
      $('#out').click();
      await pause(delay * 3);
    }
    if (failed.length) return `Não consegui montar: ${failed.join(', ')}`;
    return isOver() ? 'Colmeia completa!' : 'Acabaram as receitas que conheço, mas o jogo ainda pede mais.';
  }

  async function hint(delay) {
    const [answer] = pending();
    if (!answer) return 'Não falta nenhuma receita.';
    await place(answer, delay);
    return `${window.MC.name(answer.out)}: clique no resultado pra confirmar.`;
  }

  // ---------------------------------------------------------------- painel

  const SPEEDS = { Devagar: 350, Normal: 90, Turbo: 0 };
  let status, buttons, stopButton;
  const say = (text) => { status.textContent = text; };

  async function run(action, delay) {
    if (running) return;
    if (isOver()) return say('A colmeia de hoje já terminou. Volte amanhã!');
    running = true;
    buttons.forEach((b) => { b.disabled = true; });
    stopButton.disabled = false;
    try {
      say(await action(delay));
    } catch (e) {
      say(e instanceof Stopped ? 'Parado.' : `Erro: ${e.message}`);
      if (!(e instanceof Stopped)) console.error('[colmeia-bot]', e);
    } finally {
      running = false;
      buttons.forEach((b) => { b.disabled = false; });
      stopButton.disabled = true;
    }
  }

  function buildPanel() {
    const panel = document.createElement('div');
    panel.id = 'colmeiaBot';
    panel.innerHTML = `
      <style>
        #colmeiaBot { position: fixed; right: 12px; bottom: 48px; z-index: 9999; width: 270px; box-sizing: border-box; padding: 10px;
          background: #c6c6c6; color: #222; border: 3px solid #000; font-size: 15px; line-height: 1.3; }
        #colmeiaBot .row { display: flex; gap: 6px; margin-top: 8px; }
        #colmeiaBot button, #colmeiaBot select { flex: 1 1 auto; min-height: 34px; padding: 0 6px; font: inherit; cursor: pointer; }
        #colmeiaBot button:disabled { opacity: .5; cursor: default; }
      </style>
      <div data-bot="status" role="status">Bot pronto.</div>
      <div class="row">
        <button type="button" data-bot="all">Resolver</button>
        <button type="button" data-bot="hint">Dica</button>
        <button type="button" data-bot="stop" disabled>Parar</button>
      </div>
      <div class="row"><select data-bot="speed" aria-label="Velocidade"></select></div>`;
    const part = (name) => panel.querySelector(`[data-bot="${name}"]`);
    const speed = part('speed');
    for (const name of Object.keys(SPEEDS)) speed.add(new Option(name, name, name === 'Normal', name === 'Normal'));
    status = part('status');
    stopButton = part('stop');
    buttons = [part('all'), part('hint')];
    part('all').addEventListener('click', () => run(playAll, SPEEDS[speed.value]));
    part('hint').addEventListener('click', () => run(hint, SPEEDS[speed.value]));
    stopButton.addEventListener('click', () => { running = false; });
    document.body.append(panel);
  }

  // Os dados do jogo chegam depois da página: espera a colmeia (ou o cartão de "já jogou hoje") aparecer.
  (async function start() {
    if ($('#colmeiaBot')) return;
    for (let i = 0; i < 100 && !$('#hive .hex') && !$('#dailyCard'); i++) await sleep(200);
    buildPanel();
    if (!$('#hive .hex') && !$('#dailyCard')) say('Não achei a colmeia: o site pode ter mudado.');
  })();
})();

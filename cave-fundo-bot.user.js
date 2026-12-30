// ==UserScript==
// @name         Bot do Cave Fundo
// @namespace    projeto-mine
// @version      1.1.0
// @description  Responde o Cave Fundo (MinePuzzle) com a resposta que cava mais blocos: um jogador e multijogador
// @match        https://minepuzzle.net/pt/cave-fundo/*
// @match        https://minepuzzle.net/en/dig-deep/*
// @match        https://minepuzzle.net/es/cava-hondo/*
// @match        https://minepuzzle.net/games/cava/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==
(function () {
  'use strict';

  // ---------------------------------------------------------------- regras do jogo (sem DOM, testáveis no Node)

  // Pesos iguais aos do jogo: a estimativa de fama vale como 80 jogadores, e a partir de 30 respostas reais
  // quem dá uma resposta inédita ganha o máximo.
  const PRIOR = 80, MIN_REAL = 30;

  // Respostas válidas da que cava mais pra que cava menos: [{ id, pts }].
  // fameOf: id -> fama estimada; total: quantos já responderam a pergunta hoje; real: { id: quantos deram essa resposta }.
  function rankAnswers(ids, fameOf, total = 0, real = {}) {
    const weight = new Map(ids.map((id) => [id, fameOf(id) ** 3]));
    const sum = [...weight.values()].reduce((a, b) => a + b, 0) || 1;
    return ids.map((id) => {
      const count = real[id] || 0;
      const share = (count + PRIOR * weight.get(id) / sum) / (total + PRIOR);
      const pts = total >= MIN_REAL && !count ? 25
        : Math.max(2, Math.min(22, Math.round(3 + 4 * Math.log2(0.15 / share))));
      return { id, pts, share };
    }).sort((a, b) => b.pts - a.pts || a.share - b.share).map(({ id, pts }) => ({ id, pts }));
  }

  // Variações de um item (cor, oxidação, minério de deepslate) contam como uma resposta só.
  const COLORS = ['light_blue', 'light_gray', 'white', 'orange', 'magenta', 'yellow', 'lime', 'pink', 'gray', 'cyan', 'purple',
    'blue', 'brown', 'green', 'red', 'black'];
  const DYED = ['wool', 'carpet', 'candle', 'bed', 'banner', 'concrete', 'concrete_powder', 'terracotta', 'glazed_terracotta',
    'stained_glass', 'stained_glass_pane', 'shulker_box', 'harness', 'dye', 'bundle'];
  function canonicalItem(id, exists) {
    let base = id.replace(/^waxed_/, '').replace(/^(exposed|weathered|oxidized)_/, '').replace(/^deepslate_(.+_ore)$/, '$1');
    const color = COLORS.find((c) => base.startsWith(c + '_'));
    const family = color && base.slice(color.length + 1);
    if (DYED.includes(family)) base = exists(family) ? family : 'white_' + family;
    return exists(base) ? base : id;
  }

  // Trecho "#d=..." que faz o jogo abrir a partida de outra data ('AAAA-MM-DD'). É o formato do "Desafiar um amigo"
  // (core/challenge.js do site): dados + soma de verificação em base64. A partida é avulsa e não mexe na de hoje.
  function dayHash(day) {
    const [, month, date] = day.split('-');
    const data = JSON.stringify({ g: 'cava', s: 'cava-dia-' + day, o: {}, r: 0, sc: { d: 0 }, t: 0, n: `Dia ${date}/${month}` });
    let sum = 2166136261;
    for (const ch of 'mp' + data) sum = Math.imul(sum ^ ch.charCodeAt(0), 16777619);
    const code = btoa(data + '|' + (sum >>> 0).toString(36));
    return '#d=' + code.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { rankAnswers, canonicalItem, dayHash };
    return;
  }

  // ---------------------------------------------------------------- perguntas e respostas (dados que o jogo já carregou)

  const { MC } = window;
  const $ = (sel) => document.querySelector(sel);
  const visible = (sel) => !!$(sel) && !$(sel).hidden;
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

  // Mesmo formato de dados que as perguntas do jogo (prompts.js) esperam receber em ok(D).
  function buildData() {
    const known = (ids) => [...new Set(ids)].filter((id) => MC.byId[id]);
    return {
      mobs: Object.keys(window.MOBDLE).filter((id) => MC.mobs[id]).map((id) => {
        const [tipo, dim, amb, atq, vida, ver] = window.MOBDLE[id];
        return { id, tipo, dim, amb, atq, vida, ver };
      }),
      items: MC.items.map((i) => i.id),
      tag: (t) => (MC.tags.item[t] || []).filter((id) => MC.byId[id]),
      btag: (t) => (MC.tags.block[t] || []).filter((id) => MC.byId[id]),
      usedIn: (id) => known([...(MC.usedIn[id] || [])].filter(MC.isCrafting).map((r) => r.out)),
      made: (type) => known(MC.recipes.filter((r) => r.type === type).map((r) => r.out)),
      biomes: window.CAVA_BIOMES.map(([id, dim, en, pt, es, rain, tags]) => ({ id, dim, en, pt, es, rain, tags: tags || [] })),
      ench: window.CAVA_ENCH.map(([id, g, en, pt, es, max, table, items]) => ({ id, g, en, pt, es, max, table, items: items || [] })),
      effects: window.CAVA_EFFECTS.map(([id, b, en, pt, es]) => ({ id, bad: b === 'B', en, pt, es })),
      yt: (window.CAVA_YT || []).map(([id, nome, nick, fama]) => ({ id, nome, nick, fama })),
    };
  }

  let data;
  const lists = { mob: 'mobs', biome: 'biomes', ench: 'ench', effect: 'effects', yt: 'yt' };

  function nameOf(kind, id) {
    if (kind === 'item') return MC.name(id);
    if (kind === 'mob') return MC.mobName(id);
    const entry = data[lists[kind]].find((x) => x.id === id);
    return kind === 'yt' ? entry.nome : entry[MC.LANG] || entry.en;
  }

  // Algumas respostas valem mas não existem na busca do jogo (ex.: mob novo ainda sem ficha): não dá pra responder com elas.
  const canType = (kind, id) => (kind === 'item' ? !!MC.byId[id] : data[lists[kind]].some((x) => x.id === id));

  function fameOf(kind, id) {
    const fame = window.CAVA_FAME[kind] && window.CAVA_FAME[kind][id];
    if (fame) return fame;
    if (kind === 'yt') return data.yt.find((y) => y.id === id).fama;
    if (kind !== 'mob') return 1;
    const mob = data.mobs.find((m) => m.id === id); // mob sem nota: os mais antigos são mais lembrados
    return !mob ? 1 : mob.ver <= 0 ? 2.5 : mob.ver <= 8 ? 2 : mob.ver <= 14 ? 1.5 : 1;
  }

  const seed = () => (MC.challenge.incoming ? String(MC.challenge.incoming.s) : 'cava-dia-' + MC.daily.key);
  const seedDay = () => { const m = seed().match(/^cava-dia-(\d{4}-\d\d-\d\d)$/); return m ? m[1] : null; };

  // Contagem pública de respostas do dia, a mesma que o jogo usa. Pede uma vez só por partida.
  let countsFor = null, countsPromise = null;
  function loadCounts() {
    const day = seedDay();
    if (countsFor !== day) { countsFor = day; countsPromise = fetchCounts(day); }
    return countsPromise;
  }
  async function fetchCounts(day) {
    const empty = { n: {}, c: {} };
    if (!day) return empty;
    try {
      const hub = JSON.parse(localStorage.getItem('cava.counts'));
      if (hub && hub.d === day && hub.n && hub.c && Date.now() - hub.at < 2 * 3600 * 1000) return hub;
    } catch (e) { /* sem cópia salva: pede ao site */ }
    try {
      const res = await fetch(MC.base + 'api/cava?d=' + day);
      const body = res.ok && await res.json();
      return body && body.n && body.c ? body : empty;
    } catch (e) { return empty; } // sem rede: fica só a estimativa de fama, como no jogo
  }

  // No multijogador qualquer pergunta pode cair, e os pontos do servidor batem com a contagem do último dia em que ela
  // saiu no desafio do dia. Dia passado não muda mais: cada um é pedido uma vez só e fica guardado neste navegador.
  const HISTORY_KEY = 'caveBot.history', MAX_DAYS = 40;
  let historyPromise = null;
  const loadHistory = () => (historyPromise = historyPromise || fetchHistory());
  async function fetchHistory() {
    let history = { until: 0, prompts: {} }; // until: último dia já lido; prompts: { pergunta: { day, n, c } }
    try { history = JSON.parse(localStorage.getItem(HISTORY_KEY)) || history; } catch (e) { /* começa do zero */ }
    const yesterday = MC.dayIndex() - 1;
    const missing = new Set(window.CAVA_PROMPTS.map((p) => p.id));
    let complete = true;
    for (let day = yesterday; day > history.until && day > yesterday - MAX_DAYS && missing.size; day -= 5) {
      const batch = [0, 1, 2, 3, 4].map((i) => day - i).filter((d) => d > history.until);
      await Promise.all(batch.map(async (d) => {
        try {
          const res = await fetch(MC.base + 'api/cava?d=' + MC.keyOfDay(d));
          const { n, c } = await res.json();
          for (const id of Object.keys(n)) {
            if (n[id] < MIN_REAL) continue;
            missing.delete(id);
            if (!history.prompts[id] || history.prompts[id].day < d) history.prompts[id] = { day: d, n: n[id], c: c[id] || {} };
          }
        } catch (e) { complete = false; } // tenta de novo na próxima visita
      }));
    }
    if (complete) history.until = yesterday;
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(history)); } catch (e) { /* sem espaço: vale só agora */ }
    return history.prompts;
  }

  // { n: quantos responderam, c: { resposta: quantos } } da pergunta, no modo em que se está jogando.
  async function countsOf(promptId) {
    if (inMultiplayer()) return (await loadHistory())[promptId] || {};
    const counts = await loadCounts();
    return { n: counts.n[promptId], c: counts.c[promptId] };
  }

  // Pergunta na tela e as respostas em ordem: { kind, answers: [{ id, pts }] }.
  async function solveQuestion() {
    const text = $('#qText').textContent;
    const prompt = [...window.CAVA_PROMPTS, window.CAVA_YT_PROMPT].find((p) => p && (p.t[MC.LANG] || p.t.en) === text);
    if (!prompt) throw new Error(`não conheço a pergunta "${text}"`);
    const { kind } = prompt;
    const ids = prompt.ok(data).map((id) => (kind === 'item' ? canonicalItem(id, (x) => !!MC.byId[x]) : id));
    ids.sort(() => Math.random() - 0.5); // empate de raridade: varia a resposta de uma partida pra outra
    const { n, c } = await countsOf(prompt.id);
    const ranked = rankAnswers([...new Set(ids)], (id) => fameOf(kind, id), n, c);
    return { kind, answers: ranked.filter(({ id }) => canType(kind, id)) };
  }

  // ---------------------------------------------------------------- jogar pela tela

  const inMultiplayer = () => document.body.classList.contains('multi');
  // No multijogador, em sala pública os adversários são desconhecidos: o bot só joga lá se o nick avisar que é bot.
  // Em sala privada, só entra quem recebeu o código. A tela de espera (#mSala) mostra o tipo da sala e o nick.
  const inRoom = () => inMultiplayer() && (visible('#mSala') || visible('#mFim') || document.body.classList.contains('jogando'));
  const isPrivateRoom = () => $('#mSala').textContent.includes(MC.t('cm.salaPriv'));
  const nickSaysBot = () => { const me = $('#mSala .ln.eu .nm'); return !!me && /bot/i.test(me.textContent); };
  const allowed = () => !inMultiplayer() || (inRoom() && (isPrivateRoom() || nickSaysBot()));
  const NEEDS_NICK = 'Sala pública: entre com um nick que tenha "bot" (ex.: Steve_bot).';
  const answering = () => !!$('#qText').textContent && !$('#q').disabled && !$('#searchBox').classList.contains('off');

  // As respostas do dia de cada jogador definem a raridade pra todo mundo. As do bot não podem entrar nessa conta:
  // esta marca é a do próprio jogo pra "este navegador já mandou as respostas de hoje".
  const keepOutOfStats = () => localStorage.setItem('cava.sent', MC.daily.key);

  class Stopped extends Error {}
  let running = false;

  async function pause(ms) {
    await sleep(ms);
    if (!running) throw new Stopped();
    if (!allowed()) throw new Error(inRoom() ? NEEDS_NICK : 'você saiu da sala');
  }

  // Digita o nome e escolhe na lista. Devolve false se o item não aparecer (nomes repetidos passam do limite da lista).
  async function submit(kind, id) {
    const name = nameOf(kind, id);
    const input = $('#q');
    input.value = name;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    for (let i = 0; i < 12; i++) {
      await pause(50);
      const row = [...document.querySelectorAll('#results .res')].find((r) => r.textContent === name
        && (kind !== 'item' || r.querySelector('img').src.includes(`/${id}.png`)));
      if (!row) continue;
      row.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      return true;
    }
    return false;
  }

  // No multijogador quem dá os pontos é o servidor: aqui é uma previsão.
  const describe = (kind, { id, pts }) => `${nameOf(kind, id)} (${inMultiplayer() ? '~' : ''}+${pts})`;

  async function answerQuestion() {
    const { kind, answers } = await solveQuestion();
    for (const answer of answers) {
      say(describe(kind, answer));
      if (await submit(kind, answer.id)) return;
    }
    throw new Error('nenhuma resposta apareceu na busca');
  }

  async function playAll() {
    if (visible('#start')) $('#bStart').click();
    while (!visible('#over')) {
      if (answering()) {
        await answerQuestion();
        while (answering()) await pause(50);
      } else if (visible('#reveal')) {
        await pause(1200); // tempo de ler o resultado
        if (visible('#reveal')) $('#bNext').click();
      }
      await pause(100);
    }
    return `Pronto: ${$('#overN').textContent} blocos!`;
  }

  // Pode ser ligado já na tela de espera: responde cada rodada até a partida acabar.
  async function playMatch() {
    say('Esperando a pergunta...');
    while (visible('#mFim')) await pause(100); // resultado da partida anterior ainda na tela
    while (!visible('#mFim')) {
      if (answering()) {
        await answerQuestion();
        while (answering()) await pause(50);
      }
      await pause(100);
    }
    return 'Partida encerrada.';
  }

  async function hint() {
    if (!answering()) return visible('#start') ? 'Clique em Começar e peça a dica na pergunta.' : 'Espere a próxima pergunta.';
    const { kind, answers } = await solveQuestion();
    return answers.slice(0, 3).map((answer) => describe(kind, answer)).join(' · ');
  }

  function openDay(day) {
    if (!day) return say('Escolha uma data.');
    // hoje abre a partida normal, que vale pra sequência
    const hash = day === MC.daily.key ? '' : dayHash(day);
    history.replaceState(null, '', location.pathname + hash);
    location.reload(); // o jogo só lê o link ao carregar
  }

  // ---------------------------------------------------------------- painel

  let status, buttons, stopButton;
  const say = (text) => { status.textContent = text; };

  async function run(action) {
    if (running) return;
    if (!allowed()) return say(NEEDS_NICK);
    if (visible('#over') || $('#dailyCard')) return say('Esta partida já terminou. Abra outra data abaixo.');
    running = true;
    if (!inMultiplayer()) keepOutOfStats();
    buttons.forEach((b) => { b.disabled = true; });
    stopButton.disabled = false;
    try {
      say(await action());
    } catch (e) {
      say(e instanceof Stopped ? 'Parado.' : `Erro: ${e.message}`);
      if (!(e instanceof Stopped)) console.error('[cave-fundo-bot]', e);
    } finally {
      running = false;
      buttons.forEach((b) => { b.disabled = false; });
      stopButton.disabled = true;
    }
  }

  function buildPanel() {
    const panel = document.createElement('div');
    panel.id = 'caveBot';
    panel.innerHTML = `
      <style>
        #caveBot { position: fixed; right: 12px; bottom: 48px; z-index: 9999; width: 270px; box-sizing: border-box;
          padding: 10px; background: #c6c6c6; color: #222; border: 3px solid #000; font-size: 15px; line-height: 1.3; }
        #caveBot[hidden], #caveBot .row[hidden] { display: none; }
        #caveBot .row { display: flex; gap: 6px; margin-top: 8px; }
        #caveBot button, #caveBot input { flex: 1 1 auto; min-height: 34px; padding: 0 6px; font: inherit; cursor: pointer; }
        #caveBot input { flex: 1 1 0; min-width: 0; box-sizing: border-box; padding: 0 4px; }
        #caveBot [data-bot="open"] { flex: 0 0 auto; }
        /* celular: acima do campo de resposta; digitando, só a dica no topo, pra não tapar a lista */
        @media (max-width: 600px) {
          #caveBot { left: 12px; width: auto; bottom: 86px; }
          body:has(#q:focus) #caveBot { top: 0; bottom: auto; padding: 4px 8px; }
          body:has(#q:focus) #caveBot .row { display: none; }
        }
        #caveBot button:disabled { opacity: .5; cursor: default; }
      </style>
      <div data-bot="status" role="status">Bot pronto.</div>
      <div class="row">
        <button type="button" data-bot="all">Resolver</button>
        <button type="button" data-bot="hint">Dica</button>
        <button type="button" data-bot="stop" disabled>Parar</button>
      </div>
      <div class="row" data-bot="other">
        <input type="date" data-bot="day" aria-label="Data da partida">
        <button type="button" data-bot="open">Abrir</button>
      </div>`;
    const part = (name) => panel.querySelector(`[data-bot="${name}"]`);
    status = part('status');
    stopButton = part('stop');
    buttons = [part('all'), part('hint')];
    part('day').value = seedDay() || MC.daily.key;
    part('all').addEventListener('click', () => run(inMultiplayer() ? playMatch : playAll));
    part('hint').addEventListener('click', () => run(hint));
    part('open').addEventListener('click', () => openDay(part('day').value));
    stopButton.addEventListener('click', () => { running = false; });
    // clicar no painel não pode tirar o cursor do campo de resposta
    panel.addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
    document.body.append(panel);
    const update = () => {
      panel.hidden = inMultiplayer() && !inRoom(); // menus do multijogador
      part('other').hidden = inMultiplayer(); // abrir outra data sairia da sala
      if (inRoom()) loadHistory(); // já na espera, pra estar pronto na primeira pergunta
    };
    update();
    setInterval(update, 300);
  }

  // Os dados chegam depois da página: espera a tela de começar, o cartão de "já jogou hoje" ou o menu.
  (async function start() {
    if ($('#caveBot')) return;
    const ready = () => visible('#start') || visible('#mMenu') || !!$('#dailyCard') || answering();
    for (let i = 0; i < 100 && !ready(); i++) await sleep(200);
    data = buildData();
    buildPanel();
    if (!ready()) say('Não achei o jogo: o site pode ter mudado.');
  })();
})();

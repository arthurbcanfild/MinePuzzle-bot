// Teste no site de verdade: joga o Cave Fundo de vários dias (mudando o relógio do navegador) e confere que cada
// resposta vale o que o bot previu. Precisa de internet e do Playwright, como o test/site.js.
// Uso: npm run test:site:cave [-- <dias> <arquivo.png>]
const path = require('node:path');
const { chromium } = require('playwright');

const URL_PT = 'https://minepuzzle.net/pt/cave-fundo/';
const DAYS = Number(process.argv[2] || 4);
const SHOT = process.argv[3];
const BOT = path.join(__dirname, '..', 'cave-fundo-bot.user.js');
const DAY = 86400000;

const click = (page, name) => page.click(`#caveBot [data-bot="${name}"]`);
const status = (page) => page.textContent('#caveBot [data-bot="status"]');
const idle = (page) => page.waitForFunction(() => document.querySelector('#caveBot [data-bot="stop"]').disabled, null, { timeout: 80000 });
const report = (ok, what) => { console.log(`${ok ? 'ok   ' : 'FALHA'} ${what}`); return ok; };

async function inject(page) {
  await page.addScriptTag({ path: BOT });
  await page.waitForSelector('#caveBot', { state: 'attached' });
  await page.evaluate(() => { const d = document.querySelector('#howto'); if (d && d.open) d.close(); });
}

// counts: contagem de respostas que o site devolveria. Nada do teste chega ao servidor do jogo: nem partida, nem
// resposta, nem sala. menu: true mostra o menu "Um jogador / Multijogador".
async function open(browser, date, { counts = { n: {}, c: {} }, menu = false, socket } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: 'block' });
  await context.route((u) => u.hostname !== 'minepuzzle.net' || u.pathname.startsWith('/api/'), (route) => {
    const { pathname, searchParams } = new URL(route.request().url());
    if (pathname === '/api/cava') return route.fulfill({ json: typeof counts === 'function' ? counts(searchParams.get('d')) : counts });
    if (pathname === '/api/multi/info' && menu) return route.fulfill({ json: { aberto: true, on: 0 } });
    return route.abort();
  });
  // sem servidor simulado, nenhuma conexão de sala sai daqui
  await context.routeWebSocket('**/api/multi/ws', socket || ((ws) => ws.close()));
  const page = await context.newPage();
  await page.clock.setFixedTime(date);
  // guarda a previsão do bot e o que o jogo deu em cada pergunta
  await page.addInitScript(() => {
    window.__log = [];
    addEventListener('DOMContentLoaded', () => {
      const reveal = document.querySelector('#reveal');
      new MutationObserver(() => {
        if (reveal.hidden) return;
        window.__log.push([document.querySelector('#caveBot [data-bot="status"]').textContent,
          document.querySelector('#rvName').textContent, document.querySelector('#rvPts').textContent]);
      }).observe(reveal, { attributes: true, attributeFilter: ['hidden'] });
    });
  });
  await page.goto(URL_PT);
  await inject(page);
  return { context, page };
}

async function finish(page) {
  await click(page, 'all');
  await idle(page);
  const log = await page.evaluate(() => window.__log);
  const right = log.filter(([said, name, pts]) => said === `${name} (+${pts.match(/\d+/)[0]})`).length;
  const queue = await page.evaluate(() => localStorage.getItem('cp.queue') || '');
  if (right !== log.length) console.log(log);
  return { ok: right === 7 && log.length === 7 && !queue.includes('"cava":{"d"'), right, end: await status(page) };
}

async function playDay(browser, n, opts, label = '') {
  const date = new Date(Date.now() + n * DAY);
  const { context, page } = await open(browser, date, opts);
  try {
    const r = await finish(page);
    return report(r.ok, `${date.toISOString().slice(0, 10)} ${label} ${r.right}/7 como previsto, respostas fora da contagem. ${r.end}`);
  } finally { await context.close(); }
}

// Dica, Parar, continuar e outra data pelo painel.
async function controls(browser) {
  const { context, page } = await open(browser, new Date());
  try {
    await click(page, 'hint');
    await idle(page);
    const ok = [report((await status(page)).startsWith('Clique em Começar'), 'Dica antes de começar explica o que fazer')];
    const day = await page.evaluate(() => window.MC.keyOfDay(window.MC.dayIndex() + 1));
    await page.fill('#caveBot [data-bot="day"]', day);
    await Promise.all([page.waitForEvent('load'), click(page, 'open')]);
    await inject(page);
    ok.push(report((await page.inputValue('#caveBot [data-bot="day"]')) === day && (await page.locator('#chalBanner').count()) === 1, 'Abrir carrega outra data'));
    await page.click('#bStart');
    await click(page, 'hint');
    await idle(page);
    ok.push(report(/^.+ \(\+\d+\) · .+ \(\+\d+\)/.test(await status(page)) && await page.isEnabled('#q'), `Dica mostra opções sem responder: ${await status(page)}`));
    await click(page, 'all');
    await page.waitForSelector('#reveal:not([hidden])');
    if (SHOT) await page.screenshot({ path: SHOT });
    await click(page, 'stop');
    await idle(page);
    await page.waitForTimeout(1500);
    ok.push(report((await status(page)) === 'Parado.' && await page.isVisible('#reveal'), 'Parar interrompe'));
    await click(page, 'all');
    await idle(page);
    const saved = await page.evaluate(() => localStorage.getItem('cp.daily.cava'));
    ok.push(report(/^Pronto: \d+ blocos!$/.test(await status(page)) && saved === null, 'Resolver continua, e outra data não muda o resultado de hoje'));
    return ok.every(Boolean);
  } finally { await context.close(); }
}

// Pede a dica em todas as perguntas do jogo: as sugestões têm que existir na busca, com nome de verdade.
async function everyQuestion(browser) {
  const { context, page } = await open(browser, new Date());
  try {
    await page.click('#bStart');
    const { total, bad } = await page.evaluate(async () => {
      const at = (name) => document.querySelector(`#caveBot [data-bot="${name}"]`);
      const text = document.querySelector('#qText');
      const names = new Set([...window.MC.items.map((i) => i.pt || i.en), ...Object.keys(window.MOBDLE).filter((id) => window.MC.mobs[id]).map((id) => window.MC.mobName(id)),
        ...window.CAVA_BIOMES.map((x) => x[3]), ...window.CAVA_ENCH.map((x) => x[3]), ...window.CAVA_EFFECTS.map((x) => x[3]), ...window.CAVA_YT.map((x) => x[1])]);
      const prompts = [...window.CAVA_PROMPTS, window.CAVA_YT_PROMPT];
      const wrong = [];
      for (const p of prompts) {
        text.textContent = p.t.pt;
        at('hint').click();
        while (!at('stop').disabled) await new Promise((r) => setTimeout(r, 5));
        const said = at('status').textContent;
        const options = said.split(' · ').map((s) => s.replace(/ \(\+\d+\)$/, ''));
        if (!options.every((o) => names.has(o))) wrong.push(`${p.id}: ${said}`);
      }
      return { total: prompts.length, bad: wrong };
    });
    return report(total > 100 && !bad.length, `Dica vale nas ${total} perguntas do jogo ${bad.join(' | ')}`);
  } finally { await context.close(); }
}

// Nos menus o painel some; em "Um jogador" ele aparece.
async function menu(browser) {
  const { context, page } = await open(browser, new Date(), { menu: true });
  try {
    await page.waitForSelector('#mMenu:not([hidden])');
    const hidden = !(await page.isVisible('#caveBot'));
    await page.click('#mMenu button.grande');
    await page.waitForSelector('#start:not([hidden])');
    await page.waitForSelector('#caveBot', { state: 'visible' });
    return report(hidden, 'Painel some no menu e aparece no "Um jogador"');
  } finally { await context.close(); }
}

// Uma rodada do multijogador contra um servidor de mentira (mensagens no formato do servidor real).
async function room(browser, { aberta, nick, plays }) {
  const answers = [];
  // três dias atrás todos os mobs que voam foram citados, menos o papagaio: é ele que tem que sair (pela fama não sairia).
  // Um dia mais velho diz o contrário e não pode valer.
  const flying = ['allay', 'bat', 'bee', 'blaze', 'ghast', 'phantom', 'vex', 'ender_dragon', 'wither'];
  const asked = [];
  const day = (n) => new Date(Date.now() - n * DAY).toISOString().slice(0, 10);
  const counts = (d) => {
    asked.push(d);
    if (d === day(3)) return { n: { m_voa: 450 }, c: { m_voa: Object.fromEntries(flying.map((id) => [id, 50])) } };
    if (d === day(9)) return { n: { m_voa: 900 }, c: { m_voa: { parrot: 900 } } };
    return { n: {}, c: {} };
  };
  const socket = (ws) => {
    const js = [{ id: 'eu', nick }, { id: 'outro', nick: 'Alex' }].map((j) => ({ ...j, visit: true, skin: null, slim: false, fundo: 0, ok: false, on: true, saiu: false, cargos: [] }));
    const state = (more) => ws.send(JSON.stringify({ t: 'sala', cod: 'ABCD', pub: false, aberta, modo: 'juntos', fase: 'espera', rodada: 0,
      total: 1, semente: 'x', sumida: false, eu: 'eu', tok: 'tok', dono: 'eu', pid: null, resta: null, dura: null, max: 8, js, minha: null, ...more }));
    ws.onMessage((raw) => {
      const m = JSON.parse(raw);
      if (m.t === 'entrar') state();
      if (m.t === 'comecar') state({ fase: 'pergunta', rodada: 1, pid: 'm_voa', resta: 15000, dura: 15000 });
      if (m.t === 'resp') {
        answers.push(m.id);
        state({ fase: 'fim', rodada: 1 });
        ws.send(JSON.stringify({ t: 'fim', sozinho: false, pids: ['m_voa'],
          rank: js.map((j, i) => ({ ...j, pos: i + 1, hist: [{ r: i ? null : m.id, v: !i, p: i ? 0 : 20 }] })) }));
      }
    });
  };
  const { context, page } = await open(browser, new Date(), { menu: true, socket, counts });
  try {
    await page.waitForSelector('#mMenu:not([hidden])');
    await page.locator('#mMenu button.grande').nth(1).click();
    await page.locator('#mEntra input').last().fill('ABCD');
    await page.click('#mEntra .linha button');
    await page.waitForSelector('#mSala:not([hidden])');
    await page.waitForSelector('#caveBot', { state: 'visible' });
    await click(page, 'all');
    await page.locator('#mSala button', { hasText: 'Começar partida' }).click();
    await page.waitForTimeout(plays ? 0 : 1500);
    if (plays) await idle(page);
    const end = await status(page);
    const ok = plays ? answers.join() === 'parrot' && new Set(asked).size === asked.length && end === 'Partida encerrada.' : answers.length === 0 && end.startsWith('Sala pública');
    return report(ok, `Sala ${aberta ? 'pública' : 'privada'} com nick ${nick}: ${end} ${answers.join()}`);
  } finally { await context.close(); }
}

(async () => {
  const browser = await chromium.launch();
  // contagem inventada, com gente suficiente pra "ninguém disse isso" valer 25
  const ids = ['m_hostil', 'm_voa', 'm_agua', 'e_lanca', 'f_agua', 'i_mar', 'i_pa', 'i_pedregulho', 'm_antigo', 'm_montar'];
  const crowd = { n: Object.fromEntries(ids.map((id) => [id, 500])), c: {} };
  const jobs = [controls(browser), menu(browser), everyQuestion(browser),
    room(browser, { aberta: false, nick: 'Steve', plays: true }),
    room(browser, { aberta: true, nick: 'Steve', plays: false }),
    room(browser, { aberta: true, nick: 'Steve_bot', plays: true }),
    playDay(browser, 0, { counts: crowd }, '(com contagem)')];
  for (let n = 1; n < DAYS; n++) jobs.push(playDay(browser, n));
  const results = await Promise.all(jobs);
  await browser.close();
  process.exitCode = results.every(Boolean) ? 0 : 1;
})();

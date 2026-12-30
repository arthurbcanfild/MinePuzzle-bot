// Teste no site de verdade: joga a colmeia de vários dias (mudando o relógio do navegador) e confere que o bot
// completa todas. Precisa de internet e do Playwright (npm i --no-save playwright && npx playwright install chromium).
// Uso: npm run test:site [-- <dias> <arquivo.png>]
const path = require('node:path');
const { chromium } = require('playwright');

const URL_PT = 'https://minepuzzle.net/pt/colmeia-de-crafting/';
const DAYS = Number(process.argv[2] || 8);
const SHOT = process.argv[3];
const BOT = path.join(__dirname, '..', 'colmeia-bot.user.js');

const click = (page, name) => page.click(`#colmeiaBot [data-bot="${name}"]`);
const status = (page) => page.textContent('#colmeiaBot [data-bot="status"]');
const idle = (page) => page.waitForFunction(() => document.querySelector('#colmeiaBot [data-bot="stop"]').disabled);

async function open(browser, date) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: 'block' });
  // o teste não pode contar como partida nas estatísticas do site nem carregar anúncios
  await context.route((u) => u.hostname !== 'minepuzzle.net' || u.pathname.startsWith('/api/'), (r) => r.abort());
  const page = await context.newPage();
  await page.clock.setFixedTime(date);
  await page.goto(URL_PT);
  await inject(page);
  return { context, page };
}

async function inject(page) {
  await page.addScriptTag({ path: BOT });
  await page.waitForSelector('#colmeiaBot');
  await page.evaluate(() => { const d = document.querySelector('#howto'); if (d.open) d.close(); });
}

async function playDay(browser, n) {
  const date = new Date(Date.now() + n * 86400000);
  const { context, page } = await open(browser, date);
  try {
    await page.selectOption('#colmeiaBot select', 'Turbo');
    await click(page, 'all');
    await idle(page);
    const count = (await page.textContent('#count')).trim();
    const [found, total] = count.match(/\d+/g).map(Number);
    const ok = total >= 8 && found === total && (await status(page)) === 'Colmeia completa!';
    console.log(`${ok ? 'ok   ' : 'FALHA'} ${date.toISOString().slice(0, 10)}  ${count}  ${await status(page)}`);
    return ok;
  } finally { await context.close(); }
}

// Completa a de hoje e, pelo campo de data, abre e completa a de ontem e a de amanhã, sem mexer no resultado de hoje.
async function playOtherDates(browser) {
  const now = new Date();
  const { context, page } = await open(browser, now);
  const hive = (p) => p.$$eval('#hive .hex', (all) => all.map((e) => e.dataset.id).join());
  const solveNow = async () => {
    await page.selectOption('#colmeiaBot select', 'Turbo');
    await click(page, 'all');
    await idle(page);
    return (await status(page)) === 'Colmeia completa!';
  };
  const saved = () => page.evaluate(() => localStorage.getItem('cp.daily.colmeia'));
  try {
    let ok = await solveNow();
    await page.waitForSelector('#dailyCard');
    const before = await saved();
    for (const n of [-1, 1]) {
      const date = new Date(now.getTime() + n * 86400000);
      const other = await open(browser, date);
      const expected = await hive(other.page);
      const day = await other.page.evaluate(() => window.MC.dayKey());
      await other.context.close();
      await page.fill('#colmeiaBot [data-bot="day"]', day);
      await Promise.all([page.waitForEvent('load'), click(page, 'open')]);
      await inject(page);
      const same = (await hive(page)) === expected && (await page.inputValue('#colmeiaBot [data-bot="day"]')) === day;
      const done = await solveNow();
      const good = same && done && (await saved()) === before;
      console.log(`${good ? 'ok   ' : 'FALHA'} abrir ${day} pelo painel`);
      ok = ok && good;
    }
    await page.fill('#colmeiaBot [data-bot="day"]', await page.evaluate(() => window.MC.dayKey()));
    await Promise.all([page.waitForEvent('load'), click(page, 'open')]);
    await inject(page);
    const back = (await page.locator('#dailyCard').count()) === 1 && (await saved()) === before;
    console.log(`${back ? 'ok   ' : 'FALHA'} voltar para hoje mostra o resultado salvo`);
    return ok && back;
  } finally { await context.close(); }
}

async function playControls(browser) {
  const { context, page } = await open(browser, new Date());
  const found = () => page.locator('#found .fi').count();
  const check = (ok, what) => { console.log(`${ok ? 'ok   ' : 'FALHA'} ${what}`); return ok; };
  try {
    await click(page, 'hint');
    await idle(page);
    const hinted = await page.locator('#out img').count();
    const results = [check(hinted === 1 && (await found()) === 0, 'Dica monta a receita sem confirmar')];
    await click(page, 'all');
    await page.waitForFunction(() => document.querySelectorAll('#found .fi').length >= 2);
    if (SHOT) await page.screenshot({ path: SHOT });
    await click(page, 'stop');
    await idle(page);
    const n = await found();
    await page.waitForTimeout(800);
    results.push(check((await status(page)) === 'Parado.' && (await found()) === n, 'Parar interrompe'));
    await page.selectOption('#colmeiaBot select', 'Turbo');
    await click(page, 'all');
    await idle(page);
    results.push(check((await status(page)) === 'Colmeia completa!', 'Resolver continua de onde parou'));
    return results.every(Boolean);
  } finally { await context.close(); }
}

(async () => {
  const browser = await chromium.launch();
  const results = await Promise.all([playControls(browser), playOtherDates(browser)]);
  for (let n = 0; n < DAYS; n += 4) {
    const batch = Array.from({ length: Math.min(4, DAYS - n) }, (_, i) => playDay(browser, n + i));
    results.push(...await Promise.all(batch));
  }
  await browser.close();
  process.exitCode = results.every(Boolean) ? 0 : 1;
})();

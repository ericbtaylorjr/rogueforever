// Opens exported links on the local dev site, simulates, and prints the site's DPS next to the run's.
// Usage: PW_DIR=<folder with node_modules/playwright> node verify-link.cjs <group>.json...
// Setup once: mkdir -p /tmp/pw && cd /tmp/pw && npm i playwright && npx playwright install chromium
// (if chromium fails on a missing libasound, extract libasound2t64 with `apt-get download` and set LD_LIBRARY_PATH.)
// The dev site must answer on 127.0.0.1:8081. Only the first form's link of a multi-form boss is opened.
const { chromium } = require(`${process.env.PW_DIR || '/tmp/pw'}/node_modules/playwright`);
const fs = require('fs');
(async () => {
  const b = await chromium.launch();
  for (const file of process.argv.slice(2)) {
    const r = JSON.parse(fs.readFileSync(file));
    const p = await (await b.newContext({ viewport: { width: 1600, height: 1400 } })).newPage();
    await p.goto(Object.values(r.links)[0], { waitUntil: 'networkidle', timeout: 120000 });
    await p.getByRole('button', { name: 'Import', exact: true }).last().click({ timeout: 20000 });
    await p.waitForTimeout(3000);
    await p.keyboard.press('Escape'); // the welcome tour
    await p.waitForTimeout(1500);
    await p.getByRole('button', { name: /^Simulate/ }).first().click({ timeout: 20000 });
    await p.waitForTimeout(100000);
    const t = (await p.locator('body').innerText()).replace(/\n/g, ' ');
    const m = t.match(/(\d+(?:\.\d+)?) DPS/);
    console.log(file.split('/').pop(), 'run', r.dps.toFixed(1), 'site', m ? m[1] : 'not found', '(first form only for multi-form bosses)');
  }
  await b.close();
})();

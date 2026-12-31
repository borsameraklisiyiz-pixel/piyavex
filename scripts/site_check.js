/* Günlük site denetimi: canlı sitede sol menüdeki her bölümü telefon görünümünde açar,
   JavaScript hatası ya da açılmayan bölüm varsa listeler. Sorun varsa çıkış kodu 1 olur. */
const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ ...devices['iPhone 13'] });
  const errs = new Map(); let cur = 'açılış';
  p.on('pageerror', e => { const k = e.message.slice(0, 140); if (!errs.has(k)) errs.set(k, cur); });
  await p.goto('https://sinanlafinans.web.app/?chk=' + Date.now(), { timeout: 60000 });
  await p.waitForTimeout(8000);
  const ids = await p.evaluate(() => [...document.querySelectorAll('#nav a[href^="#"]')].map(a => a.getAttribute('href')).filter((v, i, s) => v.length > 1 && s.indexOf(v) === i));
  const bad = [];
  for (const h of ids) {
    cur = h;
    const r = await p.evaluate(async h => {
      const a = document.querySelector(`#nav a[href="${h}"]`);
      if (!a || getComputedStyle(a).display === 'none') return 'ok';
      a.click(); await new Promise(r => setTimeout(r, 3000));
      const s = document.querySelector(h);
      if (!s) return 'ok';
      return s.offsetParent === null && !document.querySelector(h.replace('#', '#bist-')) && !document.querySelector(h.replace('#', '#fon-')) ? 'açılmadı' : 'ok';
    }, h).catch(e => 'hata ' + e.message.slice(0, 60));
    if (r !== 'ok') bad.push(`${h}: ${r}`);
  }
  await b.close();
  const out = [...bad, ...[...errs].map(([m, w]) => `JS (${w}): ${m}`)];
  console.log(`${ids.length} bölüm denendi, ${out.length} sorun`);
  out.forEach(x => console.log('- ' + x));
  require('fs').writeFileSync('site_check.txt', out.join('\n'));
  process.exit(out.length ? 1 : 0);
})().catch(e => { console.log('denetim çalışmadı:', e.message); process.exit(2); });

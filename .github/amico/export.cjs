// Run from the portal root with Node and playwright-core. No emulator code here.
const {chromium} = require('playwright-core');
const fs = require('node:fs/promises');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {pathToFileURL} = require('node:url');

async function exportCovers() {
  const output = path.resolve(process.argv[2]);
  const root = pathToFileURL(path.resolve('.') + path.sep).href;
  const browser = await chromium.launch({executablePath: process.env.AMICO_CHROME || undefined});
  try {
    const page = await browser.newPage({viewport:{width:1250,height:800},deviceScaleFactor:4,
      bypassCSP:true, reducedMotion:'reduce', serviceWorkers:'block'});
    const failures = [];
    await page.route('**/*', route => {
      const url = route.request().url();
      if (url.startsWith(root)) return route.continue();
      return route.abort();
    });
    page.on('pageerror', e => failures.push(e.message));
    page.on('requestfailed', req => {
      if (['image','stylesheet','script'].includes(req.resourceType()) && req.failure()?.errorText!=='net::ERR_ABORTED')
        failures.push(req.url());
    });
    await page.goto(root+'index.html');
    await page.locator('.tile .view').first().waitFor();
    const records = await page.evaluate(() => games.map(g => {
      if (!document.getElementById(g.id)) throw new Error('Missing record '+g.id);
      return {id:g.id,title:bname(g),platform:g.short,version:g.ver};
    }));
    if (!records.length || records.length>64 || new Set(records.map(g=>g.id)).size!==records.length)
      throw new Error('Invalid game list');
    await fs.mkdir(output,{recursive:true});
    for (const card of records) {
      if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(card.id) || !/^[A-Z0-9]{2,12}$/.test(card.platform)
        || ![card.title,card.version].every(x=>typeof x==='string' && x.length && x.length<=100 && !/[\u0000-\u001f]/.test(x)))
        throw new Error('Invalid card '+card.id);
      // Use the tile's original composition and optical centering. Only WPF rounds the corners.
      await page.evaluate(async id => {
        document.querySelector('#amico-export')?.remove();
        const original = document.querySelector('.tile .view.'+CSS.escape(id));
        if (!original || !original.querySelector('.logo')) throw new Error('Missing artwork '+id);
        const tile = original.cloneNode(true);
        tile.id = 'amico-export';
        tile.style.cssText = 'position:fixed;inset:0 auto auto 0;width:280px;height:160px;border-radius:0;z-index:2147483647;transform:none;animation:none;transition:none';
        document.body.appendChild(tile);
        const images = new Set();
        for (const el of [tile,...tile.querySelectorAll('*')]) {
          for (const pseudo of [null,'::before','::after']) {
            const css = getComputedStyle(el,pseudo).backgroundImage;
            for (const match of css.matchAll(/url\("([^"]+)"\)/g)) images.add(match[1]);
          }
        }
        if (!images.size) throw new Error('No image in '+id);
        await Promise.all([...images].map(src => {const image = new Image(); image.src=src; return image.decode();}));
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      }, card.id);
      const data = await page.screenshot({type:'png',clip:{x:0,y:0,width:280,height:160},animations:'disabled'});
      if (data.length<1024 || data.length>2097152 || data.readUInt32BE(16)!==1120 || data.readUInt32BE(20)!==640)
        throw new Error('Bad output '+card.id);
      card.sha256 = createHash('sha256').update(data).digest('hex');
      card.bytes = data.length;
      await fs.writeFile(path.join(output,card.sha256+'.png'),data);
      console.log(card.id,card.bytes);
    }
    if (failures.length) throw new Error(failures.join('\n'));
    await fs.writeFile(path.join(output,'index.json'),JSON.stringify({schema:1,games:records},null,2)+'\n');
  } finally { await browser.close(); }
}
exportCovers().catch(e=>{console.error(e);process.exitCode=1;});

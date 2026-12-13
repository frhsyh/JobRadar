/**
 * ============================================================
 * Selector Inspector — a debugging aid for the scrapers
 * ============================================================
 * Job sites change their HTML often, which breaks selectors.
 * This tool loads any page in a real browser, saves what it
 * ACTUALLY rendered, and prints candidate selectors so you can
 * update SITE_PROFILES in jobScraper.js quickly.
 *
 * Usage:
 *   node src/scrapers/inspect.js "<url>"
 *   node src/scrapers/inspect.js "<url>" --show   (open a visible browser)
 *
 * Example:
 *   node src/scrapers/inspect.js "https://my.jora.com/j?q=developer&l=Malaysia"
 *
 * Outputs (in src/scrapers/debug/):
 *   - page.html        the fully rendered HTML (open it and search for a job title)
 *   - page.png         full-page screenshot
 * ============================================================
 */
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
puppeteer.use(StealthPlugin());

async function main() {
  const url = process.argv[2];
  const show = process.argv.includes('--show');
  if (!url) {
    console.error('Usage: node src/scrapers/inspect.js "<url>" [--show]');
    process.exit(1);
  }

  const outDir = path.join(__dirname, 'debug');
  fs.mkdirSync(outDir, { recursive: true });

  const browser = await puppeteer.launch({
    headless: show ? false : 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900 });
    await page.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
    );

    console.log(`Loading ${url} ...`);
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });
    await new Promise((r) => setTimeout(r, 5000)); // let JS-rendered content settle

    // Save what actually rendered
    const html = await page.content();
    fs.writeFileSync(path.join(outDir, 'page.html'), html);
    await page.screenshot({ path: path.join(outDir, 'page.png'), fullPage: true });

    const report = await page.evaluate(() => {
      // Most common class names -> likely the repeating job-card container
      const classCount = {};
      document.querySelectorAll('[class]').forEach((el) => {
        el.classList.forEach((c) => { classCount[c] = (classCount[c] || 0) + 1; });
      });
      const topClasses = Object.entries(classCount)
        .filter(([, n]) => n >= 3 && n <= 60)   // repeats like a list, not layout wrappers
        .sort((a, b) => b[1] - a[1])
        .slice(0, 20);

      // Anchors that look like job-detail links
      const jobLinks = [];
      const seen = new Set();
      document.querySelectorAll('a[href]').forEach((a) => {
        const href = a.getAttribute('href') || '';
        if (/\/job/i.test(href) && !seen.has(href)) {
          seen.add(href);
          const text = (a.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 70);
          if (text) jobLinks.push({ href: href.slice(0, 80), text });
        }
      });

      return { title: document.title, topClasses, jobLinks: jobLinks.slice(0, 10) };
    });

    console.log('\n=== PAGE ===');
    console.log('Title:', report.title);

    console.log('\n=== Most-repeated class names (candidate job-card containers) ===');
    if (report.topClasses.length === 0) console.log('  (none — the site may render cards without stable classes)');
    report.topClasses.forEach(([cls, n]) => console.log(`  .${cls}  ×${n}`));

    console.log('\n=== Sample job-detail links (href pattern to target) ===');
    if (report.jobLinks.length === 0) console.log('  (none found — inspect debug/page.html manually)');
    report.jobLinks.forEach((j) => console.log(`  ${j.href}\n     "${j.text}"`));

    console.log(`\nSaved rendered HTML -> ${path.join(outDir, 'page.html')}`);
    console.log(`Saved screenshot   -> ${path.join(outDir, 'page.png')}`);
    console.log('\nTip: open page.html, Ctrl+F a job title you can see on screen, and note the');
    console.log('     surrounding element/class — that is your card selector for jobScraper.js.');
  } catch (err) {
    console.error('Inspection failed:', err.message);
  } finally {
    await browser.close();
  }
}

main();
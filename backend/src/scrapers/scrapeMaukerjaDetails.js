/**
 * ============================================================
 * MauKerja Detail Scraper — real salary & location (2nd pass)
 * ============================================================
 * The initial listing scrape (runScraper.js) reads salary/location by
 * walking up a few parent elements from the job link on the SEARCH
 * RESULTS page and text-matching "MYR..." / a state name nearby. That
 * walk is unreliable — depending on a card's DOM depth it can stop
 * before reaching the salary or location text, leaving both null even
 * though the job's own detail page clearly shows them.
 *
 * This visits each job's DETAIL page instead and reads the same
 * "MYR..." / state-name patterns from the full page text, which is far
 * more reliable than the shallow listing-card walk.
 *
 * Run AFTER scraping:
 *   node src/scrapers/scrapeMaukerjaDetails.js          (only jobs missing salary or location)
 *   node src/scrapers/scrapeMaukerjaDetails.js --all    (re-check every job)
 *   node src/scrapers/scrapeMaukerjaDetails.js --limit=10
 *   node src/scrapers/scrapeMaukerjaDetails.js --url="<detail url>"   (dry run, prints only)
 * ============================================================
 */
require('dotenv').config();
const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
puppeteer.use(StealthPlugin());
const pool = require('../config/db');

const STATES = [
  'WP Kuala Lumpur', 'Kuala Lumpur', 'Selangor', 'Penang', 'Pulau Pinang',
  'Johor', 'Perak', 'Sabah', 'Sarawak', 'Melaka', 'Negeri Sembilan',
  'Pahang', 'Kedah', 'Kelantan', 'Terengganu', 'Perlis', 'Putrajaya', 'Labuan',
];

function parseSalaryAndLocation(text) {
  const salaryMatch = text.match(/MYR\s?([\d,]+)(?:\s*-\s*MYR\s?([\d,]+))?/i);
  let salary_min = null, salary_max = null;
  if (salaryMatch) {
    salary_min = parseInt(salaryMatch[1].replace(/,/g, ''), 10);
    salary_max = salaryMatch[2] ? parseInt(salaryMatch[2].replace(/,/g, ''), 10) : salary_min;
  }

  let location = null;
  for (const state of STATES) {
    if (text.includes(state)) { location = state; break; }
  }

  return { salary_min, salary_max, location };
}

async function launchBrowser() {
  return puppeteer.launch({
    headless: process.env.SCRAPER_HEADFUL === 'true' ? false : 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
}

async function newPage(browser) {
  const page = await browser.newPage();
  await page.setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36');
  await page.setExtraHTTPHeaders({ 'Accept-Language': 'ms-MY,ms;q=0.9,en;q=0.8' });
  return page;
}

async function extractPageText(browser, url) {
  const page = await newPage(browser);
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 40000 });
    await page.waitForFunction(() => /MYR/i.test(document.body.innerText), { timeout: 9000 }).catch(() => {});
    await new Promise((r) => setTimeout(r, 400));
    return await page.evaluate(() => document.body.innerText || '');
  } finally {
    await page.close().catch(() => {});
  }
}

async function run() {
  // ---- DRY RUN: inspect one page, print only ----
  const urlArg = process.argv.find((a) => a.startsWith('--url='));
  if (urlArg) {
    const url = urlArg.split('=').slice(1).join('=');
    const browser = await launchBrowser();
    console.log(`\nInspecting: ${url}\n`);
    const text = await extractPageText(browser, url);
    const parsed = parseSalaryAndLocation(text);
    console.log('Parsed:', parsed);
    await browser.close();
    await pool.end();
    process.exit(0);
  }

  const limitArg = process.argv.find((a) => a.startsWith('--limit='));
  const limit = limitArg ? parseInt(limitArg.split('=')[1], 10) : null;
  const scanAll = process.argv.includes('--all');

  const sql = scanAll
    ? "SELECT job_id, source_url FROM job_listings WHERE source_name = 'MauKerja' AND source_url IS NOT NULL ORDER BY job_id DESC"
    : `SELECT job_id, source_url FROM job_listings
       WHERE source_name = 'MauKerja' AND source_url IS NOT NULL
         AND (salary_min IS NULL OR location IS NULL)
       ORDER BY job_id DESC`;
  let jobs = (await pool.query(sql))[0];
  if (limit) jobs = jobs.slice(0, limit);

  console.log(`Checking salary/location for ${jobs.length} MauKerja job(s)${scanAll ? ' (all)' : ' (missing only)'}...\n`);

  let browser = await launchBrowser();
  const RESTART_EVERY = 25;

  const conn = await pool.getConnection();
  let processed = 0, updated = 0, stillMissing = 0;

  try {
    for (const job of jobs) {
      processed++;
      if (processed % RESTART_EVERY === 0) {
        await browser.close().catch(() => {});
        await new Promise((r) => setTimeout(r, 800));
        browser = await launchBrowser();
      }

      let text = '';
      try { text = await extractPageText(browser, job.source_url); }
      catch (err) {
        console.log(`\n  ! job ${job.job_id}: ${err.message} — restarting browser`);
        await browser.close().catch(() => {});
        await new Promise((r) => setTimeout(r, 800));
        browser = await launchBrowser();
        try { text = await extractPageText(browser, job.source_url); }
        catch (_) { /* skip, browser is fresh for the next job */ }
      }

      const { salary_min, salary_max, location } = parseSalaryAndLocation(text);
      if (salary_min === null && location === null) {
        stillMissing++;
        process.stdout.write('.');
        continue;
      }

      // Only overwrite fields we actually found — never null out existing data.
      await conn.query(
        `UPDATE job_listings SET
           salary_min = COALESCE(?, salary_min),
           salary_max = COALESCE(?, salary_max),
           location = COALESCE(?, location)
         WHERE job_id = ?`,
        [salary_min, salary_max, location, job.job_id]
      );
      updated++;
      process.stdout.write('U');
      await new Promise((r) => setTimeout(r, 500));
    }

    console.log('\n\n==================== RESULT ====================');
    console.log(`Detail pages visited: ${processed}`);
    console.log(`Jobs updated:         ${updated}`);
    console.log(`Still missing both:   ${stillMissing}  (not shown on the detail page either)`);
    console.log('===============================================');
    console.log('Legend:  U = updated   . = neither salary nor location found');
  } finally {
    conn.release();
    await browser.close();
    await pool.end();
    process.exit(0);
  }
}

run();

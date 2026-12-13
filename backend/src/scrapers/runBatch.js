/**
 * ============================================================
 * Batch Scraper — scrape all industries across all sites
 * ============================================================
 * Runs every keyword below against every site, inserts only NEW
 * jobs (de-duplicated by source_url), and prints a summary table
 * of how many jobs each industry pulled from each site.
 *
 * Usage:
 *   node src/scrapers/runBatch.js
 *   node src/scrapers/runBatch.js --site=jobstreet        (one site only)
 *   node src/scrapers/runBatch.js --max=25 --delay=6000   (tune volume/politeness)
 *
 * Note: each scrape launches its own browser, so a full run takes
 * a few minutes. That's normal — watch the per-step log.
 * ============================================================
 */
require('dotenv').config();
const pool = require('../config/db');
const { scrapeSite, SITE_PROFILES } = require('./jobScraper');
const { canonicalizeSourceUrl } = require('./jobIdentity');

// ---- The 5 industries and the search keywords that populate them ----
const INDUSTRIES = {
  'IT & Technology':            ['developer', 'data analyst'],
  'Sales & Marketing':          ['digital marketing', 'sales executive'],
  'Administration & Clerical':  ['admin assistant', 'data entry'],
  'Customer Service':           ['customer service', 'call center'],
  'Finance & Accounting':       ['accountant', 'finance executive'],
};

const ALL_SITES = ['jobstreet', 'maukerja', 'hiredly', 'myfuturejobs'];

// ---- CLI flags ----
const args = process.argv.slice(2);
const getFlag = (name, def) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split('=')[1] : def;
};
const onlySite = getFlag('site', null);
const MAX_PER_QUERY = parseInt(getFlag('max', '20'), 10);
const DELAY_MS = parseInt(getFlag('delay', '4000'), 10);
const SITES = onlySite ? [onlySite] : ALL_SITES;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function insertJobs(conn, jobs) {
  let inserted = 0;
  let updated = 0;
  const seen = new Set();
  for (const job of jobs) {
    const canonicalUrl = canonicalizeSourceUrl(job.source_url);
    const identity = `${job.source_name}\n${canonicalUrl}`;
    if (!canonicalUrl || seen.has(identity)) continue;
    seen.add(identity);
    try {
      const [result] = await conn.query(
        `INSERT INTO job_listings
          (source, source_name, source_url, canonical_source_url, title, company_name, description,
           work_type, employment_type, location, salary_min, salary_max,
           scraped_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           source_url = VALUES(source_url),
           title = VALUES(title),
           company_name = VALUES(company_name),
           description = VALUES(description),
           work_type = VALUES(work_type),
           employment_type = VALUES(employment_type),
           location = VALUES(location),
           salary_min = VALUES(salary_min),
           salary_max = VALUES(salary_max),
           scraped_at = VALUES(scraped_at)`,
        [
          job.source, job.source_name, job.source_url, canonicalUrl, job.title,
          job.company_name, job.description, job.work_type,
          job.employment_type, job.location, job.salary_min,
          job.salary_max, job.scraped_at,
        ]
      );
      if (result.affectedRows === 1) inserted++;
      else updated++;
    } catch (err) {
      console.error(`   ! insert failed for "${job.title}": ${err.message}`);
    }
  }
  return { inserted, updated };
}

function printReport(report, industries, sites) {
  const siteName = (s) => SITE_PROFILES[s].name;
  const col = 14;
  const pad = (t) => String(t).padEnd(col).slice(0, col);
  const padL = (t) => String(t).padStart(col).slice(0, col);

  console.log('\n========================= SUMMARY (new jobs inserted) =========================');
  console.log(pad('Industry') + sites.map((s) => padL(siteName(s))).join('') + padL('TOTAL'));
  console.log('-'.repeat(col * (sites.length + 2)));

  const siteTotals = Object.fromEntries(sites.map((s) => [s, 0]));
  let grand = 0;
  for (const ind of industries) {
    let rowTotal = 0;
    const cells = sites.map((s) => {
      const n = report[ind]?.[s] ?? 0;
      rowTotal += n; siteTotals[s] += n;
      return padL(n);
    });
    grand += rowTotal;
    console.log(pad(ind) + cells.join('') + padL(rowTotal));
  }
  console.log('-'.repeat(col * (sites.length + 2)));
  console.log(pad('TOTAL') + sites.map((s) => padL(siteTotals[s])).join('') + padL(grand));
  console.log('==============================================================================');
  console.log('\nUse this to spot thin industries/sites. A column of mostly 0s = that site');
  console.log('blocked you or its selectors drifted (check with inspect.js).');
}

async function run() {
  console.log(`Batch scrape starting — sites: ${SITES.join(', ')} | ${MAX_PER_QUERY}/query | ${DELAY_MS}ms delay\n`);

  const [[{ count: existingCount }]] = await pool.query('SELECT COUNT(*) AS count FROM job_listings');
  console.log(`(${existingCount} jobs already in DB — matching jobs will be updated)\n`);

  const report = {};
  const conn = await pool.getConnection();

  try {
    for (const [industry, keywords] of Object.entries(INDUSTRIES)) {
      report[industry] = {};
      for (const site of SITES) {
        let siteTotal = 0;
        for (const kw of keywords) {
          process.stdout.write(`[${industry}] ${SITE_PROFILES[site].name} <- "${kw}" ... `);
          try {
            const jobs = await scrapeSite(site, kw, MAX_PER_QUERY);
            const { inserted, updated } = await insertJobs(conn, jobs);
            console.log(`found ${jobs.length}, +${inserted} new, ${updated} updated`);
            siteTotal += inserted;
          } catch (err) {
            console.log(`FAILED (${err.message})`);
          }
          await sleep(DELAY_MS);
        }
        report[industry][site] = siteTotal;
      }
    }
    printReport(report, Object.keys(INDUSTRIES), SITES);
  } finally {
    conn.release();
    await pool.end();
    process.exit(0);
  }
}

run();

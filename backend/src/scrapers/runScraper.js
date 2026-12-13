/**
 * Scrape job listings using Puppeteer and save to job_listings.
 *
 * Usage:
 *   node src/scrapers/runScraper.js <site> "<keyword>"
 *
 * <site> options: maukerja | hiredly | myfuturejobs | jobstreet
 *
 * Examples:
 *   node src/scrapers/runScraper.js maukerja "customer service"
 *   node src/scrapers/runScraper.js hiredly
 */
require('dotenv').config();
const pool = require('../config/db');
const { scrapeSite, SITE_PROFILES } = require('./jobScraper');
const { canonicalizeSourceUrl } = require('./jobIdentity');

async function run() {
  const site = process.argv[2];
  const keyword = process.argv[3] || '';

  if (!site || !SITE_PROFILES[site]) {
    console.error('Please provide a valid site name.');
    console.error(`Options: ${Object.keys(SITE_PROFILES).join(', ')}`);
    console.error('Example: node src/scrapers/runScraper.js maukerja "customer service"');
    process.exit(1);
  }

  console.log(`Scraping ${SITE_PROFILES[site].name} for: "${keyword || '(all jobs)'}"...`);

  let jobs = [];
  try {
    jobs = await scrapeSite(site, keyword, 20);
  } catch (err) {
    console.error('Scraping failed:', err.message);
    process.exit(1);
  }

  console.log(`Found ${jobs.length} jobs.`);
  if (jobs.length === 0) {
    console.log('Nothing to insert. The selectors in jobScraper.js may need updating');
    console.log('to match the current page structure (inspect the site in Chrome).');
    process.exit(0);
  }

const conn = await pool.getConnection();
  try {
    for (const job of jobs) {
      try {
        if (!job.source_url) {
          console.warn(`Skipping job without a source URL: "${job.title}"`);
          continue;
        }
        await conn.query(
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
            job.source, job.source_name, job.source_url,
            canonicalizeSourceUrl(job.source_url), job.title,
            job.company_name, job.description, job.work_type,
            job.employment_type, job.location, job.salary_min,
            job.salary_max, job.scraped_at,
          ]
        );
      } catch (err) {
        console.error(`Failed to insert job "${job.title}":`, err.message);
      }
    }
    console.log(`Done inserting jobs into job_listings.`);
  } finally {
    conn.release();
    process.exit(0);
  }
}

run();

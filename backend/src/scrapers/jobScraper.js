const puppeteer = require('puppeteer-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
puppeteer.use(StealthPlugin());

/**
 * ============================================================
 * Puppeteer Job Scraper
 * ============================================================
 * Single Puppeteer-based scraper used for all sources
 * (MYFutureJobs, MauKerja, Hiredly). Puppeteer is used for
 * every site - even simpler/static ones - to keep the
 * codebase consistent (one tool, one approach).
 *
 * HOW TO ADD/ADJUST A SITE PROFILE:
 * 1. Open the target site's job search page in Chrome
 * 2. Right-click a job card -> "Inspect"
 * 3. Find the repeating container element for each job card
 *    and note its CSS selector/class
 * 4. Do the same for title, company, location, salary, link
 *    inside that card
 * 5. Add/update the profile in SITE_PROFILES below
 * ============================================================
 */

const SITE_PROFILES = {
  maukerja: {
    name: 'MauKerja',
    searchUrl: (keyword) =>
      `https://www.maukerja.my/jobsearch/${encodeURIComponent((keyword || 'jobs').replace(/\s+/g, '-'))}-jobs?sortBy=relevance`,
    useCustomExtractor: 'maukerja',
  },

 hiredly: {
    name: 'Hiredly',
    searchUrl: (keyword) =>
      `https://my.hiredly.com/jobs${keyword ? `?keyword=${encodeURIComponent(keyword)}` : ''}`,
    useCustomExtractor: 'hiredly',
  },


 myfuturejobs: {
    name: 'MYFutureJobs',
    searchUrl: (keyword) =>
      `https://candidates.myfuturejobs.gov.my/search-jobs/description?what=${encodeURIComponent(keyword || 'jobs')}`,
    selectors: {
      card: '.vacancy-summary-02',
      title: '.vacancy-summary-02__position-title',
      company: '.vacancy-summary-02__company-name',
      location: '.vacancy-summary-02__company-location',
      salary: '.vacancy-summary-02__company-details',
      link: 'a',
    },
  },

  jobstreet: {
    name: 'JobStreet',
    // JobStreet (SEEK) is a React app WITH bot detection. The stealth plugin
    // above helps; if it still blocks, set SCRAPER_HEADFUL=true in .env to run
    // a visible browser (much harder for them to detect).
    // It targets SEEK's stable data-automation attributes.
    searchUrl: (keyword) =>
      `https://my.jobstreet.com/jobs?keywords=${encodeURIComponent(keyword || 'jobs')}`,
    useCustomExtractor: 'jobstreet',
  },
};

/**
 * Scrape job listings from a given site profile.
 * @param {'maukerja'|'hiredly'|'myfuturejobs'|'jobstreet'} siteKey
 * @param {string} keyword - search keyword (optional)
 * @param {number} maxResults
 * @returns {Promise<Array>}
 */
async function scrapeSite(siteKey, keyword = '', maxResults = 20) {
  const profile = SITE_PROFILES[siteKey];
  if (!profile) {
    throw new Error(`Unknown site profile: "${siteKey}". Valid options: ${Object.keys(SITE_PROFILES).join(', ')}`);
  }

  const url = profile.searchUrl(keyword);
  const browser = await puppeteer.launch({
    headless: process.env.SCRAPER_HEADFUL === 'true' ? false : 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900 });
    await page.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
    );

    await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });
    await new Promise((r) => setTimeout(r, 5000)); // extra wait for Angular to render
    let rawJobs;


    if (profile.useCustomExtractor === 'maukerja') {
      // Wait for at least one job link to appear
      await page.waitForSelector('a[href^="/job/"]', { timeout: 15000 }).catch(() => {
        console.warn(`[${profile.name}] No job links found - page structure may have changed.`);
      });

      rawJobs = await page.evaluate((max) => {
        const results = [];
        const seen = new Set();
        const links = document.querySelectorAll('a[href^="/job/"]');

        for (const link of links) {
          if (results.length >= max) break;

          const href = link.getAttribute('href');
          if (seen.has(href)) continue; // each job often has 2 duplicate links (mobile/tablet)
          seen.add(href);

          const title = link.textContent.trim();
          if (!title) continue;

          // Walk up to a parent container and read its text to find
          // salary (MYR...) and location info near this job link
          let container = link;
          let containerText = '';
          for (let i = 0; i < 6; i++) {
            container = container.parentElement;
            if (!container) break;
            containerText = container.textContent || '';
            // Stop once we have a reasonably sized container with salary info
            if (containerText.includes('MYR') || containerText.length > 200) break;
          }

          // Try to find company name within this container:
          // - a link to /companies/... or /company/...
          // - or an image's alt text (often the company logo)
          let company = '';
          if (container) {
            const companyLink = container.querySelector('a[href*="/companies/"], a[href*="/company/"]');
            if (companyLink) {
              company = companyLink.textContent.trim();
            }
            if (!company) {
              const logo = container.querySelector('img[alt]');
              if (logo && logo.alt && !/logo|icon/i.test(logo.alt)) {
                company = logo.alt.trim();
              }
            }
          }

          results.push({ title, containerText, company, link: href });
        }
        return results;
      }, maxResults);

      return rawJobs.map((job) => normalizeMauKerjaJob(job, url, profile.name));
    }


    if (profile.useCustomExtractor === 'hiredly') {
      await page.waitForSelector('a[href^="/jobs/"]', { timeout: 15000 }).catch(() => {
        console.warn(`[${profile.name}] No job links found - page structure may have changed.`);
      });

      rawJobs = await page.evaluate((max) => {
        const results = [];
        const seen = new Set();
        const links = document.querySelectorAll('a[href^="/jobs/"]');

        for (const link of links) {
          if (results.length >= max) break;

          const href = link.getAttribute('href');
          if (seen.has(href)) continue;
          seen.add(href);

          const titleEl = link.querySelector('h2');
          const title = titleEl?.textContent?.trim() || '';
          if (!title) continue;

          const containerText = link.textContent || '';

          const leafTexts = [];
          const allEls = link.querySelectorAll('*');
          for (const el of allEls) {
            if (el.children.length === 0) {
              const t = el.textContent?.trim();
              if (t) leafTexts.push(t);
            }
          }

          const tagWords = /^(internship|full.?time|part.?time|contract|remote|hybrid|on.?site|apply|apply now|be an early applicant)$/i;
          let company = '';
          for (const t of leafTexts) {
            if (t === title) continue;
            if (tagWords.test(t)) continue;
            if (/^RM\s?[\d,]/i.test(t)) continue;
            company = t;
            break;
          }

          results.push({ title, containerText, company, link: href });
        }
        return results;
      }, maxResults);

      return rawJobs.map((job) => normalizeHiredlyJob(job, url, profile.name));
    }

    if (profile.useCustomExtractor === 'jobstreet') {
      // SEEK job cards expose stable data-automation attributes.
      await page.waitForSelector('[data-automation="jobTitle"]', { timeout: 20000 }).catch(() => {
        console.warn(`[${profile.name}] Job cards not found - you may be blocked. Try SCRAPER_HEADFUL=true, or run inspect.js.`);
      });

      rawJobs = await page.evaluate((max) => {
        const results = [];
        const seen = new Set();
        const titleLinks = document.querySelectorAll('a[data-automation="jobTitle"]');

        for (const titleEl of titleLinks) {
          if (results.length >= max) break;

          const href = titleEl.getAttribute('href') || '';
          if (!href || seen.has(href)) continue;
          seen.add(href);

          const title = (titleEl.textContent || '').trim();
          if (!title) continue;

          // The whole card is the nearest <article>
          const card = titleEl.closest('article') || titleEl.parentElement;
          const pick = (sel) => card?.querySelector(sel)?.textContent?.trim() || '';

          const company = pick('[data-automation="jobCompany"]');
          const location =
            pick('[data-automation="jobCardLocation"]') ||
            pick('[data-automation="jobLocation"]');
          const salaryText = pick('[data-automation="jobSalary"]');
          const cardText = card?.textContent || '';

          results.push({ title, company, location, salaryText, cardText, link: href });
        }
        return results;
      }, maxResults);

      return rawJobs.map((job) => normalizeJobStreetJob(job, url, profile.name));
    }

    // ---- Generic extraction for other profiles ----
    await page.waitForSelector(profile.selectors.card, { timeout: 30000 }).catch(() => {
      console.warn(`[${profile.name}] Job card selector not found - page structure may have changed.`);
    });

    rawJobs = await page.evaluate(
      (sel, max) => {
        const results = [];
        const cards = document.querySelectorAll(sel.card);

        for (const card of cards) {
          if (results.length >= max) break;

          const title = card.querySelector(sel.title)?.textContent?.trim() || '';
          const company = card.querySelector(sel.company)?.textContent?.trim() || '';
          const location = card.querySelector(sel.location)?.textContent?.trim() || '';
          const salaryText = card.querySelector(sel.salary)?.textContent?.trim() || '';
          let link = card.querySelector(sel.link)?.getAttribute('href') || '';

          if (!title) continue;
          results.push({ title, company, location, salaryText, link });
        }
        return results;
      },
      profile.selectors,
      maxResults
    );

    return rawJobs.map((job) => normalizeJob(job, url, profile.name));
  } finally {
    await browser.close();
  }
}

/**
 * MauKerja-specific normalizer. Parses salary, location, and work type
 * from the surrounding container's text content, since MauKerja doesn't
 * use clean separate elements for each field.
 *
 * Example containerText fragments seen on MauKerja:
 *   "MYR2,800 - MYR4,000 Sebulan" (salary, Malay for "per month")
 *   "Sepenuh Masa, Kerja Dari Rumah" (Full-time, Work From Home)
 *   "KL City, WP Kuala Lumpur" (location)
 */
function normalizeMauKerjaJob(raw, baseUrl, sourceName) {
  const text = raw.containerText || '';

  // Salary: "MYR2,800 - MYR4,000" or single "MYR2,500"
  const salaryMatch = text.match(/MYR\s?([\d,]+)(?:\s*-\s*MYR\s?([\d,]+))?/i);
  let salary_min = null, salary_max = null;
  if (salaryMatch) {
    salary_min = parseInt(salaryMatch[1].replace(/,/g, ''), 10);
    salary_max = salaryMatch[2] ? parseInt(salaryMatch[2].replace(/,/g, ''), 10) : salary_min;
  }

  // Work type from Malay terms
  let work_type = 'On-site';
  if (/kerja dari rumah|remote/i.test(text)) work_type = 'Remote';
  else if (/hybrid|hibrid/i.test(text)) work_type = 'Hybrid';

  // Employment type from Malay terms
  let employment_type = 'Full-time';
  if (/separuh masa|part.?time/i.test(text)) employment_type = 'Part-time';
  else if (/kontrak|contract/i.test(text)) employment_type = 'Contract';
  else if (/internship|latihan industri/i.test(text)) employment_type = 'Internship';

  // Location: look for "WP Kuala Lumpur", "Selangor", etc - common MY states
  const states = [
    'WP Kuala Lumpur', 'Kuala Lumpur', 'Selangor', 'Penang', 'Pulau Pinang',
    'Johor', 'Perak', 'Sabah', 'Sarawak', 'Melaka', 'Negeri Sembilan',
    'Pahang', 'Kedah', 'Kelantan', 'Terengganu', 'Perlis', 'Putrajaya', 'Labuan',
  ];
  let location = null;
  for (const state of states) {
    if (text.includes(state)) {
      location = state;
      break;
    }
  }

  const link = raw.link.startsWith('http')
    ? raw.link
    : `${new URL(baseUrl).origin}${raw.link}`;

  return {
    source: 'scraped',
    source_name: sourceName,
    source_url: link,
    title: raw.title,
    company_name: raw.company || 'Unknown Company',    
    description: null,
    work_type,
    employment_type,
    location,
    salary_min,
    salary_max,
    scraped_at: new Date(),
  };
}

function normalizeHiredlyJob(raw, baseUrl, sourceName) {
  const text = raw.containerText || '';

  const salaryMatch = text.match(/RM\s?([\d,]+)(?:\s*-\s*RM\s?([\d,]+))?/i);
  let salary_min = null, salary_max = null;
  if (salaryMatch) {
    salary_min = parseInt(salaryMatch[1].replace(/,/g, ''), 10);
    salary_max = salaryMatch[2] ? parseInt(salaryMatch[2].replace(/,/g, ''), 10) : salary_min;
  }

  let employment_type = 'Full-time';
  if (/internship/i.test(text)) employment_type = 'Internship';
  else if (/part.?time/i.test(text)) employment_type = 'Part-time';
  else if (/contract/i.test(text)) employment_type = 'Contract';

  let work_type = 'On-site';
  if (/remote/i.test(text)) work_type = 'Remote';
  else if (/hybrid/i.test(text)) work_type = 'Hybrid';

  const states = [
    'Kuala Lumpur', 'Selangor', 'Penang', 'Pulau Pinang', 'Johor',
    'Perak', 'Sabah', 'Sarawak', 'Melaka', 'Negeri Sembilan',
    'Pahang', 'Kedah', 'Kelantan', 'Terengganu', 'Perlis', 'Putrajaya',
    'Labuan', 'Cyberjaya', 'Petaling Jaya', 'Shah Alam',
  ];
  let location = null;
  for (const state of states) {
    if (text.includes(state)) { location = state; break; }
  }

  const link = raw.link.startsWith('http')
    ? raw.link
    : `${new URL(baseUrl).origin}${raw.link}`;

  return {
    source: 'scraped',
    source_name: sourceName,
    source_url: link,
    title: raw.title,
    company_name: raw.company || 'Unknown Company',
    description: null,
    work_type,
    employment_type,
    location,
    salary_min,
    salary_max,
    scraped_at: new Date(),
  };
}

function normalizeJobStreetJob(raw, baseUrl, sourceName) {
  const salaryText = raw.salaryText || '';
  const cardText = raw.cardText || '';

  // Salary e.g. "RM 4,000 - RM 6,000 per month" (hyphen or en-dash)
  const salaryMatch = salaryText.match(/RM\s?([\d,]+)(?:\s*[-\u2013]\s*RM\s?([\d,]+))?/i);
  let salary_min = null, salary_max = null;
  if (salaryMatch) {
    salary_min = parseInt(salaryMatch[1].replace(/,/g, ''), 10);
    salary_max = salaryMatch[2] ? parseInt(salaryMatch[2].replace(/,/g, ''), 10) : salary_min;
  }

  // Employment type (from the salary text or card text, e.g. "Full time")
  const typeText = `${salaryText} ${cardText}`;
  let employment_type = 'Full-time';
  if (/part.?time/i.test(typeText)) employment_type = 'Part-time';
  else if (/contract|temporary|casual/i.test(typeText)) employment_type = 'Contract';
  else if (/internship|intern\b/i.test(typeText)) employment_type = 'Internship';

  // Work type
  let work_type = 'On-site';
  if (/remote|work from home|wfh/i.test(typeText)) work_type = 'Remote';
  else if (/hybrid/i.test(typeText)) work_type = 'Hybrid';

  const link = raw.link.startsWith('http')
    ? raw.link
    : `${new URL(baseUrl).origin}${raw.link}`;

  return {
    source: 'scraped',
    source_name: sourceName,
    source_url: link,
    title: raw.title,
    company_name: raw.company || 'Unknown Company',
    description: null,
    work_type,
    employment_type,
    location: raw.location || null,
    salary_min,
    salary_max,
    scraped_at: new Date(),
  };
}

function normalizeJob(raw, baseUrl, sourceName) {
  const { min, max } = parseSalaryRange(raw.salaryText);
  let link = raw.link;
  if (link && !link.startsWith('http')) {
    const origin = new URL(baseUrl).origin;
    link = `${origin}${link}`;
  }

  return {
    source: 'scraped',
    source_name: sourceName,
    source_url: link || null,
    title: raw.title,
    company_name: raw.company || 'Unknown Company',
    description: null,
    work_type: guessWorkType(raw.title, raw.location),
    employment_type: 'Full-time',
    location: raw.location || null,
    salary_min: min,
    salary_max: max,
    scraped_at: new Date(),
  };
}

function parseSalaryRange(text) {
  const numbers = (text.match(/\d[\d,]*/g) || [])
    .map((n) => parseInt(n.replace(/,/g, ''), 10))
    .filter((n) => !isNaN(n));
  if (numbers.length === 0) return { min: null, max: null };
  if (numbers.length === 1) return { min: numbers[0], max: numbers[0] };
  return { min: numbers[0], max: numbers[1] };
}

function guessWorkType(title, location) {
  const text = `${title} ${location}`.toLowerCase();
  if (text.includes('remote') || text.includes('wfh')) return 'Remote';
  if (text.includes('hybrid')) return 'Hybrid';
  return 'On-site';
}

module.exports = { scrapeSite, SITE_PROFILES };
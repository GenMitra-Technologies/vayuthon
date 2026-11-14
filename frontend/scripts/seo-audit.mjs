import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve('frontend/dist');

function getAllHtmlFiles(dir) {
  let results = [];
  const list = fs.readdirSync(dir);
  for (const file of list) {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      results = results.concat(getAllHtmlFiles(fullPath));
    } else if (file.endsWith('.html')) {
      results.push(fullPath);
    }
  }
  return results;
}

const allFiles = getAllHtmlFiles(distDir);
console.log(`Found ${allFiles.length} HTML files to inspect.`);
let errors = [];
let warnings = [];

// Decide indexability from each generated page's actual robots directive so
// newly added utility/private routes do not get audited as public SEO pages.
const publicFiles = allFiles.filter((file) => {
  const html = fs.readFileSync(file, 'utf8');
  const robots = html.match(/<meta\b[^>]*name=["']robots["'][^>]*content=["']([^"']+)["']/i)?.[1];
  if (!robots) {
    errors.push(`[${path.relative(distDir, file)}] Missing robots indexing policy`);
    return true;
  }
  return !/(?:^|[,\s])(?:noindex|none)(?:$|[,\s])/i.test(robots);
});

console.log(`Evaluating ${publicFiles.length} public indexable pages.`);

// 1. Check for forbidden strings in public pages
const FORBIDDEN = [
  'Spark', 'sparks', 'Saturday', 'Sunday', 'Sat ', 'Sun ',
  'opens soon', 'Starts Soon', 'undergraduate', 'diploma', 'fresh graduate',
  'soldering', 'flight cage', 'oscilloscope', '3D print', 'free accommodation',
  'Venue & Stay', 'Prize Pool', 'guaranteed', 'Mothdaka', 'Telugu', 'Email Verified'
];

for (const f of publicFiles) {
  const rel = path.relative(distDir, f);
  const html = fs.readFileSync(f, 'utf8');

  for (const word of FORBIDDEN) {
    const pattern = new RegExp('\\b' + word.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i');
    if (pattern.test(html)) {
      errors.push(`[${rel}] Contains forbidden term "${word}"`);
    }
  }

  // Check for nav link to /tracks
  if (/<a[^>]+href=["']\/tracks\/?["']/i.test(html)) {
    errors.push(`[${rel}] Contains link to deprecated /tracks`);
  }
}

// 2. Titles, Descriptions, Canonicals, OG Images
const seenTitles = new Map();
const seenDescs = new Map();
const seenCanonicals = new Map();

for (const f of publicFiles) {
  const rel = path.relative(distDir, f);
  const html = fs.readFileSync(f, 'utf8');

  // Title
  const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
  const title = titleMatch ? titleMatch[1].trim() : null;
  if (!title) {
    errors.push(`[${rel}] Missing <title> tag`);
  } else {
    if (title.length > 60) {
      warnings.push(`[${rel}] Title length is ${title.length} chars (> 60): "${title}"`);
    }
    if (seenTitles.has(title)) {
      errors.push(`[${rel}] Duplicate title with ${seenTitles.get(title)}: "${title}"`);
    } else {
      seenTitles.set(title, rel);
    }
  }

  // Description
  const descMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i);
  const desc = descMatch ? descMatch[1].trim() : null;
  if (!desc) {
    errors.push(`[${rel}] Missing meta description`);
  } else {
    if (desc.length > 155) {
      warnings.push(`[${rel}] Description length is ${desc.length} chars (> 155): "${desc}"`);
    }
    if (seenDescs.has(desc)) {
      errors.push(`[${rel}] Duplicate description with ${seenDescs.get(desc)}: "${desc}"`);
    } else {
      seenDescs.set(desc, rel);
    }
  }

  // Canonical
  const canMatch = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i);
  const can = canMatch ? canMatch[1].trim() : null;
  if (!can) {
    errors.push(`[${rel}] Missing canonical link`);
  } else {
    if (!can.endsWith('/')) {
      errors.push(`[${rel}] Canonical does not have trailing slash: "${can}"`);
    }
    if (seenCanonicals.has(can)) {
      errors.push(`[${rel}] Duplicate canonical with ${seenCanonicals.get(can)}: "${can}"`);
    } else {
      seenCanonicals.set(can, rel);
    }
  }

  // OG Image
  const ogImgMatch = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
  if (!ogImgMatch) {
    errors.push(`[${rel}] Missing og:image`);
  }
  const ogWidth = html.match(/<meta[^>]+property=["']og:image:width["'][^>]+content=["']([^"']+)["']/i);
  if (!ogWidth) {
    errors.push(`[${rel}] Missing og:image:width`);
  }
  const ogHeight = html.match(/<meta[^>]+property=["']og:image:height["'][^>]+content=["']([^"']+)["']/i);
  if (!ogHeight) {
    errors.push(`[${rel}] Missing og:image:height`);
  }
  const ogType = html.match(/<meta[^>]+property=["']og:image:type["'][^>]+content=["']([^"']+)["']/i);
  if (!ogType) {
    errors.push(`[${rel}] Missing og:image:type`);
  }
  const ogAlt = html.match(/<meta[^>]+property=["']og:image:alt["'][^>]+content=["']([^"']+)["']/i);
  if (!ogAlt) {
    errors.push(`[${rel}] Missing og:image:alt`);
  }
  const twImg = html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i);
  if (!twImg) {
    errors.push(`[${rel}] Missing twitter:image`);
  }

  // JSON-LD structured data
  const jsonLdMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i);
  if (!jsonLdMatch) {
    errors.push(`[${rel}] Missing application/ld+json`);
  } else {
    try {
      JSON.parse(jsonLdMatch[1]);
    } catch (e) {
      errors.push(`[${rel}] Invalid JSON-LD structured data: ${e.message}`);
    }
  }

  // Single H1 check
  const h1Count = (html.match(/<h1[^>]*>/gi) || []).length;
  if (h1Count !== 1) {
    errors.push(`[${rel}] Page has ${h1Count} <h1> tags (expected exactly 1)`);
  }
}

// 3. Link validity across all public files
const validHrefs = new Set(publicFiles.map(f => {
  let rel = path.relative(distDir, f).replace(/index\.html$/, '');
  return '/' + (rel ? rel : '');
}));

// Also add known private routes
validHrefs.add('/dashboard/');
validHrefs.add('/login/');
validHrefs.add('/college-portal/');
validHrefs.add('/parent-form/');
validHrefs.add('/admin/');

let brokenLinks = [];
for (const f of publicFiles) {
  const rel = path.relative(distDir, f);
  const html = fs.readFileSync(f, 'utf8');
  const hrefMatches = html.matchAll(/href=["'](\/[^"'#?]*)(?:[#?][^"']*)?["']/g);
  for (const m of hrefMatches) {
    let rawHref = m[1];
    
    // Check if it's a physical asset on disk
    const diskPath = path.join(distDir, rawHref);
    if (fs.existsSync(diskPath)) {
      continue;
    }

    let pageHref = rawHref;
    if (pageHref !== '/' && !pageHref.endsWith('/') && !path.extname(pageHref)) {
      pageHref += '/';
    }
    if (!validHrefs.has(pageHref) && !validHrefs.has(pageHref.replace(/\/$/, ''))) {
      brokenLinks.push(`[${rel}] Broken link: ${m[0]}`);
    }
  }
}

console.log('\n--- AUDIT RESULTS ---');
console.log(`Errors: ${errors.length}`);
console.log(`Warnings: ${warnings.length}`);
console.log(`Broken internal links: ${brokenLinks.length}`);

if (errors.length > 0) {
  console.log('\nERRORS:');
  errors.forEach(e => console.log('  ❌ ' + e));
}

if (warnings.length > 0) {
  console.log('\nWARNINGS:');
  warnings.forEach(w => console.log('  ⚠️ ' + w));
}

if (brokenLinks.length > 0) {
  console.log('\nBROKEN LINKS:');
  brokenLinks.forEach(b => console.log('  🔗 ' + b));
}

if (errors.length === 0 && warnings.length === 0 && brokenLinks.length === 0) {
  console.log('\n✅ ALL AUDIT CHECKS PASSED PERFECTLY!');
}

if (errors.length || brokenLinks.length) process.exitCode = 1;

import { createClient } from '@supabase/supabase-js';

// Preserve specific IDs that have participant foreign keys
const PROTECTED_IDS = new Set([
  'c0de1190-8b0f-40a9-a883-deca81905f5c', // KITS (linked to existing participant)
]);

export function isGenericHead(head) {
  const norm = head.toLowerCase().replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const words = norm.split(' ');
  const genericWords = new Set([
    'university', 'college', 'colleges', 'institute', 'institutes', 'institution', 'institutions',
    'of', 'and', 'for', 'in', 'the', 'to', 'at',
    'government', 'govt', 'state', 'central', 'national',
    'engineering', 'technology', 'tech', 'engg', 'science', 'sciences',
    'arts', 'commerce', 'management', 'studies', 'education',
    'pharmacy', 'nursing', 'medical', 'applied', 'polytechnic', 'degree',
    'law', 'general', 'advanced', 'research'
  ]);
  return words.length > 0 && words.every((w) => genericWords.has(w));
}

export function cleanInstituteBaseName(name) {
  if (!name) return '';
  let s = name.trim();

  // Remove leading numbers e.g. "001 A.D. Patel..."
  s = s.replace(/^\d{2,}\s+/g, '');

  // If there's a comma:
  // e.g. "Chalapathi Institute of Technology, A.R.Nagar..." -> "Chalapathi Institute of Technology"
  // But if head is generic or an INI, preserve parts[1] so constituent colleges/cities don't collapse!
  if (s.includes(',')) {
    const parts = s.split(',');
    const head = parts[0].trim();
    if (isGenericHead(head) || /^(?:indian institute of technology|national institute of technology|indian institute of information technology|iit|nit|iiit|iiser|aiims|iim|central university of)$/i.test(head)) {
      // Keep first and second part (e.g. "University College of Engineering, Kothagudam" or "IIT, Roorkee")
      s = head + ' ' + (parts[1] || '').trim();
    } else if (head.length >= 6) {
      s = head;
    }
  }

  // Remove text in parentheses/brackets e.g. (CIT), (Autonomous), (CC-HT), etc.
  s = s.replace(/\s*\([^)]*\)/g, ' ');
  s = s.replace(/\s*\[[^\]]*\]/g, ' ');

  // Normalize spelling & synonyms
  s = s.toLowerCase();
  s = s.replace(/&/g, ' and ');
  s = s.replace(/\bengg\b/g, 'engineering');
  s = s.replace(/\btech\b/g, 'technology');
  s = s.replace(/\binst\b/g, 'institute');
  s = s.replace(/\buniv\b/g, 'university');
  s = s.replace(/\bcoll\b/g, 'college');
  s = s.replace(/\bwomens\b/g, 'women');
  s = s.replace(/\bwomen's\b/g, 'women');

  // Strip punctuation & collapse whitespace
  s = s.replace(/[.,/#!$%^*;:{}=\-_`~'"]/g, ' ');
  s = s.replace(/\s+/g, ' ').trim();

  return s;
}

export function toCleanTitleCase(str) {
  if (!str) return '';
  // Check if string is predominantly uppercase (raw scrape)
  const letters = str.replace(/[^a-zA-Z]/g, '');
  const isAllUpper = letters.length > 5 && letters === letters.toUpperCase();

  let cleaned = str
    // Remove leading numbers
    .replace(/^\d{2,}\s+/, '')
    // Remove trailing raw postal address / pincodes / college codes
    .replace(/(?:,\s*|\s+)(?:postal address|address\s*:|pin(?:code)?\s*[-:]?\s*\d{6}|\b\d{6}\b|ph(?:one)?\s*no|taluka|tehsil|mandal|dist(?:rict)?|near|opp|behind|at & post|at\+post|at post|s\.?\s*no\.?\s*\d+).*$/i, '')
    .replace(/\s*\((?:cc-[a-z0-9]+|id:[^)]+|day|evening)\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (isAllUpper) {
    // Convert to proper Title Case
    cleaned = cleaned
      .toLowerCase()
      .split(' ')
      .map(word => {
        if (/^(and|of|for|in|at|the|on|to|deemed|be)$/i.test(word)) return word.toLowerCase();
        if (/^(iit|nit|iiit|bits|iisc|aiims|vit|srm|cbit|vnr|rvr|jc|kits|vvit|cit|ciet|clpt|alc|aliet|anits|gvp|gvpce|bec|pvpsit|vrsec|diet|mic|lbrce|cr|kmit|ngit|kmec|bvrit|mjcet|snist|cmr|cvr|mgit|iare|mlrit|gnits|gnit|jbiet|biet|coep|vjti|spit|pict|rvce|bmsce|msrit|pes|psg|ssn|tce|dtu|nsut|igdtuw)$/i.test(word)) return word.toUpperCase();
        return word.charAt(0).toUpperCase() + word.slice(1);
      })
      .join(' ');
  }

  return cleaned;
}

export function extractCampusBranch(name) {
  const s = name.toLowerCase();

  // 1. Explicit campus suffix e.g. "Hyderabad Campus", "Goa Campus", "Bengaluru Campus"
  const campusMatch = s.match(/\b(hyderabad|goa|bengaluru|bangalore|amaravati|coimbatore|delhi|mumbai|pune|kolkata|jaipur|lucknow|patna)\s+campus\b/);
  if (campusMatch) return campusMatch[1];

  // 2. Acronym + campus in parens e.g. "(VIT Chennai)", "(VIT Vellore)", "(BITS Pilani)"
  const parenMatch = s.match(/\((?:vit|srm|amrita|bits|iit|nit|iiit)\s+([a-z]+)\)/);
  if (parenMatch) return parenMatch[1];

  // 3. For Vellore Institute of Technology specifically:
  if (s.includes('vellore institute of technology')) {
    if (s.includes('chennai')) return 'chennai';
    if (s.includes('amaravati') || s.includes('vit-ap') || /\bap\b/.test(s)) return 'amaravati';
    if (s.includes('bhopal')) return 'bhopal';
    if (s.includes('vit vellore') || s.includes(', vellore')) return 'vellore';
  }

  // 4. Specific AP/TS branches that have separate campuses
  const head = s.split(',')[0];
  for (const branch of [
    'rajampet',
    'tirupati',
    'pulivendula',
    'vizianagaram',
    'narasaraopet',
    'kakinada',
    'surampalem',
    'bhimavaram',
  ]) {
    if (new RegExp(`\\b${branch}\\b`).test(head)) {
      return branch;
    }
  }

  return '';
}

export async function findDuplicateGroups(allColleges) {
  // Key: (state || '') + '::' + cleanInstituteBaseName(name)
  const groups = new Map();

  for (const c of allColleges) {
    const stateKey = (c.state || '').toLowerCase().trim();
    const baseKey = cleanInstituteBaseName(c.name);
    if (!baseKey) continue;

    const branch = extractCampusBranch(c.name);
    const campusKey = branch ? '::' + branch : '';

    const key = stateKey + '::' + baseKey + campusKey;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  }

  // Filter to groups with > 1 college
  const duplicateGroups = [];
  for (const [key, list] of groups.entries()) {
    if (list.length > 1) {
      duplicateGroups.push({ key, list });
    }
  }

  return duplicateGroups;
}

export function normalizeCollegeName(name) {
  if (!name) return '';
  return name
    .toLowerCase()
    .replace(/[.,/#!$%^&*;:{}=\-_`~()'"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function chooseKeeperAndDuplicates(list) {
  let sorted = [...list].sort((a, b) => {
    // 1. Protected IDs first (never delete)
    if (PROTECTED_IDS.has(a.id)) return -1;
    if (PROTECTED_IDS.has(b.id)) return 1;

    // 2. Curated entries with aliases
    const aAliases = Array.isArray(a.aliases) ? a.aliases.length : 0;
    const bAliases = Array.isArray(b.aliases) ? b.aliases.length : 0;
    if (aAliases !== bAliases) return bAliases - aAliases;

    // 3. Has standard acronym in parens e.g. (CIT), (CBIT), (RVRJC), (IIT)
    const aHasAcronym = /\([A-Z0-9-]+\)/.test(a.name) ? 1 : 0;
    const bHasAcronym = /\([A-Z0-9-]+\)/.test(b.name) ? 1 : 0;
    if (aHasAcronym !== bHasAcronym) return bHasAcronym - aHasAcronym;

    // 4. Higher student strength
    const aStr = a.student_strength || 0;
    const bStr = b.student_strength || 0;
    if (aStr !== bStr) return bStr - aStr;

    // 5. Clean name without address clutter (shorter is cleaner)
    return a.name.length - b.name.length;
  });

  const keeper = sorted[0];
  const duplicates = sorted.slice(1);

  // Merge any aliases from duplicates into keeper
  const mergedAliases = new Set(Array.isArray(keeper.aliases) ? keeper.aliases : []);
  for (const dup of duplicates) {
    if (Array.isArray(dup.aliases)) {
      dup.aliases.forEach((a) => mergedAliases.add(a));
    }
  }

  return {
    keeper,
    duplicates,
    mergedAliases: Array.from(mergedAliases),
  };
}

async function run() {
  const isDryRun = !process.argv.includes('--execute');

  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('[Deduplicator] Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
    process.exit(1);
  }
  const sb = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

  console.log(`[Deduplicator] Fetching all colleges from Supabase (Dry run: ${isDryRun})...`);
  let allColleges = [];
  let from = 0;
  while (true) {
    const { data, error } = await sb
      .from('colleges')
      .select('id, name, city, state, normalized_name, aliases, student_strength, partner_status')
      .range(from, from + 999);
    if (error || !data || !data.length) break;
    allColleges.push(...data);
    if (data.length < 1000) break;
    from += 1000;
  }
  console.log(`[Deduplicator] Total colleges loaded: ${allColleges.length}`);

  const duplicateGroups = await findDuplicateGroups(allColleges);
  console.log(`[Deduplicator] Found ${duplicateGroups.length} duplicate groups.`);

  let totalRemoved = 0;
  const idsToDelete = [];
  const keeperUpdates = [];

  for (const group of duplicateGroups) {
    const { keeper, duplicates, mergedAliases } = chooseKeeperAndDuplicates(group.list);

    // Check if keeper needs alias update or title clean
    const currentAliases = keeper.aliases || [];
    const aliasesChanged = mergedAliases.length !== currentAliases.length;
    const cleanName = toCleanTitleCase(keeper.name);
    const nameChanged = cleanName !== keeper.name;

    if (aliasesChanged || nameChanged) {
      keeperUpdates.push({
        id: keeper.id,
        name: cleanName,
        normalized_name: normalizeCollegeName(cleanName),
        aliases: mergedAliases,
      });
    }

    for (const dup of duplicates) {
      if (PROTECTED_IDS.has(dup.id)) {
        console.warn(`[Deduplicator] Skipping protected ID ${dup.id} (${dup.name})`);
        continue;
      }
      idsToDelete.push(dup.id);
      totalRemoved++;
    }
  }

  console.log(`[Deduplicator] Identified ${idsToDelete.length} duplicate rows to delete.`);
  console.log(`[Deduplicator] Identified ${keeperUpdates.length} keepers to update.`);

  // Specifically check Chalapathi groups
  console.log('\n--- Checking Chalapathi Deduplication ---');
  const chalapathiGroups = duplicateGroups.filter(g => g.key.includes('chalapathi'));
  chalapathiGroups.forEach(g => {
    const { keeper, duplicates } = chooseKeeperAndDuplicates(g.list);
    console.log(`\nGroup: "${g.key}"`);
    console.log(`   KEEP:   [${keeper.id.slice(0, 8)}] "${keeper.name}" | ${keeper.city}, ${keeper.state}`);
    duplicates.forEach(d => console.log(`   DELETE: [${d.id.slice(0, 8)}] "${d.name}" | ${d.city}, ${d.state}`));
  });

  // Sample inspection
  console.log('\n--- Sample deduplication actions (first 20 groups) ---');
  duplicateGroups.slice(0, 20).forEach((group) => {
    const { keeper, duplicates } = chooseKeeperAndDuplicates(group.list);
    console.log(`\nGroup: "${group.key}"`);
    console.log(`   KEEP:   [${keeper.id.slice(0, 8)}] "${keeper.name}" | ${keeper.city}, ${keeper.state} | Aliases: ${JSON.stringify(keeper.aliases)}`);
    duplicates.forEach((dup) => {
      console.log(`   DELETE: [${dup.id.slice(0, 8)}] "${dup.name}" | ${dup.city}, ${dup.state}`);
    });
  });

  if (isDryRun) {
    console.log('\n[Deduplicator] Dry run complete! Run with --execute to apply changes.');
    return;
  }

  console.log('\n[Deduplicator] Executing deduplication in database...');

  // 1. Update keepers with merged aliases and clean names
  console.log(`[Deduplicator] Updating ${keeperUpdates.length} keepers...`);
  for (const update of keeperUpdates) {
    const { error } = await sb.from('colleges').update({
      name: update.name,
      normalized_name: update.normalized_name,
      aliases: update.aliases,
    }).eq('id', update.id);
    if (error) console.error(`Error updating keeper ${update.id}:`, error.message);
  }

  // 2. Delete duplicate rows in chunks of 100
  console.log(`[Deduplicator] Deleting ${idsToDelete.length} duplicate rows...`);
  const CHUNK_SIZE = 100;
  let deletedCount = 0;
  for (let i = 0; i < idsToDelete.length; i += CHUNK_SIZE) {
    const chunk = idsToDelete.slice(i, i + CHUNK_SIZE);
    const { error } = await sb.from('colleges').delete().in('id', chunk);
    if (error) {
      console.error(`Error deleting chunk ${i}:`, error.message);
    } else {
      deletedCount += chunk.length;
      console.log(`Deleted ${deletedCount}/${idsToDelete.length} duplicate rows...`);
    }
  }

  // 3. Verification
  const { count: finalCount } = await sb.from('colleges').select('id', { count: 'exact', head: true });
  console.log(`\n[Deduplicator] Done! Database count reduced from ${allColleges.length} to ${finalCount}.`);
}

// Execute when run directly
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/^.*\//, ''))) {
  run().catch(console.error);
}

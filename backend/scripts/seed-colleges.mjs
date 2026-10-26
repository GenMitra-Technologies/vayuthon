#!/usr/bin/env node
/**
 * VAYUTHON Leaderboard: Seed Colleges from CSV
 * Reads backend/scripts/seed-colleges.csv and imports them via API or DatabaseService.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const csvPath = path.join(__dirname, 'seed-colleges.csv');

if (!fs.existsSync(csvPath)) {
  console.error(`Error: Seed file not found at ${csvPath}`);
  process.exit(1);
}

const csvText = fs.readFileSync(csvPath, 'utf8');
const apiUrl = process.env.API_BASE_URL || 'https://vayuthonapi.genmitra.com';
const adminToken = process.env.ADMIN_API_TOKEN;

async function run() {
  console.log(`[SeedColleges] Reading colleges from ${csvPath}...`);
  if (!adminToken) {
    console.log(`[SeedColleges] ADMIN_API_TOKEN not set. Displaying CSV preview:`);
    const lines = csvText.split('\n').filter(Boolean);
    console.log(`Total colleges listed: ${lines.length - 1}`);
    return;
  }

  try {
    const res = await fetch(`${apiUrl}/api/admin/colleges/import`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ csvText }),
    });

    const data = await res.json();
    console.log('[SeedColleges] Import result:', data);
  } catch (err) {
    console.error('[SeedColleges] Failed to import:', err.message);
  }
}

run();

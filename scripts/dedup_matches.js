import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { deduplicateFrontendMatches } from '../frontend/src/utils/matchUtils.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function cleanMatchesJson() {
  const matchesJsonPath = path.resolve(__dirname, '../frontend/public/matches.json');
  if (!fs.existsSync(matchesJsonPath)) return;

  try {
    const data = JSON.parse(fs.readFileSync(matchesJsonPath, 'utf8'));
    if (data && Array.isArray(data.groups)) {
      const beforeCount = data.groups.reduce((acc, g) => acc + (g.matches ? g.matches.length : 0), 0);
      data.groups = deduplicateFrontendMatches(data.groups);
      const afterCount = data.groups.reduce((acc, g) => acc + (g.matches ? g.matches.length : 0), 0);
      data.total = afterCount;
      fs.writeFileSync(matchesJsonPath, JSON.stringify(data, null, 2), 'utf8');
      console.log(`✔ Matches database deduplicated: ${beforeCount} matches -> ${afterCount} matches (${beforeCount - afterCount} duplicates removed).`);
    }
  } catch (err) {
    console.error('Error deduplicating matches.json:', err);
  }
}

if (process.argv[1] && process.argv[1].includes('dedup_matches.js')) {
  cleanMatchesJson();
}

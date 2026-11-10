import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deduplicateFrontendMatches } from '../frontend/src/utils/matchUtils.js';

// RSS publication dates are upload dates, never kickoff dates.
export function extractScheduledStart(html) {
  if (/"endTimestamp"\s*:/.test(html)) return null;
  const start = html.match(/"startTimestamp"\s*:\s*"([^"]+)"/)?.[1];
  return start && Number.isFinite(Date.parse(start)) ? new Date(start).toISOString() : null;
}

export async function fetchLiveModeTV() {
  const output = fileURLToPath(new URL('../frontend/public/matches.json', import.meta.url));
  const channel = 'UCrYhacSar0c5Oq_Qdl3SH-g';
  try {
    const response = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${channel}`);
    if (!response.ok) throw new Error(`YouTube RSS: ${response.status}`);
    const matches = [];
    for (const entry of (await response.text()).split('<entry>').slice(1)) {
      const title = entry.match(/<title>([^<]+)<\/title>/)?.[1];
      const id = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1];
      if (!title || !id || /highlights|resumo|jogo completo|repeti/i.test(title)) continue;
      const teams = title.match(/(.+?)\s+(?:x|vs\.?)\s+(.+?)(?:\s*\||$)/i);
      if (!teams) continue;
      const url = `https://www.youtube.com/watch?v=${id}`;
      const watch = await fetch(url);
      if (!watch.ok) continue;
      const kickoff = extractScheduledStart(await watch.text());
      if (!kickoff) continue;
      matches.push({ id: `yt_${id}`, home_team: teams[1].trim(), away_team: teams[2].trim(),
        kickoff_time: kickoff, channels: ['LivemodeTV'], sport: 'Futebol', gender: 'Masculino',
        source: 'youtube', stream_url: url, broadcast_urls: { LivemodeTV: url } });
    }
    const data = fs.existsSync(output) ? JSON.parse(fs.readFileSync(output, 'utf8')) : { groups: [] };
    const ids = new Set(matches.map(m => m.id));
    const groups = data.groups.map(g => ({ ...g, matches: g.matches.filter(m => !ids.has(m.id)) }));
    groups.push({ date: '', matches });
    // Streams can enrich a fixture, but cannot establish a game's kickoff.
    data.groups = deduplicateFrontendMatches(groups)
      .map(g => ({ ...g, matches: g.matches.filter(m => m.kickoff_verified === true &&
        m.classification_verified === true && m.kickoff_source_url) }))
      .filter(g => g.matches.length);
    data.total = data.groups.reduce((sum, g) => sum + g.matches.length, 0);
    fs.writeFileSync(output, JSON.stringify(data, null, 2) + '\n');
    console.log(`LivemodeTV: ${matches.length} verified scheduled streams`);
  } catch (error) {
    console.error('LivemodeTV schedule unavailable:', error.message);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await fetchLiveModeTV();
}

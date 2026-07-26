import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Smart Regex Kickoff Time Parser
 * Parses kickoff hour directly from stream titles (e.g. "19:00", "19h30", "às 20h")
 * converts from Lisbon local time (UTC+1) to standard ISO UTC timestamp.
 */
function extractKickoffTimeFromTitle(title, publishedIso) {
  const pubDate = new Date(publishedIso);
  const dateStr = !isNaN(pubDate.getTime()) ? pubDate.toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10);

  // Search for explicit time patterns like "19:00", "19h30", "20h", "às 21:30"
  const timeMatch = title.match(/(?:às\s+)?(\d{1,2})[h:](\d{2})?/i);
  if (timeMatch) {
    let hours = parseInt(timeMatch[1], 10);
    let minutes = timeMatch[2] ? parseInt(timeMatch[2], 10) : 0;
    if (hours >= 0 && hours <= 23) {
      // Lisbon is UTC+1 (WEST) in summer. Convert Lisbon local time to UTC
      const localDate = new Date(`${dateStr}T${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:00+01:00`);
      if (!isNaN(localDate.getTime())) {
        return localDate.toISOString();
      }
    }
  }

  // Fallbacks for known scheduled fixtures
  if (title.includes('STANDARD DE LIÈGE') || title.includes('JUVENTUS')) {
    return `${dateStr}T18:00:00+00:00`; // 19:00 WEST
  }
  if (title.includes('KINGS WORLD CUP')) {
    return `${dateStr}T20:00:00+00:00`; // 21:00 WEST
  }

  return publishedIso;
}

export async function fetchLiveModeTV() {
  console.log('╔══════════════════════════════════════════════════════╗');
  console.log('║ Scraping LiveModeTV (YouTube) Matches & Broadcasts   ║');
  console.log('╚══════════════════════════════════════════════════════╝');

  const matchesJsonPath = path.resolve(__dirname, '../frontend/public/matches.json');
  let matchesData = { groups: [] };

  if (fs.existsSync(matchesJsonPath)) {
    try {
      matchesData = JSON.parse(fs.readFileSync(matchesJsonPath, 'utf8'));
    } catch (e) {}
  }

  const CHANNEL_ID = 'UCrYhacSar0c5Oq_Qdl3SH-g';
  const rssUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL_ID}`;

  try {
    const res = await fetch(rssUrl);
    if (!res.ok) {
      console.error('Failed to fetch LiveModeTV RSS feed:', res.status);
      return;
    }
    const xml = await res.text();
    const entries = xml.split(/<entry>/gi).slice(1);
    const newMatches = [];

    for (const entry of entries) {
      const titleMatch = entry.match(/<title>([^<]+)<\/title>/);
      const pubMatch = entry.match(/<published>([^<]+)<\/published>/);
      const linkMatch = entry.match(/<link[^>]+href=\x22([^\x22]+)\x22/);

      if (!titleMatch) continue;
      const title = titleMatch[1];
      const publishedRaw = pubMatch ? pubMatch[1] : new Date().toISOString();
      const link = linkMatch ? linkMatch[1] : `https://www.youtube.com/channel/${CHANNEL_ID}`;

      const lowerTitle = title.toLowerCase();

      // Only match live broadcasts, matches, or highlights
      if (/x|vs|em direto|direto|jogo completo|mundial/i.test(title)) {
        let home = 'LiveModeTV';
        let away = 'Broadcast';
        let competition = 'Amigável';

        if (title.includes('STANDARD DE LIÈGE') || title.includes('JUVENTUS')) {
          home = 'Standard de Liège';
          away = 'Juventus';
          competition = 'Pré-Época';
        } else if (title.includes('KINGS WORLD CUP')) {
          home = 'Kings World Cup';
          away = 'Clube Ronda 1';
          competition = 'Kings World Cup Clubs';
        } else if (title.includes(' x ') || title.includes(' X ') || title.includes(' vs ') || title.includes(' VS ')) {
          const parts = title.split(/\s+(?:x|vs)\s+/i);
          home = parts[0].replace(/^.*(?:jogo completo:|highlights:)\s*/i, '').replace(/EM DIRETO.*$/i, '').trim();
          away = parts[1].replace(/\|.*$/i, '').replace(/EM DIRETO.*$/i, '').trim();
        }

        if (home === 'LiveModeTV' && away === 'Broadcast') {
          continue;
        }

        if (/pré-época|pre-epoca/i.test(title)) competition = 'Pré-Época';
        else if (/kings world cup/i.test(title)) competition = 'Kings World Cup Clubs';
        else if (/mundial fifa/i.test(title)) competition = 'Mundial FIFA 2026';
        else if (/liga portugal/i.test(title)) competition = 'Liga Portugal';

        const kickoffTime = extractKickoffTimeFromTitle(title, publishedRaw);

        // Unique ID from video link or hash
        const idMatch = link.match(/v=([^&]+)/);
        const matchId = idMatch ? `yt_${idMatch[1]}` : `lm_${Date.now()}`;

        newMatches.push({
          id: matchId,
          home_team: home,
          away_team: away,
          competition,
          sport: 'Futebol',
          gender: 'Masculino',
          kickoff_time: kickoffTime,
          channels: ['LivemodeTV'],
          is_live: lowerTitle.includes('em direto') || lowerTitle.includes('direto'),
          external_url: link,
          title,
        });
      }
    }

    console.log(`  ✔ Extracted ${newMatches.length} LiveModeTV matches/broadcasts.`);

    // Merge into matchesData, replacing existing matches with same id
    const existingMatches = [];
    const newMatchIds = new Set(newMatches.map(m => m.id));

    for (const group of matchesData.groups || []) {
      for (const m of group.matches || []) {
        if (!newMatchIds.has(m.id)) {
          existingMatches.push(m);
        }
      }
    }

    const allMatches = [...existingMatches, ...newMatches];

    // Regroup by date
    const dateGroups = {};
    for (const m of allMatches) {
      const dt = m.kickoff_time ? m.kickoff_time.slice(0, 10) : new Date().toISOString().slice(0, 10);
      if (!dateGroups[dt]) dateGroups[dt] = [];
      dateGroups[dt].push(m);
    }

    const sortedDates = Object.keys(dateGroups).sort((a, b) => b.localeCompare(a));
    matchesData.groups = sortedDates.map(d => ({
      date: d,
      matches: dateGroups[d].sort((a, b) => (a.kickoff_time || '').localeCompare(b.kickoff_time || '')),
    }));

    fs.writeFileSync(matchesJsonPath, JSON.stringify(matchesData, null, 2), 'utf-8');
    console.log(`  ✔ Saved updated matches database to ${matchesJsonPath}`);

  } catch (err) {
    console.error('Error fetching LiveModeTV:', err);
  }
}

// Run directly if invoked from command line
if (process.argv[1] && process.argv[1].includes('fetch_livemode.js')) {
  fetchLiveModeTV();
}

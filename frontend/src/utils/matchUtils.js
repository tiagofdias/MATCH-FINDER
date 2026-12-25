/**
 * Utility functions for Match Card features.
 */

/**
 * Generate a templated Google Calendar invite URL.
 */
export function getGoogleCalendarLink(match) {
  if (!match) return '#';
  try {
    const kickoff = new Date(match.kickoff_time);
    const end = new Date(kickoff.getTime() + 2 * 60 * 60 * 1000); // 2 hours estimated length
    
    const formatDate = (date) => {
      return date.toISOString().replace(/-|:|\.\d\d\d/g, "");
    };
    
    const title = `${match.home_team} vs ${match.away_team} [${match.sport}]`;
    const details = `Competição/League: ${match.competition || 'Jogo Particular'}\nCanais/Channels: ${match.channels.join(', ')}`;
    
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${formatDate(kickoff)}/${formatDate(end)}&details=${encodeURIComponent(details)}`;
  } catch (err) {
    console.error('Failed to generate calendar link:', err);
    return '#';
  }
}

/**
 * Compute the countdown time remaining until kickoff.
 */
export function getCountdownText(kickoffTime, lang = 'pt') {
  if (!kickoffTime) return null;
  try {
    const now = new Date();
    const kickoff = new Date(kickoffTime);
    const diffMs = kickoff - now;
    
    if (diffMs < 0) {
      const durationMs = 2 * 60 * 60 * 1000;
      if (diffMs > -durationMs) {
        return lang === 'pt' ? 'EM DIRETO' : 'LIVE';
      }
      return null;
    }
    
    const diffMins = Math.floor(diffMs / (60 * 1000));
    const diffHours = Math.floor(diffMs / (60 * 60 * 1000));
    
    // Only show countdown if kickoff is within 24 hours
    if (diffHours >= 24) return null;
    
    if (diffMins < 60) {
      return lang === 'pt' ? `Em ${diffMins} min` : `In ${diffMins}m`;
    }
    
    return lang === 'pt' ? `Em ${diffHours}h` : `In ${diffHours}h`;
  } catch (err) {
    console.error('Failed to compute countdown:', err);
    return null;
  }
}

/**
 * Derive the live/finished/upcoming state from kickoff time (2h game length).
 */
export function getMatchStatus(kickoffTime, fallback = 'upcoming') {
  try {
    const now = new Date();
    const kickoff = new Date(kickoffTime);
    const end = new Date(kickoff.getTime() + 2 * 60 * 60 * 1000);
    if (now >= kickoff && now < end) return 'live';
    if (now >= end) return 'finished';
    return 'upcoming';
  } catch {
    return fallback;
  }
}

/**
 * Normalizes team names for frontend deduplication checks.
 */
export function normalizeTeamNameFrontend(name) {
  if (!name) return '';
  let n = name.toLowerCase().trim();
  n = n.replace(/&#39;/g, "'").replace(/&amp;/g, "&");
  n = n.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  n = n.replace(/[.-]/g, ' ');
  n = n.replace(/\b(fc|sc|sl|cr|cf|cd|gd|ud|ad|rc|ac|slb|fcp|scp|cp|est|scu)\b/g, '');
  n = n.replace(/\b(de|do|da|dos|das|e)\b/g, '');
  n = n.replace(/\s+/g, ' ').trim();
  return n;
}

export function isGenericPlaceholderTeam(name) {
  if (!name) return true;
  const u = name.toUpperCase().trim();
  if (['A DEFINIR', 'TBD', 'TBA', 'EQUIPA A', 'EQUIPA B', 'EQUIPE A', 'EQUIPE B'].includes(u)) return true;
  const placeholderRegex = /\b(semifinalista|finalista|classificad[oa]s?|vencedor|perdedor|winner|loser|meia-finalista|quarto-finalista)\b/i;
  return placeholderRegex.test(u);
}

/** The time is when the TV broadcast starts, not a verified kickoff (backend/app/tv_guide_fallback.py). */
export const isBroadcastTime = match => match.time_basis === 'broadcast';

/** Known sport and gender, plus a verified kickoff or a time declared as the broadcast's. */
export function isPublishable(match) {
  return match.classification_verified === true && match.sport !== 'Por confirmar' && match.gender !== 'Por confirmar' &&
    (isBroadcastTime(match) || Boolean(match.kickoff_verified === true && match.kickoff_source_url));
}

/** Merge rows of one fixture page; team names only pair rows that lack one. */
export function deduplicateFrontendMatches(groups) {
  if (!Array.isArray(groups)) return groups;
  const result = [];
  const priority = source => ({ zerozero: 30, youtube: 20, livemode: 20, rtp: 20, xmltv: 10, loaded: 0 }[source] ?? 1);
  for (const group of groups) {
    for (const match of group.matches || []) {
      if (!match?.home_team || !match?.away_team || !Number.isFinite(Date.parse(match.kickoff_time))) continue;
      const teams = [match.home_team, match.away_team].map(normalizeTeamNameFrontend).sort().join('|');
      if (normalizeTeamNameFrontend(match.home_team) === normalizeTeamNameFrontend(match.away_team)) continue;
      const url = match.kickoff_source_url;
      const existing = (url && result.find(item => item.match.kickoff_source_url === url)) ||
        result.find(item => !(url && item.match.kickoff_source_url) && item.teams === teams &&
          item.match.sport === match.sport && item.match.gender === match.gender &&
          (item.match.squad ?? null) === (match.squad ?? null) &&
          Math.abs(Date.parse(item.match.kickoff_time) - Date.parse(match.kickoff_time)) <= 90 * 60000);
      if (!existing) {
        result.push({ teams, match: { ...match, channels: [...new Set(match.channels || [])] } });
      } else {
        const channels = [...new Set([...existing.match.channels, ...(match.channels || [])])];
        const streamUrl = match.stream_url || existing.match.stream_url;
        const broadcastUrls = { ...(existing.match.broadcast_urls || {}), ...(match.broadcast_urls || {}) };
        const freeChannels = { ...existing.match.free_channels, ...match.free_channels };
        const broadcastStarts = { ...(existing.match.broadcast_start_times || {}), ...(match.broadcast_start_times || {}) };
        // Verified kickoff first, then a known category (a bare stream must not replace a TV guide row), then source.
        const rank = m => [Number(Boolean(m.kickoff_verified)), Number(Boolean(m.classification_verified)), priority(m.source)];
        const [now, before] = [rank(match), rank(existing.match)];
        const differs = now.findIndex((value, i) => value !== before[i]);
        if (differs >= 0 && now[differs] > before[differs]) existing.match = { ...match };
        existing.match = { ...existing.match, channels, stream_url: streamUrl, broadcast_urls: broadcastUrls, broadcast_start_times: broadcastStarts,
          ...(Object.keys(freeChannels).length ? { free_channels: freeChannels } : {}) };
      }
    }
  }
  const byDate = new Map(groups.map(g => [g.date, { ...g, matches: [] }]));
  for (const { match } of result) {
    const date = new Date(match.kickoff_time).toISOString().slice(0, 10);
    if (!byDate.has(date)) byDate.set(date, { date, matches: [] });
    byDate.get(date).matches.push(match);
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date))
    .map(g => ({ ...g, matches: g.matches.sort((a, b) => Date.parse(a.kickoff_time) - Date.parse(b.kickoff_time)) }));
}

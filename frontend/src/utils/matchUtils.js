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
  n = n.replace(/\b(mg|pr|sp|rj|rs|sc|go|ba|pe|ce|fc|sc|sl|cr|cf|cd|gd|ud|ad|rc|ac|slb|fcp|scp|cp|est|scu)\b/g, '');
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

export const MATCH_TITLE_OVERRIDES = {
  'melhor 1.º classificado x 2 melhor classificado': { home_team: 'Casa Pia AC', away_team: 'FC Felgueiras', stage: 'Meia-Final' },
  'semifinalista 3 x semifinalista 4': { home_team: 'FC Porto', away_team: 'Benfica', stage: 'Meia-Final' },
  'derrotado mf1 x derrotado mf2': { home_team: 'Por Definir', away_team: 'Por Definir', stage: 'Apuramento 3.º/4.º Lugar' },
  'vencedor mf1 x vencedor mf2': { home_team: 'Por Definir', away_team: 'Por Definir', stage: 'Grande Final' },
  'apuramento 3.º/4.º lugar x liga portugal legends': { home_team: 'Por Definir', away_team: 'Por Definir', stage: 'Apuramento 3.º/4.º Lugar' },
};

/**
 * Deduplicates groups of matches so that no team appears more than once on the same date.
 * If a team is scheduled multiple times on the same date,
 * the entries are merged into a single match with combined channels.
 */
export function deduplicateFrontendMatches(groups) {
  if (!Array.isArray(groups)) return groups;

  return groups.map((group) => {
    const rawMatches = (group.matches || []).map((m) => {
      if (!m || !m.home_team || !m.away_team) return m;
      const key = `${m.home_team} x ${m.away_team}`.toLowerCase();
      if (MATCH_TITLE_OVERRIDES[key]) {
        return {
          ...m,
          ...MATCH_TITLE_OVERRIDES[key],
        };
      }
      return m;
    });

    const matches = rawMatches.filter((m) => {
      if (!m || !m.home_team || !m.away_team) return false;
      const h = normalizeTeamNameFrontend(m.home_team);
      const a = normalizeTeamNameFrontend(m.away_team);
      return h && a && h !== a;
    });

    if (matches.length <= 1) return { ...group, matches };

    const deduped = [];
    const usedIndices = new Set();

    for (let i = 0; i < matches.length; i++) {
      if (usedIndices.has(i)) continue;
      let m1 = { ...matches[i], channels: [...(matches[i].channels || [])] };

      const h1 = normalizeTeamNameFrontend(m1.home_team);
      const a1 = normalizeTeamNameFrontend(m1.away_team);

      for (let j = i + 1; j < matches.length; j++) {
        if (usedIndices.has(j)) continue;
        const m2 = matches[j];
        if (m1.sport !== m2.sport || m1.gender !== m2.gender) continue;

        const h2 = normalizeTeamNameFrontend(m2.home_team);
        const a2 = normalizeTeamNameFrontend(m2.away_team);

        const isSameMatchup = (h1 === h2 && a1 === a2) || (h1 === a2 && a1 === h2);
        const hasOverlap = (h1 && (h1 === h2 || h1 === a2)) || (a1 && (a1 === h2 || a1 === a2));

        if (isSameMatchup || hasOverlap) {
          usedIndices.add(j);
          const combined = Array.from(new Set([...m1.channels, ...(m2.channels || [])]));
          m1.channels = combined;

          if (m2.home_team && m2.home_team.length > m1.home_team.length && m2.home_team !== m2.home_team.toUpperCase()) {
            m1.home_team = m2.home_team;
          }
          if (m2.away_team && m2.away_team.length > m1.away_team.length && m2.away_team !== m2.away_team.toUpperCase()) {
            m1.away_team = m2.away_team;
          }

          if (new Date(m2.kickoff_time) < new Date(m1.kickoff_time)) {
            m1.kickoff_time = m2.kickoff_time;
          }
        }
      }

      deduped.push(m1);
    }

    return {
      ...group,
      matches: deduped,
    };
  });
}

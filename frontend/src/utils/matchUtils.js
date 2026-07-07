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

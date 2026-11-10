import { matchMatchesQuery } from './translate.js';
import { isChannelCanalAberto } from './channels.js';

export function filterMatches(matches, { sport = 'all', competition = '', channelMode = 'all', query = '', lang = 'pt' } = {}) {
  return matches.filter(m => (sport === 'all' || m.sport === sport)
    && (!competition || m.competition === competition)
    && (channelMode !== 'free' || m.channels.some(isChannelCanalAberto))
    && (!query.trim() || matchMatchesQuery(m, query, lang)));
}

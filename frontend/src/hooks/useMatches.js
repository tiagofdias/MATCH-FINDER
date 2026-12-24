import { useState, useEffect, useCallback } from 'react';
import { deduplicateFrontendMatches, isPublishable } from '../utils/matchUtils';

const API_BASE = '/api';

/**
 * Custom hook for fetching matches from the ONDEBOLA API / static JSON database.
 * Handles loading, error states, and filtering.
 */
export function useMatches() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filters, setFilters] = useState({
    channel: null,
    competition: null,
  });

  const fetchMatches = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      let response;
      let usedApi = false;
      // The FastAPI server only exists in local development; the published site is static.
      if (import.meta.env.DEV) {
        try {
          const params = new URLSearchParams({ days: '30' });
          if (filters.channel) params.set('channel', filters.channel);
          if (filters.competition) params.set('competition', filters.competition);
          const apiRes = await fetch(`${API_BASE}/matches?${params}`);
          if (apiRes.ok) {
            response = apiRes;
            usedApi = true;
          } else {
            console.warn(`Backend API returned status ${apiRes.status}, falling back to static matches.json`);
          }
        } catch (e) {
          console.warn('Backend API not available, falling back to static matches.json:', e);
        }
      }

      if (!usedApi) {
        if (window.Capacitor?.isNativePlatform()) {
          try {
            response = await fetch(`https://tiagofdias.github.io/MATCH-FINDER/matches.json?t=${Date.now()}`);
          } catch {
            response = await fetch(`${import.meta.env.BASE_URL}matches.json?t=${Date.now()}`);
          }
        } else {
          response = await fetch(`${import.meta.env.BASE_URL}matches.json?t=${Date.now()}`);
        }
      }

      if (!response || !response.ok) {
        throw new Error(`API error: ${response ? response.status : 'No response'}`);
      }

      const json = await response.json();
      const savedCopy = response.headers.get('X-Saved-Copy') === '1';
      if (json && Array.isArray(json.groups)) {
        json.groups = deduplicateFrontendMatches(json.groups);
        json.groups = json.groups.map(g => ({ ...g, matches: g.matches.filter(isPublishable) }));
        json.total = json.groups.reduce((sum, g) => sum + g.matches.length, 0);
      }
      setData({ ...json, savedCopy });
    } catch (err) {
      console.error('Failed to fetch matches:', err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    fetchMatches();
    
    // Auto-refresh match data every 5 minutes
    const interval = setInterval(fetchMatches, 300000);
    // An app left open in the background gets fresh games as soon as it is looked at again.
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > 60000) fetchMatches();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', fetchMatches);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', fetchMatches);
    };
  }, [fetchMatches]);

  const setChannelFilter = (channel) => {
    setFilters((prev) => ({
      ...prev,
      channel: prev.channel === channel ? null : channel,
    }));
  };

  const setCompetitionFilter = (competition) => {
    setFilters((prev) => ({
      ...prev,
      competition: prev.competition === competition ? null : competition,
    }));
  };

  const triggerScrape = async () => {
    if (import.meta.env.PROD) {
      console.warn('Scrape manual is not supported in production.');
      return null;
    }
    try {
      const res = await fetch(`${API_BASE}/scrape`, { method: 'POST' });
      if (res.ok) {
        // Refresh after scraping
        await fetchMatches();
      }
      return await res.json();
    } catch (err) {
      console.error('Scrape failed:', err);
      return null;
    }
  };

  return {
    data,
    loading,
    error,
    filters,
    setChannelFilter,
    setCompetitionFilter,
    refetch: fetchMatches,
    triggerScrape,
  };
}

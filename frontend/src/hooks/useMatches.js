import { useState, useEffect, useCallback } from 'react';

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
      if (import.meta.env.PROD) {
        // In production, load the compiled static JSON file relative to the base URL
        response = await fetch(`${import.meta.env.BASE_URL}matches.json`);
      } else {
        // In local development, query the live FastAPI dev backend
        const params = new URLSearchParams({ days: '7' });
        if (filters.channel) params.set('channel', filters.channel);
        if (filters.competition) params.set('competition', filters.competition);
        response = await fetch(`${API_BASE}/matches?${params}`);
      }

      if (!response.ok) {
        throw new Error(`API error: ${response.status}`);
      }

      const json = await response.json();
      setData(json);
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
    return () => clearInterval(interval);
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

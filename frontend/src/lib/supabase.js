/**
 * Supabase client (free tier: login + Postgres). The two values are public by design:
 * row-level security in supabase/schema.sql decides what each person may read or write.
 * Without them the site runs in device-only mode.
 */
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = url && anonKey
  // PKCE returns "?code=" instead of "#access_token": the hash stays free for page navigation.
  ? createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' } })
  : null;

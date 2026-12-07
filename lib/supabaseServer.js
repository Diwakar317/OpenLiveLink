import { createClient } from '@supabase/supabase-js';

export function getSupabaseEnv() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return { url, anonKey, serviceKey };
}

export function getAdminSupabase() {
  const { url, anonKey, serviceKey } = getSupabaseEnv();
  const key = serviceKey || anonKey;
  if (!url || !key) {
    throw new Error('Supabase credentials are not configured');
  }
  if (!serviceKey) {
    console.warn('WARNING: SUPABASE_SERVICE_ROLE_KEY is missing; falling back to anon key.');
  }
  return createClient(url, key);
}

export async function authenticateRequest(req) {
  const { url, anonKey, serviceKey } = getSupabaseEnv();
  const authKey = anonKey || serviceKey;
  if (!url || !authKey) {
    return { status: 500, error: 'Supabase credentials not configured' };
  }

  const authHeader = req.headers?.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { status: 401, error: 'Missing or invalid authorization header' };
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return { status: 401, error: 'Missing or invalid authorization header' };
  }

  const authClient = createClient(url, authKey);
  const { data, error } = await authClient.auth.getUser(token);
  if (error || !data?.user) {
    return { status: 401, error: 'Unauthorized access' };
  }

  const allowList = process.env.ALLOWED_USER_EMAILS
    ? process.env.ALLOWED_USER_EMAILS.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
    : null;

  if (allowList && allowList.length > 0) {
    const email = (data.user.email || '').toLowerCase();
    if (!allowList.includes(email)) {
      return { status: 403, error: 'Forbidden user account' };
    }
  }

  return { status: 200, user: data.user };
}

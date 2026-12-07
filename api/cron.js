import { timingSafeEqual } from 'node:crypto';
import { getAdminSupabase } from '../lib/supabaseServer.js';
import { fetchLocationData, saveLocationsToSupabase } from '../lib/jcbLocations.js';
import { fetchAndSaveUtilization } from '../lib/jcbUtilization.js';
import { fetchAndSaveInsightForDate } from '../lib/jcbInsights.js';

function isAuthorizedCron(authHeader, secret) {
  if (!authHeader || !secret) return false;
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(authHeader);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const CRON_SECRET = process.env.CRON_SECRET;
    if (!CRON_SECRET) {
      return res.status(500).json({ error: 'CRON_SECRET is not configured' });
    }

    const authHeader = req.headers?.authorization || '';
    if (!isAuthorizedCron(authHeader, CRON_SECRET)) {
      return res.status(401).json({ error: 'Unauthorized. Invalid CRON_SECRET.' });
    }

    const JCB_TOKEN_ID = process.env.JCB_TOKEN_ID;
    const SERIAL_NUMBER = process.env.JCB_SERIAL_NUMBER || 'HAR3DXS5K03564175';
    const TENANCY_ID = process.env.JCB_TENANCY_ID || '2742799';
    const LOGIN_ID = process.env.JCB_LOGIN_ID || 'shri833173';
    const ACCOUNT_ID = process.env.JCB_ACCOUNT_ID || '102142089';
    const AES_SECRET = process.env.JCB_AES_SECRET;

    const supabase = getAdminSupabase();

    // 1. Fetch & save GPS data for Today (in IST, YYYY-MM-DD)
    const dateString = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const data = await fetchLocationData({
      tokenId: JCB_TOKEN_ID,
      serialNumber: SERIAL_NUMBER,
      tenancyId: TENANCY_ID,
      aesSecret: AES_SECRET,
      dateString,
    });
    const recordsSaved = await saveLocationsToSupabase({
      supabase,
      serialNumber: SERIAL_NUMBER,
      data,
      dateString,
    });

    // 2. Sync Today's Engine Utilization & Fuel Level
    const utilization = await fetchAndSaveUtilization({
      supabase,
      tokenId: JCB_TOKEN_ID,
      serialNumber: SERIAL_NUMBER,
      loginId: LOGIN_ID,
      aesSecret: AES_SECRET,
    });

    // 3. Sync Yesterday's Data Insights (skip if already saved to avoid redundant API calls)
    let insights = null;
    let insightsError = null;
    try {
      const yesterdayStr = new Date(Date.now() - 86400000).toLocaleDateString('en-CA', {
        timeZone: 'Asia/Kolkata',
      });

      const { data: existingInsight, error: lookupError } = await supabase
        .from('machine_daily_insights')
        .select('date')
        .eq('machine_id', SERIAL_NUMBER)
        .eq('date', yesterdayStr)
        .maybeSingle();

      if (lookupError) throw new Error(lookupError.message);

      if (existingInsight) {
        insights = { date: yesterdayStr, skipped: 'already synced' };
      } else {
        insights = await fetchAndSaveInsightForDate({
          supabase,
          tokenId: JCB_TOKEN_ID,
          serialNumber: SERIAL_NUMBER,
          loginId: LOGIN_ID,
          accountId: ACCOUNT_ID,
          aesSecret: AES_SECRET,
          dateString: yesterdayStr,
        });
      }
    } catch (err) {
      insightsError = err.message;
      console.warn('Data Insights sync skipped:', err.message);
    }

    return res.status(200).json({
      success: true,
      date: dateString,
      recordsSaved,
      utilization,
      insights,
      ...(insightsError ? { insightsError } : {}),
    });
  } catch (error) {
    console.error('Vercel Cron Error:', error.message);
    return res.status(500).json({ error: error.message });
  }
}

import 'dotenv/config';
import { fetchLocationData } from '../lib/jcbLocations.js';
import { fetchAndSaveUtilization } from '../lib/jcbUtilization.js';
import { fetchAndSaveInsightForDate } from '../lib/jcbInsights.js';

const NOOP_SUPABASE = {
  from() {
    return {
      async upsert() {
        return { error: null };
      },
    };
  },
};

export async function runJcbTokenCheck(env = process.env) {
  const tokenId = env.JCB_TOKEN_ID;
  const serialNumber = env.JCB_SERIAL_NUMBER || 'HAR3DXS5K03564175';
  const tenancyId = env.JCB_TENANCY_ID || '2742799';
  const loginId = env.JCB_LOGIN_ID || 'shri833173';
  const accountId = env.JCB_ACCOUNT_ID || '102142089';
  const aesSecret = env.JCB_AES_SECRET;

  if (!tokenId) throw new Error('JCB_TOKEN_ID is missing in .env');
  if (!aesSecret) throw new Error('JCB_AES_SECRET is missing in .env');

  const todayIst = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const yesterdayIst = new Date(Date.now() - 86400000).toLocaleDateString('en-CA', {
    timeZone: 'Asia/Kolkata',
  });

  const checks = await Promise.all([
    fetchLocationData({
      tokenId,
      serialNumber,
      tenancyId,
      aesSecret,
      dateString: todayIst,
    }).then(
      (rows) => ({
        name: 'Locations API',
        ok: true,
        detail: `${rows.length} events for ${todayIst}`,
      }),
      (err) => ({ name: 'Locations API', ok: false, detail: err.message })
    ),

    fetchAndSaveUtilization({
      supabase: NOOP_SUPABASE,
      tokenId,
      serialNumber,
      loginId,
      aesSecret,
    }).then(
      (res) => ({
        name: 'Utilization & Fuel APIs',
        ok: true,
        detail: `${res.date} · ${res.engineOnMinutes} engine mins · ${res.fuelPoints} fuel points`,
      }),
      (err) => ({ name: 'Utilization & Fuel APIs', ok: false, detail: err.message })
    ),

    fetchAndSaveInsightForDate({
      supabase: NOOP_SUPABASE,
      tokenId,
      serialNumber,
      loginId,
      accountId,
      aesSecret,
      dateString: yesterdayIst,
    }).then(
      (res) => ({
        name: 'DataInsight API',
        ok: true,
        detail: res
          ? `${res.date} · operating ${res.operatingHours.toFixed(2)}h · fuel ${res.fuelUsedLiters}L`
          : `${yesterdayIst} · 0 rows returned`,
      }),
      (err) => ({ name: 'DataInsight API', ok: false, detail: err.message })
    ),
  ]);

  return checks;
}

const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.endsWith('checkJcbToken.js');

if (isCli) {
  runJcbTokenCheck()
    .then((checks) => {
      let allOk = true;
      for (const c of checks) {
        const icon = c.ok ? 'PASS' : 'FAIL';
        if (!c.ok) allOk = false;
        console.log(`[${icon}] ${c.name}: ${c.detail}`);
      }
      process.exit(allOk ? 0 : 1);
    })
    .catch((err) => {
      console.error(`[FAIL] ${err.message}`);
      process.exit(1);
    });
}

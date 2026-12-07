import * as dotenv from 'dotenv';
import { getAdminSupabase } from '../lib/supabaseServer.js';
import { fetchLocationData, saveLocationsToSupabase } from '../lib/jcbLocations.js';
import { fetchAndSaveUtilization } from '../lib/jcbUtilization.js';
import { fetchAndSaveInsightForDate } from '../lib/jcbInsights.js';

dotenv.config();

const JCB_TOKEN_ID = process.env.JCB_TOKEN_ID;
const SERIAL_NUMBER = process.env.JCB_SERIAL_NUMBER || 'HAR3DXS5K03564175';
const TENANCY_ID = process.env.JCB_TENANCY_ID || '2742799';
const LOGIN_ID = process.env.JCB_LOGIN_ID || 'shri833173';
const ACCOUNT_ID = process.env.JCB_ACCOUNT_ID || '102142089';
const AES_SECRET = process.env.JCB_AES_SECRET;

if (!AES_SECRET) {
  console.warn('WARNING: JCB_AES_SECRET is missing from environment variables!');
}

async function main() {
  try {
    const supabase = getAdminSupabase();
    const args = process.argv.slice(2);
    const daysToFetch = args.length > 0 ? parseInt(args[0], 10) : 1;

    if (isNaN(daysToFetch) || daysToFetch < 1) {
      throw new Error('Please provide a valid number of days to backfill.');
    }

    console.log(`Starting extraction for the last ${daysToFetch} day(s)...`);

    for (let i = 0; i < daysToFetch; i++) {
      const dateString = new Date(Date.now() - i * 86400000).toLocaleDateString('en-CA', {
        timeZone: 'Asia/Kolkata',
      });

      try {
        console.log(`Fetching data for ${SERIAL_NUMBER} on ${dateString}...`);
        const data = await fetchLocationData({
          tokenId: JCB_TOKEN_ID,
          serialNumber: SERIAL_NUMBER,
          tenancyId: TENANCY_ID,
          aesSecret: AES_SECRET,
          dateString,
        });
        const savedCount = await saveLocationsToSupabase({
          supabase,
          serialNumber: SERIAL_NUMBER,
          data,
          dateString,
        });
        console.log(`Saved ${savedCount} records for ${dateString}.`);
      } catch (err) {
        console.error(`Failed to process ${dateString}:`, err.message);
      }

      if (daysToFetch > 1) {
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }

    try {
      const utilSummary = await fetchAndSaveUtilization({
        supabase,
        tokenId: JCB_TOKEN_ID,
        serialNumber: SERIAL_NUMBER,
        loginId: LOGIN_ID,
        aesSecret: AES_SECRET,
      });
      console.log(
        `Synced utilization for ${utilSummary.date}: ${utilSummary.engineOnMinutes}m engine on, ${utilSummary.fuelPoints} fuel points.`
      );
    } catch (utilErr) {
      console.error('Failed to sync utilization:', utilErr.message);
    }

    try {
      const yStr = new Date(Date.now() - 86400000).toLocaleDateString('en-CA', {
        timeZone: 'Asia/Kolkata',
      });
      const insight = await fetchAndSaveInsightForDate({
        supabase,
        tokenId: JCB_TOKEN_ID,
        serialNumber: SERIAL_NUMBER,
        loginId: LOGIN_ID,
        accountId: ACCOUNT_ID,
        aesSecret: AES_SECRET,
        dateString: yStr,
      });
      if (insight) {
        console.log(
          `Synced insights for ${insight.date}: ${insight.operatingHours.toFixed(2)}h op, ${insight.fuelUsedLiters}L fuel.`
        );
      }
    } catch (insightErr) {
      console.error('Failed to sync insights:', insightErr.message);
    }

    console.log('All extractions complete!');
  } catch (error) {
    console.error('Extraction script crashed:', error.message);
    if (error.message.includes('401') || error.message.includes('Unauthorized')) {
      console.error(
        '⚠️ Your JCB_TOKEN_ID has likely expired! Please grab a new one from the browser and update your .env file.'
      );
    }
  }
}

main();

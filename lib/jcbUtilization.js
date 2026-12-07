import CryptoJS from 'crypto-js';
import { fetchJcbJson } from './jcbFetch.js';

/**
 * Fetches today's Engine On/Off timeline and Fuel Level % curve from JCB LiveLink
 * and upserts the combined daily record into Supabase's `machine_utilization` table.
 */
export async function fetchAndSaveUtilization({
  supabase,
  tokenId,
  serialNumber,
  loginId = 'shri833173',
  aesSecret,
}) {
  if (!tokenId) throw new Error('JCB_TOKEN_ID is missing');
  if (!aesSecret) throw new Error('JCB_AES_SECRET is missing');

  const commonHeaders = {
    accept: 'application/json, text/plain, */*',
    tokenid: tokenId,
    Origin: 'https://customerui.jcblivelink.in',
    Referer: `https://customerui.jcblivelink.in/fleetdetail/${serialNumber}`,
  };

  const utilPayload = CryptoJS.AES.encrypt(
    JSON.stringify({ serialNumber, loginId, period: 'Today' }),
    aesSecret
  ).toString();

  const fuelKey = encodeURIComponent(
    CryptoJS.AES.encrypt(
      JSON.stringify({ serialNumber, loginID: loginId, period: 'Today' }),
      aesSecret
    ).toString()
  );

  const [utilJson, fuelJson] = await Promise.all([
    fetchJcbJson(
      'https://customerui.jcblivelink.in/WISE/UtilizationDetailRestService/getUtilizationDetailService',
      {
        method: 'POST',
        headers: { ...commonHeaders, 'content-type': 'application/json' },
        body: JSON.stringify(utilPayload),
      },
      { label: 'Utilization API' }
    ),
    fetchJcbJson(
      `https://customerui.jcblivelink.in/WISE/FuelUtilizationService/getFuelUtilization?key=${fuelKey}`,
      {
        method: 'GET',
        headers: commonHeaders,
      },
      { label: 'Fuel Utilization API' }
    ),
  ]);

  const utilEntry = Array.isArray(utilJson) ? utilJson[0] : null;
  const engineTimeline = utilEntry?.timeMachineStatusMap || {};
  const engineOnMinutes = Object.values(engineTimeline).filter((v) => v === '1').length;

  const todayIst = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const dateKey = utilEntry?.timeDuration || Object.keys(fuelJson || {})[0] || todayIst;
  const fuelLogs = Array.isArray(fuelJson?.[dateKey]) ? fuelJson[dateKey] : [];

  const { error } = await supabase
    .from('machine_utilization')
    .upsert(
      {
        machine_id: serialNumber,
        date: dateKey,
        engine_timeline: engineTimeline,
        fuel_logs: fuelLogs,
        engine_on_minutes: engineOnMinutes,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'machine_id,date' }
    );

  if (error) {
    throw new Error(`Supabase Utilization Upsert Error: ${error.message}`);
  }

  return { date: dateKey, engineOnMinutes, fuelPoints: fuelLogs.length };
}

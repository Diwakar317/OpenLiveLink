import CryptoJS from 'crypto-js';
import { fetchJcbJson } from './jcbFetch.js';

export async function fetchLocationData({ tokenId, serialNumber, tenancyId, aesSecret, dateString }) {
  if (!tokenId) throw new Error('JCB_TOKEN_ID is missing from environment variables');
  if (!aesSecret) throw new Error('JCB_AES_SECRET is missing from environment variables');

  const rawPayload = {
    serialNumber,
    loginTenancyId: tenancyId,
    period: dateString,
  };

  const encryptedPayload = CryptoJS.AES.encrypt(JSON.stringify(rawPayload), aesSecret).toString();

  const data = await fetchJcbJson(
    'https://customerui.jcblivelink.in/WISE/AssetEventLogRESTService/getAssetEventDetails',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        TokenId: tokenId,
        Origin: 'https://customerui.jcblivelink.in',
        Referer: `https://customerui.jcblivelink.in/fleetdetail/${serialNumber}`,
      },
      body: JSON.stringify(encryptedPayload),
    },
    { label: 'API' }
  );

  return Array.isArray(data) ? data : [];
}

export async function saveLocationsToSupabase({ supabase, serialNumber, data, dateString }) {
  if (!Array.isArray(data) || data.length === 0) return 0;

  const formattedData = [];
  for (const event of data) {
    if (!event?.transactionTime) continue;
    const lat = parseFloat(event.latitude);
    const lng = parseFloat(event.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    // JCB returns transactionTime in IST with no timezone label; tag as +05:30 before converting to UTC
    const parsedTime = new Date(
      String(event.transactionTime).trim().replace(' ', 'T').replace(/\.\d+$/, '') + '+05:30'
    );
    if (Number.isNaN(parsedTime.getTime())) continue;

    formattedData.push({
      machine_id: serialNumber,
      timestamp: parsedTime.toISOString(),
      latitude: lat,
      longitude: lng,
      status: event.parameterName,
      raw_event_data: event,
    });
  }

  if (formattedData.length === 0) return 0;

  const { error } = await supabase
    .from('machine_locations')
    .upsert(formattedData, { onConflict: 'machine_id,timestamp,status' });

  if (error) throw new Error(error.message);

  if (dateString) {
    const { error: dateError } = await supabase
      .from('active_dates')
      .upsert({ active_date: dateString }, { onConflict: 'active_date' });
    if (dateError) {
      throw new Error(`Failed to record active date: ${dateError.message}`);
    }
  }

  return formattedData.length;
}

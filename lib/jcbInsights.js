import CryptoJS from 'crypto-js';

/**
 * Fetches daily Data Insight metrics (Operating Hrs, Working Hrs, Idle Hrs,
 * Fuel Used Ltrs, Avg Fuel Consumption) for a given YYYY-MM-DD date from JCB's
 * mdareport/route endpoint and upserts it into `machine_daily_insights`.
 */
export async function fetchAndSaveInsightForDate({
  supabase,
  tokenId,
  serialNumber,
  loginId = 'shri833173',
  accountId = '102142089',
  aesSecret,
  dateString,
}) {
  if (!tokenId) throw new Error('JCB_TOKEN_ID is missing');
  if (!aesSecret) throw new Error('JCB_AES_SECRET is missing');

  const loginB64 = encodeURIComponent(Buffer.from(loginId).toString('base64'));
  const innerQuery =
    `/ReportingDashboard/getALLProfileDetails?dateFilter=Date&MachineGrpIDList=null` +
    `&value1=${dateString}&value2=${dateString}` +
    `&accountFilter=CustCode&accountIDList=${accountId}&assetID=null` +
    `&sessionID=${tokenId}&loginID=${loginB64}` +
    `&profileCodeList=null&projectId=null&siteId=null&premiumStatus=null&modelCodeList=null`;

  const encryptedKey = encodeURIComponent(
    CryptoJS.AES.encrypt(innerQuery, aesSecret).toString()
  );

  const res = await fetch(
    `https://customerui.jcblivelink.in/ServiceGateway/mdareport/route?key=${encryptedKey}`,
    {
      method: 'GET',
      headers: {
        accept: 'application/json, text/plain, */*',
        tokenid: tokenId,
        Origin: 'https://customerui.jcblivelink.in',
        Referer: 'https://customerui.jcblivelink.in/datainsight',
      },
    }
  );

  if (!res.ok) {
    throw new Error(`DataInsight API Error: ${res.status} ${res.statusText}`);
  }

  const text = await res.text();
  if (!text || text === 'Invalid loginId') {
    throw new Error(`DataInsight API returned: ${text || 'empty response'}`);
  }

  const parsed = JSON.parse(text);
  const row = Array.isArray(parsed) ? parsed[0] : null;
  if (!row) return null;

  const { error } = await supabase
    .from('machine_daily_insights')
    .upsert(
      {
        machine_id: serialNumber,
        date: dateString,
        operating_hours: Number(row.EngineOnTime) || 0,
        working_hours: Number(row.WorkingTime) || 0,
        idle_hours: Number(row.IdleTime) || 0,
        engine_off_hours: Number(row.EngineOffTime) || 0,
        working_perct: Number(row.WorkingTimePerct) || 0,
        idle_perct: Number(row.IdleTimePerct) || 0,
        fuel_used_liters: Number(row.FuelUsedInWorking) || 0,
        avg_fuel_consumption: Number(row.AvgFuelConsumption) || 0,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'machine_id,date' }
    );

  if (error) {
    throw new Error(`Supabase Insights Upsert Error: ${error.message}`);
  }

  return {
    date: dateString,
    operatingHours: Number(row.EngineOnTime) || 0,
    workingHours: Number(row.WorkingTime) || 0,
    idleHours: Number(row.IdleTime) || 0,
    fuelUsedLiters: Number(row.FuelUsedInWorking) || 0,
  };
}

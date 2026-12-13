import crypto from 'node:crypto';
import https from 'node:https';
import { createClient } from '@supabase/supabase-js';
import { authenticateRequest, getAdminSupabase, getSupabaseEnv } from '../lib/supabaseServer.js';
import {
  isFutureRtnPrd,
  isValidGstin,
  mergeSetCookies,
  normalizeGstin,
  normalizeInvoiceRecord,
  normalizeSupplierRecord,
  parseRtnPrd,
  serializeCookieJar,
  sortInvoicesChronologically,
  summarizeSuppliersWithInvoices,
} from '../src/utils/gstr2aHelpers.js';

const GST_SERVICES_BASE = 'https://services.gst.gov.in/services';
const GST_RETURNS_BASE = 'https://return.gst.gov.in/returns/auth';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const SESSION_TTL_MS = 30 * 60 * 1000;
const gstAgent = new https.Agent({ keepAlive: true, maxSockets: 6 });

function getDbClient(req) {
  const { url, anonKey, serviceKey } = getSupabaseEnv();
  if (serviceKey) {
    return getAdminSupabase();
  }
  const authHeader = req.headers?.authorization;
  return createClient(url, anonKey, {
    global: {
      headers: authHeader ? { Authorization: authHeader } : {},
    },
  });
}

function getSessionSecretKey() {
  const raw =
    process.env.GST_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    'openlivelink-gst-dev-secret';
  return crypto.createHash('sha256').update(String(raw)).digest();
}

function sealSessionToken(jar) {
  const key = getSessionSecretKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const payload = JSON.stringify({
    cookies: jar,
    exp: Date.now() + SESSION_TTL_MS,
  });
  const encrypted = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64url');
}

function unsealSessionToken(token) {
  if (!token || typeof token !== 'string') {
    throw new Error('Missing GST session token. Please reload CAPTCHA and log in again.');
  }
  try {
    const buf = Buffer.from(token, 'base64url');
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const ciphertext = buf.subarray(28);
    const key = getSessionSecretKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decoded = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(decoded);
    if (!parsed?.exp || Date.now() > parsed.exp) {
      throw new Error('expired');
    }
    return parsed.cookies || {};
  } catch (err) {
    const msg =
      err.message === 'expired'
        ? 'GST session token expired. Please refresh CAPTCHA and log in again.'
        : 'Invalid GST session token. Please refresh CAPTCHA and log in again.';
    throw new Error(msg);
  }
}

function extractSetCookieHeaders(headers) {
  const raw = headers?.['set-cookie'];
  if (!raw) return [];
  return Array.isArray(raw) ? raw : [raw];
}

function httpsRequest(url, { method = 'GET', headers = {}, body = undefined, timeoutMs = 20000 } = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const reqHeaders = { ...headers };
    let payloadBuffer = null;
    if (body !== undefined && body !== null) {
      payloadBuffer = Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8');
      if (!reqHeaders['Content-Length'] && !reqHeaders['content-length']) {
        reqHeaders['Content-Length'] = String(payloadBuffer.length);
      }
    }

    const req = https.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || 443,
        path: `${parsed.pathname}${parsed.search}`,
        method,
        headers: reqHeaders,
        agent: gstAgent,
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const buffer = Buffer.concat(chunks);
          const status = res.statusCode || 0;
          resolve({
            status,
            ok: status >= 200 && status < 300,
            headers: res.headers,
            buffer,
            text: () => buffer.toString('utf8'),
          });
        });
      }
    );

    req.on('timeout', () => {
      req.destroy(new Error(`GST request timed out after ${timeoutMs}ms`));
    });
    req.on('error', (err) => {
      reject(new Error(`GST connection error (${err.code || 'NETWORK'}): ${err.message}`));
    });

    if (payloadBuffer) {
      req.write(payloadBuffer);
    }
    req.end();
  });
}

async function gstFetch(url, { method = 'GET', jar = {}, headers = {}, body = undefined } = {}) {
  const cookieHeader = serializeCookieJar(jar);
  const reqOpts = {
    method,
    headers: {
      'User-Agent': USER_AGENT,
      'Accept-Language': 'en-US,en;q=0.9',
      ...(cookieHeader ? { Cookie: cookieHeader } : {}),
      ...headers,
    },
    body,
  };

  let response;
  try {
    response = await httpsRequest(url, reqOpts);
  } catch (err) {
    if (method === 'GET' && /ECONNRESET|ETIMEDOUT|timed out/i.test(err.message)) {
      response = await httpsRequest(url, reqOpts);
    } else {
      throw err;
    }
  }

  const updatedJar = mergeSetCookies(jar, extractSetCookieHeaders(response.headers));
  return { response, jar: updatedJar };
}

async function fetchAllRows(buildRangeQuery, pageSize = 1000) {
  const rows = [];
  let offset = 0;
  while (true) {
    const { data, error } = await buildRangeQuery(offset, offset + pageSize - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < pageSize) break;
    offset += pageSize;
  }
  return rows;
}

async function gstFetchJson(url, { jar, referer }) {
  const { response, jar: nextJar } = await gstFetch(url, {
    method: 'GET',
    jar,
    headers: {
      Accept: 'application/json, text/plain, */*',
      Referer: referer,
    },
  });

  const text = response.text();
  const contentType = String(response.headers['content-type'] || '');

  if (response.status === 401 || response.status === 403) {
    throw new Error(
      `GST portal rejected the request (HTTP ${response.status}). Your GST session may have expired — please log in again.`
    );
  }
  if (!response.ok) {
    throw new Error(`GST portal returned HTTP ${response.status} for ${url}`);
  }
  if (!contentType.includes('json') && text.trim().startsWith('<')) {
    throw new Error(
      'GST portal returned a web/login page instead of JSON. Your GST session expired — please log in again.'
    );
  }

  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new Error(`Unexpected non-JSON response from GST portal (${url})`);
  }

  return { data, jar: nextJar };
}

async function handleCaptcha(res) {
  let jar = {};
  const loginPage = await gstFetch(`${GST_SERVICES_BASE}/login`, {
    method: 'GET',
    jar,
    headers: {
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    },
  });
  jar = loginPage.jar;

  const rnd = Math.random().toFixed(16);
  const captchaRes = await gstFetch(`${GST_SERVICES_BASE}/captcha?rnd=${rnd}`, {
    method: 'GET',
    jar,
    headers: {
      Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
      Referer: `${GST_SERVICES_BASE}/login`,
    },
  });
  jar = captchaRes.jar;

  const contentType = String(captchaRes.response.headers['content-type'] || '');
  if (!captchaRes.response.ok || !contentType.startsWith('image/')) {
    return res.status(502).json({
      error: 'Could not load CAPTCHA image from GST portal. Please try refreshing.',
    });
  }

  const captchaImageDataUrl = `data:${contentType};base64,${captchaRes.response.buffer.toString('base64')}`;
  const sessionToken = sealSessionToken(jar);

  return res.status(200).json({ captchaImageDataUrl, sessionToken });
}

async function handleLogin(req, res) {
  const { sessionToken, username, password, captcha } = req.body || {};
  if (!username || !password || !captcha) {
    return res.status(400).json({ error: 'Username, password, and CAPTCHA are required.' });
  }

  let jar = unsealSessionToken(sessionToken);

  const authCall = await gstFetch(`${GST_SERVICES_BASE}/authenticate`, {
    method: 'POST',
    jar,
    headers: {
      Accept: 'application/json, text/plain, */*',
      'Content-Type': 'application/json;charset=UTF-8',
      Referer: `${GST_SERVICES_BASE}/login`,
      Origin: 'https://services.gst.gov.in',
    },
    body: JSON.stringify({
      username: String(username).trim(),
      type: 'username',
      password: String(password),
      captcha: String(captcha).trim(),
    }),
  });
  jar = authCall.jar;

  const rawText = authCall.response.text();
  let authData = null;
  try {
    authData = rawText ? JSON.parse(rawText) : null;
  } catch {
    authData = null;
  }

  const isSuccess =
    authCall.response.ok &&
    authData &&
    !authData.errorCode &&
    (authData.message === 'auth' || Boolean(jar.AuthToken));

  if (!isSuccess) {
    const gstMsg =
      authData?.message && authData.message !== 'auth'
        ? authData.message
        : authData?.error || `GST login failed (HTTP ${authCall.response.status}). Check credentials and CAPTCHA.`;
    return res.status(401).json({ error: gstMsg });
  }

  // Warm up return.gst.gov.in cookies if issued
  try {
    const dashCall = await gstFetch(`${GST_RETURNS_BASE}/dashboard`, {
      method: 'GET',
      jar,
      headers: {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        Referer: 'https://services.gst.gov.in/',
      },
    });
    jar = dashCall.jar;
  } catch {
    // Non-fatal; proceed with AuthToken cookies
  }

  return res.status(200).json({
    authenticated: true,
    sessionToken: sealSessionToken(jar),
  });
}

async function fetchSuppliersInvoicesBatched(rtnPrd, suppliers, initialJar) {
  let jar = { ...initialJar };
  const invoices = [];
  const batchSize = 3;
  const activeSuppliers = suppliers.filter((s) => Number(s.invoice_count ?? 1) > 0);

  for (let i = 0; i < activeSuppliers.length; i += batchSize) {
    const batch = activeSuppliers.slice(i, i + batchSize);
    const results = await Promise.all(
      batch.map((sup) =>
        gstFetchJson(
          `${GST_RETURNS_BASE}/api/gstr2a/b2b?rtn_prd=${encodeURIComponent(rtnPrd)}&ctin=${encodeURIComponent(sup.ctin)}`,
          {
            jar,
            referer: `${GST_RETURNS_BASE}/gstr2/preview/b2bcountersupplier`,
          }
        )
      )
    );

    for (const r of results) {
      jar = { ...jar, ...r.jar };
      const b2bList = Array.isArray(r.data?.b2b) ? r.data.b2b : [];
      for (const entry of b2bList) {
        const entryCtin = String(entry?.ctin || '').trim();
        const invList = Array.isArray(entry?.inv) ? entry.inv : [];
        for (const inv of invList) {
          invoices.push({ entryCtin, inv });
        }
      }
    }
  }

  return { invoices, jar };
}

async function handleSync(req, res) {
  const { sessionToken, rtnPrds, expectedGstin: rawExpectedGstin } = req.body || {};
  const expectedGstin = rawExpectedGstin ? normalizeGstin(rawExpectedGstin) : null;

  if (!Array.isArray(rtnPrds) || rtnPrds.length === 0 || rtnPrds.length > 12) {
    return res.status(400).json({ error: 'Provide between 1 and 12 return periods (MMYYYY).' });
  }

  const normalizedPrds = rtnPrds.map((p) => String(p || '').trim()).filter(Boolean);
  for (const prd of normalizedPrds) {
    if (!parseRtnPrd(prd)) {
      return res.status(400).json({ error: `Invalid return period format: ${prd}` });
    }
    if (isFutureRtnPrd(prd)) {
      return res.status(400).json({ error: `Cannot sync upcoming future return period: ${prd}` });
    }
  }

  let jar = unsealSessionToken(sessionToken);

  const supabase = getDbClient(req);
  const syncedSummaries = [];

  for (const rtnPrd of normalizedPrds) {
    const parsedPrd = parseRtnPrd(rtnPrd);
    const syncedAt = new Date().toISOString();

    const formRes = await gstFetchJson(
      `${GST_RETURNS_BASE}/api/formdetails?rtn_prd=${encodeURIComponent(rtnPrd)}&rtn_typ=GSTR2A`,
      {
        jar,
        referer: `${GST_RETURNS_BASE}/gstr2/preview`,
      }
    );
    jar = formRes.jar;

    const taxpayerGstin = normalizeGstin(formRes.data?.data?.gstin);
    if (!taxpayerGstin) {
      throw new Error(
        `Could not read taxpayer GSTIN for ${rtnPrd}. Your GST session may have expired — please log in again.`
      );
    }
    if (expectedGstin && taxpayerGstin !== expectedGstin) {
      return res.status(400).json({
        error: `Logged-in GST account (${taxpayerGstin}) does not match selected business profile (${expectedGstin}). Please log in with that business's GST credentials.`,
      });
    }

    const fy = String(formRes.data?.data?.fy || parsedPrd.fy).trim();
    const monthLabel = String(formRes.data?.data?.fm || parsedPrd.monthLabel).trim();

    const ctinRes = await gstFetchJson(
      `${GST_RETURNS_BASE}/api/gstr2a/ctin?rtn_prd=${encodeURIComponent(rtnPrd)}&section_name=B2B`,
      {
        jar,
        referer: `${GST_RETURNS_BASE}/gstr2/preview/b2bcounterpreview`,
      }
    );
    jar = ctinRes.jar;

    const cptyRaw = Array.isArray(ctinRes.data?.cpty) ? ctinRes.data.cpty : [];
    const supplierRows = cptyRaw
      .map((item) => normalizeSupplierRecord(item, { taxpayerGstin, fy, rtnPrd, syncedAt }))
      .filter((s) => Boolean(s.ctin));

    const { invoices: rawInvoices, jar: nextJar } = await fetchSuppliersInvoicesBatched(
      rtnPrd,
      supplierRows,
      jar
    );
    jar = nextJar;

    // Deduplicate by (ctin, inum, inv_typ) so batch upsert never hits same-key conflicts
    const invoiceMap = new Map();
    for (const { entryCtin, inv } of rawInvoices) {
      const row = normalizeInvoiceRecord(inv, {
        taxpayerGstin,
        fy,
        rtnPrd,
        ctin: entryCtin,
        syncedAt,
      });
      if (!row.ctin || !row.inum) continue;
      invoiceMap.set(`${row.ctin}::${row.inum}::${row.inv_typ}`, row);
    }
    const invoiceRows = Array.from(invoiceMap.values());

    // Upsert new data first so transient failures never wipe existing records, then prune stale rows
    if (supplierRows.length > 0) {
      const { error: supErr } = await supabase
        .from('gst_gstr2a_suppliers')
        .upsert(supplierRows, { onConflict: 'taxpayer_gstin,rtn_prd,ctin' });
      if (supErr) throw supErr;
    }

    if (invoiceRows.length > 0) {
      const chunkSize = 500;
      for (let i = 0; i < invoiceRows.length; i += chunkSize) {
        const chunk = invoiceRows.slice(i, i + chunkSize);
        const { error: invErr } = await supabase
          .from('gst_gstr2a_invoices')
          .upsert(chunk, { onConflict: 'taxpayer_gstin,rtn_prd,ctin,inum,inv_typ' });
        if (invErr) throw invErr;
      }
    }

    const activeCtins = new Set(supplierRows.map((s) => s.ctin));
    const existingSuppliers = await fetchAllRows((from, to) =>
      supabase
        .from('gst_gstr2a_suppliers')
        .select('id, ctin')
        .eq('taxpayer_gstin', taxpayerGstin)
        .eq('rtn_prd', rtnPrd)
        .range(from, to)
    );
    const staleSupplierIds = existingSuppliers.filter((s) => !activeCtins.has(s.ctin)).map((s) => s.id);
    for (let i = 0; i < staleSupplierIds.length; i += 200) {
      const { error: pruneSupErr } = await supabase
        .from('gst_gstr2a_suppliers')
        .delete()
        .in('id', staleSupplierIds.slice(i, i + 200));
      if (pruneSupErr) throw pruneSupErr;
    }

    const existingInvoices = await fetchAllRows((from, to) =>
      supabase
        .from('gst_gstr2a_invoices')
        .select('id, ctin, inum, inv_typ')
        .eq('taxpayer_gstin', taxpayerGstin)
        .eq('rtn_prd', rtnPrd)
        .range(from, to)
    );
    const staleInvoiceIds = existingInvoices
      .filter((inv) => !invoiceMap.has(`${inv.ctin}::${inv.inum}::${inv.inv_typ}`))
      .map((inv) => inv.id);
    for (let i = 0; i < staleInvoiceIds.length; i += 200) {
      const { error: pruneInvErr } = await supabase
        .from('gst_gstr2a_invoices')
        .delete()
        .in('id', staleInvoiceIds.slice(i, i + 200));
      if (pruneInvErr) throw pruneInvErr;
    }

    const totalInvoiceCount = Number(ctinRes.data?.rc ?? invoiceRows.length);
    const { error: periodErr } = await supabase.from('gst_gstr2a_periods').upsert(
      {
        taxpayer_gstin: taxpayerGstin,
        fy,
        rtn_prd: rtnPrd,
        month_label: monthLabel,
        supplier_count: supplierRows.length,
        invoice_count: totalInvoiceCount,
        synced_at: syncedAt,
      },
      { onConflict: 'taxpayer_gstin,rtn_prd' }
    );
    if (periodErr) throw periodErr;

    syncedSummaries.push({
      taxpayerGstin,
      fy,
      rtnPrd,
      monthLabel,
      supplierCount: supplierRows.length,
      invoiceCount: invoiceRows.length,
    });
  }

  return res.status(200).json({
    synced: syncedSummaries,
    sessionToken: sealSessionToken(jar),
  });
}

async function fetchProfilesList(supabase) {
  const { data, error } = await supabase
    .from('gst_profiles')
    .select('*')
    .order('is_default', { ascending: false })
    .order('business_name', { ascending: true });

  if (error) {
    if (error.code === '42P01' || /gst_profiles/i.test(error.message || '')) {
      throw new Error(
        'Table gst_profiles does not exist yet. Please run the updated database/gstr2a_schema.sql in Supabase SQL Editor.'
      );
    }
    throw error;
  }
  return data || [];
}

async function handleGetProfiles(req, res) {
  const supabase = getDbClient(req);
  let profiles = await fetchProfilesList(supabase);

  // Auto-seed profiles from any previously synced taxpayer_gstin if gst_profiles is empty
  if (profiles.length === 0) {
    const { data: periodRows, error: perErr } = await supabase
      .from('gst_gstr2a_periods')
      .select('taxpayer_gstin')
      .order('synced_at', { ascending: false });

    if (!perErr && periodRows && periodRows.length > 0) {
      const uniqueGstins = Array.from(
        new Set(periodRows.map((r) => normalizeGstin(r.taxpayer_gstin)).filter(Boolean))
      );
      if (uniqueGstins.length > 0) {
        const seeds = uniqueGstins.map((gstin, idx) => ({
          business_name: uniqueGstins.length === 1 ? 'Primary Business' : `Business ${idx + 1}`,
          gstin,
          gst_username: '',
          is_default: idx === 0,
        }));
        const { error: seedErr } = await supabase
          .from('gst_profiles')
          .upsert(seeds, { onConflict: 'gstin' });
        if (!seedErr) {
          profiles = await fetchProfilesList(supabase);
        }
      }
    }
  }

  return res.status(200).json({ profiles });
}

async function handleSaveProfile(req, res) {
  const { id, businessName, gstin: rawGstin, gstUsername, isDefault } = req.body || {};
  const cleanName = String(businessName || '').trim();
  const cleanGstin = normalizeGstin(rawGstin);
  const cleanUsername = String(gstUsername || '').trim();

  if (!cleanName) {
    return res.status(400).json({ error: 'Business Name is required.' });
  }
  if (!isValidGstin(cleanGstin)) {
    return res.status(400).json({ error: 'Enter a valid 15-character GSTIN (e.g. 09ACEFS9894G3ZA).' });
  }

  const supabase = getDbClient(req);
  const existing = await fetchProfilesList(supabase);
  const shouldBeDefault = Boolean(isDefault) || existing.length === 0;

  if (shouldBeDefault) {
    const { error: resetErr } = await supabase
      .from('gst_profiles')
      .update({ is_default: false })
      .neq('gstin', cleanGstin);
    if (resetErr) throw resetErr;
  }

  const nowIso = new Date().toISOString();
  let savedProfile;

  if (id) {
    const { data, error } = await supabase
      .from('gst_profiles')
      .update({
        business_name: cleanName,
        gstin: cleanGstin,
        gst_username: cleanUsername,
        is_default: shouldBeDefault,
        updated_at: nowIso,
      })
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    savedProfile = data;
  } else {
    const { data, error } = await supabase
      .from('gst_profiles')
      .upsert(
        {
          business_name: cleanName,
          gstin: cleanGstin,
          gst_username: cleanUsername,
          is_default: shouldBeDefault,
          updated_at: nowIso,
        },
        { onConflict: 'gstin' }
      )
      .select()
      .single();
    if (error) throw error;
    savedProfile = data;
  }

  const profiles = await fetchProfilesList(supabase);
  return res.status(200).json({ profile: savedProfile, profiles });
}

async function handleDeleteProfile(req, res) {
  const { id } = req.body || {};
  if (!id) {
    return res.status(400).json({ error: 'Profile id is required.' });
  }
  const supabase = getDbClient(req);
  const { error } = await supabase.from('gst_profiles').delete().eq('id', id);
  if (error) throw error;

  let profiles = await fetchProfilesList(supabase);
  if (profiles.length > 0 && !profiles.some((p) => p.is_default)) {
    const { error: defErr } = await supabase
      .from('gst_profiles')
      .update({ is_default: true })
      .eq('id', profiles[0].id);
    if (!defErr) {
      profiles = await fetchProfilesList(supabase);
    }
  }

  return res.status(200).json({ profiles });
}

async function handleGetPeriods(req, res) {
  const supabase = getDbClient(req);
  const fy = req.query?.fy ? String(req.query.fy).trim() : null;
  const taxpayerGstin = req.query?.taxpayer_gstin
    ? normalizeGstin(req.query.taxpayer_gstin)
    : null;

  let query = supabase
    .from('gst_gstr2a_periods')
    .select('*')
    .order('synced_at', { ascending: false });

  if (fy) {
    query = query.eq('fy', fy);
  }
  if (taxpayerGstin) {
    query = query.eq('taxpayer_gstin', taxpayerGstin);
  }

  const { data, error } = await query;
  if (error) throw error;
  const validPeriods = (data || []).filter((p) => !isFutureRtnPrd(p.rtn_prd));
  return res.status(200).json({ periods: validPeriods });
}

async function handleGetSuppliers(req, res) {
  const rtnPrd = String(req.query?.rtn_prd || '').trim();
  const requestedGstin = req.query?.taxpayer_gstin
    ? normalizeGstin(req.query.taxpayer_gstin)
    : null;
  if (!rtnPrd || !parseRtnPrd(rtnPrd)) {
    return res.status(400).json({ error: 'Valid rtn_prd (MMYYYY) query parameter is required.' });
  }

  const supabase = getDbClient(req);
  let periodQuery = supabase
    .from('gst_gstr2a_periods')
    .select('*')
    .eq('rtn_prd', rtnPrd)
    .order('synced_at', { ascending: false })
    .limit(1);
  if (requestedGstin) {
    periodQuery = periodQuery.eq('taxpayer_gstin', requestedGstin);
  }

  const { data: periodRows, error: periodErr } = await periodQuery;
  if (periodErr) throw periodErr;

  const period = periodRows?.[0] || null;
  const gstinFilter = requestedGstin || period?.taxpayer_gstin || null;

  const [supplierRows, invoiceRows] = await Promise.all([
    fetchAllRows((from, to) => {
      let q = supabase
        .from('gst_gstr2a_suppliers')
        .select('*')
        .eq('rtn_prd', rtnPrd)
        .order('cname', { ascending: true })
        .range(from, to);
      if (gstinFilter) q = q.eq('taxpayer_gstin', gstinFilter);
      return q;
    }),
    fetchAllRows((from, to) => {
      let q = supabase
        .from('gst_gstr2a_invoices')
        .select('ctin, val, txval, iamt, camt, samt, csamt')
        .eq('rtn_prd', rtnPrd)
        .range(from, to);
      if (gstinFilter) q = q.eq('taxpayer_gstin', gstinFilter);
      return q;
    }),
  ]);

  const { suppliers, totals } = summarizeSuppliersWithInvoices(supplierRows, invoiceRows);
  return res.status(200).json({ period, suppliers, totals });
}

async function handleGetInvoices(req, res) {
  const rtnPrd = String(req.query?.rtn_prd || '').trim();
  const ctin = String(req.query?.ctin || '').trim();
  const taxpayerGstin = req.query?.taxpayer_gstin ? String(req.query.taxpayer_gstin).trim() : null;
  if (!rtnPrd || !parseRtnPrd(rtnPrd) || !ctin) {
    return res.status(400).json({ error: 'Both rtn_prd and ctin query parameters are required.' });
  }

  const supabase = getDbClient(req);
  let supQuery = supabase
    .from('gst_gstr2a_suppliers')
    .select('*')
    .eq('rtn_prd', rtnPrd)
    .eq('ctin', ctin)
    .limit(1);
  if (taxpayerGstin) supQuery = supQuery.eq('taxpayer_gstin', taxpayerGstin);

  const [supRes, invRows] = await Promise.all([
    supQuery,
    fetchAllRows((from, to) => {
      let q = supabase
        .from('gst_gstr2a_invoices')
        .select('*')
        .eq('rtn_prd', rtnPrd)
        .eq('ctin', ctin)
        .range(from, to);
      if (taxpayerGstin) q = q.eq('taxpayer_gstin', taxpayerGstin);
      return q;
    }),
  ]);

  if (supRes.error) throw supRes.error;

  return res.status(200).json({
    supplier: supRes.data?.[0] || null,
    invoices: sortInvoicesChronologically(invRows),
  });
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const auth = await authenticateRequest(req);
    if (auth.error) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const action = String(req.query?.action || req.body?.action || '').trim();

    if (req.method === 'GET') {
      if (action === 'captcha') return await handleCaptcha(res);
      if (action === 'profiles') return await handleGetProfiles(req, res);
      if (action === 'periods') return await handleGetPeriods(req, res);
      if (action === 'suppliers') return await handleGetSuppliers(req, res);
      if (action === 'invoices') return await handleGetInvoices(req, res);
      return res.status(400).json({ error: 'Unknown GET action' });
    }

    if (action === 'login') return await handleLogin(req, res);
    if (action === 'sync') return await handleSync(req, res);
    if (action === 'save_profile') return await handleSaveProfile(req, res);
    if (action === 'delete_profile') return await handleDeleteProfile(req, res);
    return res.status(400).json({ error: 'Unknown POST action' });
  } catch (err) {
    console.error('GST API Error:', err);
    return res.status(500).json({ error: err.message || 'Internal server error' });
  }
}

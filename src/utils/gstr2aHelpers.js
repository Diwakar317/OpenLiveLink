export const FY_MONTHS = [
  { monthNum: 4, monthLabel: 'April', shortLabel: 'Apr' },
  { monthNum: 5, monthLabel: 'May', shortLabel: 'May' },
  { monthNum: 6, monthLabel: 'June', shortLabel: 'Jun' },
  { monthNum: 7, monthLabel: 'July', shortLabel: 'Jul' },
  { monthNum: 8, monthLabel: 'August', shortLabel: 'Aug' },
  { monthNum: 9, monthLabel: 'September', shortLabel: 'Sep' },
  { monthNum: 10, monthLabel: 'October', shortLabel: 'Oct' },
  { monthNum: 11, monthLabel: 'November', shortLabel: 'Nov' },
  { monthNum: 12, monthLabel: 'December', shortLabel: 'Dec' },
  { monthNum: 1, monthLabel: 'January', shortLabel: 'Jan' },
  { monthNum: 2, monthLabel: 'February', shortLabel: 'Feb' },
  { monthNum: 3, monthLabel: 'March', shortLabel: 'Mar' },
];

export const GST_STATE_CODES = {
  '01': 'Jammu & Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '25': 'Daman & Diu',
  '26': 'Dadra & Nagar Haveli and Daman & Diu',
  '27': 'Maharashtra',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman & Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
  '97': 'Other Territory',
  '99': 'Centre Jurisdiction',
};

export function normalizeGstin(gstin) {
  return String(gstin || '').trim().toUpperCase();
}

export function isValidGstin(gstin) {
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(normalizeGstin(gstin));
}

/**
 * Format Indian Rupee amount with 2 decimal places for GST invoice values.
 */
export function formatGstCurrency(amount) {
  const num = Number(amount || 0);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(num) ? num : 0);
}

/**
 * Resolve GST Place of Supply state code (e.g. "09") to readable label.
 */
export function formatPlaceOfSupply(pos) {
  const code = String(pos || '').trim().padStart(2, '0');
  if (!code || code === '00') return '—';
  const stateName = GST_STATE_CODES[code];
  return stateName ? `${stateName} (${code})` : code;
}

/**
 * Build return period string (MMYYYY) for a financial year (e.g. "2026-27") and calendar month (1..12).
 */
export function buildRtnPrd(fy, monthNum) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(fy || '').trim());
  const mon = Number(monthNum);
  if (!match || !Number.isInteger(mon) || mon < 1 || mon > 12) {
    throw new Error(`Invalid financial year or month: ${fy} / ${monthNum}`);
  }
  const startYear = parseInt(match[1], 10);
  const calendarYear = mon >= 4 ? startYear : startYear + 1;
  return `${String(mon).padStart(2, '0')}${calendarYear}`;
}

/**
 * Parse return period string (MMYYYY) into financial year and month metadata.
 */
export function parseRtnPrd(rtnPrd) {
  const match = /^(\d{2})(\d{4})$/.exec(String(rtnPrd || '').trim());
  if (!match) return null;
  const monthNum = parseInt(match[1], 10);
  const year = parseInt(match[2], 10);
  if (monthNum < 1 || monthNum > 12) return null;
  const fyStart = monthNum >= 4 ? year : year - 1;
  const fy = `${fyStart}-${String((fyStart + 1) % 100).padStart(2, '0')}`;
  const meta = FY_MONTHS.find((m) => m.monthNum === monthNum);
  return {
    rtnPrd: `${match[1]}${match[2]}`,
    monthNum,
    year,
    fy,
    monthLabel: meta?.monthLabel || match[1],
    shortLabel: meta?.shortLabel || match[1],
  };
}

/**
 * Return ordered list of 12 months (April..March) for a given Financial Year string.
 */
export function getMonthsForFy(fy) {
  return FY_MONTHS.map((m) => ({
    ...m,
    fy,
    rtnPrd: buildRtnPrd(fy, m.monthNum),
  }));
}

/**
 * Return current year and month (1..12) in IST (Asia/Kolkata).
 */
export function getCurrentIstYearMonth(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);
  const year = parseInt(parts.find((p) => p.type === 'year')?.value || String(now.getFullYear()), 10);
  const monthNum = parseInt(
    parts.find((p) => p.type === 'month')?.value || String(now.getMonth() + 1),
    10
  );
  return { year, monthNum };
}

/**
 * Return true when rtnPrd (MMYYYY) is strictly after the current IST calendar month.
 */
export function isFutureRtnPrd(rtnPrd, now = new Date()) {
  const parsed = parseRtnPrd(rtnPrd);
  if (!parsed) return false;
  const current = getCurrentIstYearMonth(now);
  return (
    parsed.year > current.year ||
    (parsed.year === current.year && parsed.monthNum > current.monthNum)
  );
}

/**
 * Generate selectable Financial Year strings (newest first).
 */
export function getFinancialYearOptions(now = new Date(), count = 5) {
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const currentFyStart = month >= 4 ? year : year - 1;
  const options = [];
  for (let i = 0; i < count; i += 1) {
    const start = currentFyStart - i;
    options.push(`${start}-${String((start + 1) % 100).padStart(2, '0')}`);
  }
  return options;
}

/**
 * Return default FY and previous/current return period (defaults to previous completed month or current month).
 */
export function getDefaultFyAndPeriod(now = new Date()) {
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const rtnPrd = `${String(prevMonth).padStart(2, '0')}${prevYear}`;
  const parsed = parseRtnPrd(rtnPrd);
  return {
    fy: parsed.fy,
    rtnPrd,
  };
}

/**
 * Merge Set-Cookie header strings into an existing cookie jar object.
 */
export function mergeSetCookies(existingJar, setCookieHeaders) {
  const jar = { ...(existingJar || {}) };
  const list = Array.isArray(setCookieHeaders) ? setCookieHeaders : [];
  for (const header of list) {
    const firstSegment = String(header || '').split(';')[0];
    const idx = firstSegment.indexOf('=');
    if (idx <= 0) continue;
    const name = firstSegment.slice(0, idx).trim();
    const val = firstSegment.slice(idx + 1).trim();
    if (!name) continue;
    if (!val || val === 'deleted') {
      delete jar[name];
    } else {
      jar[name] = val;
    }
  }
  return jar;
}

/**
 * Serialize a cookie jar object into an HTTP Cookie header string.
 */
export function serializeCookieJar(jar) {
  return Object.entries(jar || {})
    .filter(([k, v]) => k && v !== undefined && v !== null)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

/**
 * Normalize one supplier entry from GST /api/gstr2a/ctin for Supabase storage.
 */
export function normalizeSupplierRecord(cptyItem, { taxpayerGstin, fy, rtnPrd, syncedAt }) {
  return {
    taxpayer_gstin: taxpayerGstin,
    fy,
    rtn_prd: rtnPrd,
    ctin: String(cptyItem?.stin || cptyItem?.ctin || '').trim(),
    cname: String(cptyItem?.cname || '').trim(),
    invoice_count: Number(cptyItem?.rc || 0),
    cfs: cptyItem?.cfs || null,
    filing_date_gstr1: cptyItem?.filingDateGstr1 || cptyItem?.fldtr1 || null,
    filing_period_gstr1: cptyItem?.filingPeriodGstr1 || cptyItem?.flprdr1 || null,
    gstr3b_status: cptyItem?.gstr3BStatus || cptyItem?.cfs3b || null,
    synced_at: syncedAt,
  };
}

/**
 * Normalize one invoice entry from GST /api/gstr2a/b2b for Supabase storage.
 */
export function normalizeInvoiceRecord(invItem, { taxpayerGstin, fy, rtnPrd, ctin, syncedAt }) {
  return {
    taxpayer_gstin: taxpayerGstin,
    fy,
    rtn_prd: rtnPrd,
    ctin: String(ctin || '').trim(),
    inum: String(invItem?.inum || '').trim(),
    idt: invItem?.idt || null,
    inv_typ: String(invItem?.inv_typ || 'R').trim(),
    pos: invItem?.pos ? String(invItem.pos).trim() : null,
    rchrg: invItem?.rchrg || null,
    val: Number(invItem?.val || 0),
    txval: Number(invItem?.txval || 0),
    iamt: Number(invItem?.iamt || 0),
    camt: Number(invItem?.camt || 0),
    samt: Number(invItem?.samt || 0),
    csamt: Number(invItem?.csamt || 0),
    chksum: invItem?.chksum || null,
    items: Array.isArray(invItem?.itms) ? invItem.itms : [],
    synced_at: syncedAt,
  };
}

/**
 * Aggregate invoice totals onto each supplier row and compute period-wide KPI totals.
 */
export function summarizeSuppliersWithInvoices(suppliers, invoices) {
  const byCtin = new Map();

  for (const inv of invoices || []) {
    const ctin = inv.ctin;
    if (!byCtin.has(ctin)) {
      byCtin.set(ctin, {
        synced_invoice_count: 0,
        total_val: 0,
        total_txval: 0,
        total_iamt: 0,
        total_camt: 0,
        total_samt: 0,
        total_csamt: 0,
        total_tax: 0,
      });
    }
    const agg = byCtin.get(ctin);
    const val = Number(inv.val || 0);
    const txval = Number(inv.txval || 0);
    const iamt = Number(inv.iamt || 0);
    const camt = Number(inv.camt || 0);
    const samt = Number(inv.samt || 0);
    const csamt = Number(inv.csamt || 0);

    agg.synced_invoice_count += 1;
    agg.total_val += val;
    agg.total_txval += txval;
    agg.total_iamt += iamt;
    agg.total_camt += camt;
    agg.total_samt += samt;
    agg.total_csamt += csamt;
    agg.total_tax += iamt + camt + samt + csamt;
  }

  const enrichedSuppliers = (suppliers || []).map((sup) => {
    const agg = byCtin.get(sup.ctin) || {
      synced_invoice_count: 0,
      total_val: 0,
      total_txval: 0,
      total_iamt: 0,
      total_camt: 0,
      total_samt: 0,
      total_csamt: 0,
      total_tax: 0,
    };
    return {
      ...sup,
      ...agg,
    };
  });

  const totals = enrichedSuppliers.reduce(
    (acc, sup) => {
      acc.supplierCount += 1;
      acc.invoiceCount += Number(sup.invoice_count || sup.synced_invoice_count || 0);
      acc.totalVal += sup.total_val;
      acc.totalTxval += sup.total_txval;
      acc.totalIamt += sup.total_iamt;
      acc.totalCamt += sup.total_camt;
      acc.totalSamt += sup.total_samt;
      acc.totalCsamt += sup.total_csamt;
      acc.totalTax += sup.total_tax;
      return acc;
    },
    {
      supplierCount: 0,
      invoiceCount: 0,
      totalVal: 0,
      totalTxval: 0,
      totalIamt: 0,
      totalCamt: 0,
      totalSamt: 0,
      totalCsamt: 0,
      totalTax: 0,
    }
  );

  return { suppliers: enrichedSuppliers, totals };
}

/**
 * Parse GST DD-MM-YYYY date string to a numeric UTC timestamp for sorting.
 */
export function parseGstDateMs(idt) {
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(String(idt || '').trim());
  if (!match) return Number.MAX_SAFE_INTEGER;
  const day = parseInt(match[1], 10);
  const mon = parseInt(match[2], 10);
  const year = parseInt(match[3], 10);
  return Date.UTC(year, mon - 1, day);
}

/**
 * Sort invoices chronologically by DD-MM-YYYY date, then naturally by invoice number.
 */
export function sortInvoicesChronologically(invoices) {
  return [...(invoices || [])].sort((a, b) => {
    const diff = parseGstDateMs(a?.idt) - parseGstDateMs(b?.idt);
    if (diff !== 0) return diff;
    return String(a?.inum || '').localeCompare(String(b?.inum || ''), undefined, {
      numeric: true,
      sensitivity: 'base',
    });
  });
}

import test from 'node:test';
import assert from 'node:assert/strict';
import gstHandler from '../api/gst.js';
import {
  buildRtnPrd,
  formatPlaceOfSupply,
  getFinancialYearOptions,
  getMonthsForFy,
  isFutureRtnPrd,
  isValidGstin,
  mergeSetCookies,
  normalizeGstin,
  normalizeInvoiceRecord,
  normalizeSupplierRecord,
  parseGstDateMs,
  parseRtnPrd,
  serializeCookieJar,
  sortInvoicesChronologically,
  summarizeSuppliersWithInvoices,
} from '../src/utils/gstr2aHelpers.js';

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
  };
}

test('buildRtnPrd and parseRtnPrd map Indian Financial Year months accurately', () => {
  assert.equal(buildRtnPrd('2026-27', 4), '042026');
  assert.equal(buildRtnPrd('2026-27', 11), '112026');
  assert.equal(buildRtnPrd('2026-27', 1), '012027');
  assert.equal(buildRtnPrd('2026-27', 3), '032027');

  assert.deepEqual(parseRtnPrd('112026'), {
    rtnPrd: '112026',
    monthNum: 11,
    year: 2026,
    fy: '2026-27',
    monthLabel: 'November',
    shortLabel: 'Nov',
  });
  assert.deepEqual(parseRtnPrd('022027'), {
    rtnPrd: '022027',
    monthNum: 2,
    year: 2027,
    fy: '2026-27',
    monthLabel: 'February',
    shortLabel: 'Feb',
  });
  assert.equal(parseRtnPrd('132026'), null);

  const months = getMonthsForFy('2026-27');
  assert.equal(months.length, 12);
  assert.equal(months[0].rtnPrd, '042026');
  assert.equal(months[11].rtnPrd, '032027');

  const fyOpts = getFinancialYearOptions(new Date('2026-12-13T00:00:00Z'), 3);
  assert.deepEqual(fyOpts, ['2026-27', '2025-26', '2024-25']);

  const refNow = new Date('2026-12-13T12:00:00+05:30');
  assert.equal(isFutureRtnPrd('112026', refNow), false);
  assert.equal(isFutureRtnPrd('122026', refNow), false);
  assert.equal(isFutureRtnPrd('012027', refNow), true);
  assert.equal(isFutureRtnPrd('032027', refNow), true);
});

test('formatPlaceOfSupply maps state codes cleanly', () => {
  assert.equal(formatPlaceOfSupply('09'), 'Uttar Pradesh (09)');
  assert.equal(formatPlaceOfSupply('7'), 'Delhi (07)');
  assert.equal(formatPlaceOfSupply(''), '—');
});

test('cookie helpers merge Set-Cookie headers and serialize cookie jars', () => {
  const jar = { gst_ui_lang: 'en', AuthToken: 'abc123' };
  const merged = mergeSetCookies(jar, [
    'AuthToken=xyz789; Path=/; HttpOnly',
    'EntityRefId=T090001785649; Path=/',
    'OldCookie=deleted; Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ]);
  assert.deepEqual(merged, {
    gst_ui_lang: 'en',
    AuthToken: 'xyz789',
    EntityRefId: 'T090001785649',
  });
  assert.equal(serializeCookieJar(merged), 'gst_ui_lang=en; AuthToken=xyz789; EntityRefId=T090001785649');
});

test('normalizeSupplierRecord, normalizeInvoiceRecord, and summarizeSuppliersWithInvoices work on GST payloads', () => {
  const sup = normalizeSupplierRecord(
    {
      stin: '09BUVPK0213K1ZC',
      cfs: 'Y',
      rc: 2,
      cname: 'M/S SHRI BALAJI HARDWARE & PAINT STORE',
      gstr3BStatus: 'N',
      filingDateGstr1: '13-Dec-26',
      filingPeriodGstr1: 'Nov-26',
    },
    {
      taxpayerGstin: '09ACEFS9894G3ZA',
      fy: '2026-27',
      rtnPrd: '112026',
      syncedAt: '2026-12-13T16:00:00.000Z',
    }
  );

  const inv1 = normalizeInvoiceRecord(
    {
      inum: '36',
      idt: '02-11-2026',
      inv_typ: 'R',
      pos: '09',
      rchrg: 'N',
      val: 44710,
      txval: 37890,
      iamt: 0,
      camt: 3410.1,
      samt: 3410.1,
      csamt: 0,
      chksum: 'chk36',
      itms: [{ num: 1800, itm_det: { rt: 18, txval: 37890, camt: 3410.1, samt: 3410.1 } }],
    },
    {
      taxpayerGstin: '09ACEFS9894G3ZA',
      fy: '2026-27',
      rtnPrd: '112026',
      ctin: '09BUVPK0213K1ZC',
      syncedAt: '2026-12-13T16:00:00.000Z',
    }
  );

  const inv2 = normalizeInvoiceRecord(
    {
      inum: '37',
      idt: '05-11-2026',
      inv_typ: 'R',
      pos: '09',
      rchrg: 'N',
      val: 44616,
      txval: 37810,
      iamt: 0,
      camt: 3402.9,
      samt: 3402.9,
      csamt: 0,
      chksum: 'chk37',
      itms: [{ num: 1800, itm_det: { rt: 18, txval: 37810, camt: 3402.9, samt: 3402.9 } }],
    },
    {
      taxpayerGstin: '09ACEFS9894G3ZA',
      fy: '2026-27',
      rtnPrd: '112026',
      ctin: '09BUVPK0213K1ZC',
      syncedAt: '2026-12-13T16:00:00.000Z',
    }
  );

  const { suppliers, totals } = summarizeSuppliersWithInvoices([sup], [inv1, inv2]);
  assert.equal(suppliers.length, 1);
  assert.equal(suppliers[0].total_val, 89326);
  assert.equal(suppliers[0].total_txval, 75700);
  assert.equal(Number(suppliers[0].total_tax.toFixed(2)), 13626);
  assert.equal(totals.supplierCount, 1);
  assert.equal(totals.invoiceCount, 2);
  assert.equal(totals.totalVal, 89326);
});

test('sortInvoicesChronologically sorts DD-MM-YYYY dates across months and breaks ties by invoice number', () => {
  const sorted = sortInvoicesChronologically([
    { inum: '40', idt: '16-11-2026' },
    { inum: '10', idt: '02-11-2026' },
    { inum: '2', idt: '02-11-2026' },
    { inum: '19', idt: '28-10-2026' },
  ]);
  assert.deepEqual(
    sorted.map((i) => `${i.idt}:${i.inum}`),
    ['28-10-2026:19', '02-11-2026:2', '02-11-2026:10', '16-11-2026:40']
  );
  assert.equal(parseGstDateMs('bad-date'), Number.MAX_SAFE_INTEGER);
});

test('normalizeGstin and isValidGstin validate 15-character GSTINs', () => {
  assert.equal(normalizeGstin(' 09acefs9894g3za '), '09ACEFS9894G3ZA');
  assert.equal(isValidGstin('09ACEFS9894G3ZA'), true);
  assert.equal(isValidGstin('09BUVPK0213K1ZC'), true);
  assert.equal(isValidGstin('09CZKPK2857E1Z3'), true);
  assert.equal(isValidGstin('12345'), false);
  assert.equal(isValidGstin('09ACEFS9894G3AA'), false);
});

test('gst handler enforces method whitelist and auth', async () => {
  const prevUrl = process.env.SUPABASE_URL;
  const prevKey = process.env.VITE_SUPABASE_ANON_KEY;
  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.VITE_SUPABASE_ANON_KEY = 'anon-key';

  try {
    const methodRes = createMockRes();
    await gstHandler({ method: 'DELETE', headers: {} }, methodRes);
    assert.equal(methodRes.statusCode, 405);

    const unauthRes = createMockRes();
    await gstHandler({ method: 'GET', headers: {}, query: { action: 'periods' } }, unauthRes);
    assert.equal(unauthRes.statusCode, 401);
  } finally {
    if (prevUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = prevUrl;
    if (prevKey === undefined) delete process.env.VITE_SUPABASE_ANON_KEY;
    else process.env.VITE_SUPABASE_ANON_KEY = prevKey;
  }
});

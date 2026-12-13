import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  Briefcase,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  IndianRupee,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import { PageHeader } from './ui/PageHeader';
import { StatCard } from './ui/StatCard';
import { StatusFeedback } from './ui/StatusFeedback';
import { Modal } from './ui/Modal';
import {
  deleteCachedValue,
  getCachedValue,
  parseJsonResponse,
  setCachedValue,
} from '../utils/queryCache';
import {
  formatGstCurrency,
  formatPlaceOfSupply,
  getDefaultFyAndPeriod,
  getFinancialYearOptions,
  getMonthsForFy,
  isFutureRtnPrd,
  parseRtnPrd,
} from '../utils/gstr2aHelpers';

const ACTIVE_GSTIN_STORAGE_KEY = 'openlivelink_gst_active_gstin';

async function authFetch(url, options = {}) {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) {
    throw new Error('Your session has expired. Please sign in again.');
  }
  return fetch(url, {
    ...options,
    headers: {
      ...options.headers,
      Authorization: `Bearer ${token}`,
    },
  });
}

function StatusPill({ value }) {
  const isYes = String(value || '').toUpperCase() === 'Y';
  return (
    <span
      className={`inline-flex items-center justify-center px-2 py-0.5 rounded-full text-xs font-bold border ${
        isYes
          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
          : 'bg-amber-50 text-amber-700 border-amber-200'
      }`}
    >
      {value || '—'}
    </span>
  );
}

function SortableTh({ label, sortKey, sortConfig, onSort, align = 'left' }) {
  const isActive = sortConfig.key === sortKey;
  const alignClass =
    align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left';
  return (
    <th className={`py-3 px-3 font-bold ${alignClass}`}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer uppercase"
      >
        {label}
        {isActive ? (
          sortConfig.direction === 'asc' ? (
            <ArrowUp className="w-3 h-3" aria-hidden="true" />
          ) : (
            <ArrowDown className="w-3 h-3" aria-hidden="true" />
          )
        ) : (
          <ArrowUpDown className="w-3 h-3 opacity-40" aria-hidden="true" />
        )}
      </button>
    </th>
  );
}

export default function Gstr2aDashboard() {
  const defaultPeriod = useMemo(() => getDefaultFyAndPeriod(), []);
  const fyOptions = useMemo(() => getFinancialYearOptions(), []);

  const [selectedFy, setSelectedFy] = useState(defaultPeriod.fy);
  const [selectedRtnPrd, setSelectedRtnPrd] = useState(defaultPeriod.rtnPrd);

  // Business Profiles state
  const [profiles, setProfiles] = useState([]);
  const [profilesReady, setProfilesReady] = useState(false);
  const [activeProfileGstin, setActiveProfileGstin] = useState(() => {
    try {
      return localStorage.getItem(ACTIVE_GSTIN_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [manageOpen, setManageOpen] = useState(false);
  const [editingProfileId, setEditingProfileId] = useState(null);
  const [profileNameInput, setProfileNameInput] = useState('');
  const [profileGstinInput, setProfileGstinInput] = useState('');
  const [profileUserInput, setProfileUserInput] = useState('');
  const [profileDefaultInput, setProfileDefaultInput] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileFormError, setProfileFormError] = useState(null);

  const [periods, setPeriods] = useState([]);
  const [activePeriod, setActivePeriod] = useState(null);
  const [suppliers, setSuppliers] = useState([]);
  const [totals, setTotals] = useState({
    supplierCount: 0,
    invoiceCount: 0,
    totalVal: 0,
    totalTxval: 0,
    totalTax: 0,
  });

  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortConfig, setSortConfig] = useState({ key: 'cname', direction: 'asc' });

  const periodFetchSeqRef = useRef(0);
  const invoiceFetchSeqRef = useRef(0);
  const activeMonthPillRef = useRef(null);

  // Drill-down supplier state
  const [selectedSupplier, setSelectedSupplier] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [loadingInvoices, setLoadingInvoices] = useState(false);
  const [invoicesError, setInvoicesError] = useState(null);
  const [expandedInum, setExpandedInum] = useState(null);

  // Sync Modal & GST session state
  const [syncOpen, setSyncOpen] = useState(false);
  const [gstSessionToken, setGstSessionToken] = useState('');
  const [gstAuthenticated, setGstAuthenticated] = useState(false);
  const [captchaImg, setCaptchaImg] = useState('');
  const [loadingCaptcha, setLoadingCaptcha] = useState(false);
  const [gstUsername, setGstUsername] = useState('');
  const [gstPassword, setGstPassword] = useState('');
  const [gstCaptcha, setGstCaptcha] = useState('');
  const [syncPrds, setSyncPrds] = useState([defaultPeriod.rtnPrd]);
  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState('');
  const [syncError, setSyncError] = useState(null);
  const [syncSuccessMsg, setSyncSuccessMsg] = useState(null);
  const [exporting, setExporting] = useState(false);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.gstin === activeProfileGstin) || profiles[0] || null,
    [profiles, activeProfileGstin]
  );
  const scopedGstin = activeProfile?.gstin || '';

  const fyMonths = useMemo(() => getMonthsForFy(selectedFy), [selectedFy]);
  const elapsedFyMonths = useMemo(
    () => fyMonths.filter((m) => !isFutureRtnPrd(m.rtnPrd)),
    [fyMonths]
  );
  const syncedPrdMap = useMemo(() => {
    const map = new Map();
    for (const p of periods) {
      if (!isFutureRtnPrd(p.rtn_prd)) {
        map.set(p.rtn_prd, p);
      }
    }
    return map;
  }, [periods]);

  const currentMonthMeta = useMemo(
    () => parseRtnPrd(selectedRtnPrd) || { monthLabel: selectedRtnPrd, year: '', fy: selectedFy },
    [selectedRtnPrd, selectedFy]
  );

  const applyProfilesList = useCallback((list, preferredGstin) => {
    setProfiles(list);
    if (list.length === 0) {
      setActiveProfileGstin('');
      return;
    }
    setActiveProfileGstin((prev) => {
      const candidate = preferredGstin || prev;
      const found = list.find((p) => p.gstin === candidate);
      const chosen = found || list.find((p) => p.is_default) || list[0];
      try {
        localStorage.setItem(ACTIVE_GSTIN_STORAGE_KEY, chosen.gstin);
      } catch {
        // ignore storage restrictions
      }
      return chosen.gstin;
    });
  }, []);

  const loadProfiles = useCallback(async ({ bypassCache = false, preferredGstin = '' } = {}) => {
    const cacheKey = 'gstr2a:profiles';
    if (!bypassCache) {
      const cached = getCachedValue(cacheKey);
      if (cached) {
        applyProfilesList(cached, preferredGstin);
        setProfilesReady(true);
        return;
      }
    }
    const res = await authFetch('/api/gst?action=profiles');
    const data = await parseJsonResponse(res);
    if (!res.ok) {
      throw new Error(data?.error || data?.message || 'Failed to load GST profiles');
    }
    const list = data?.profiles || [];
    setCachedValue(cacheKey, list);
    applyProfilesList(list, preferredGstin);
    setProfilesReady(true);
  }, [applyProfilesList]);

  const loadPeriods = useCallback(async (fy, gstin, { bypassCache = false } = {}) => {
    const cacheKey = `gstr2a:periods:${gstin || 'all'}:${fy}`;
    if (!bypassCache) {
      const cached = getCachedValue(cacheKey);
      if (cached) {
        setPeriods(cached);
        return;
      }
    }
    const gstinParam = gstin ? `&taxpayer_gstin=${encodeURIComponent(gstin)}` : '';
    const res = await authFetch(`/api/gst?action=periods&fy=${encodeURIComponent(fy)}${gstinParam}`);
    const data = await parseJsonResponse(res);
    if (!res.ok) {
      throw new Error(data?.error || data?.message || 'Failed to load synced periods');
    }
    const rows = data?.periods || [];
    setCachedValue(cacheKey, rows);
    setPeriods(rows);
  }, []);

  const loadSuppliersForPeriod = useCallback(async (rtnPrd, gstin, { bypassCache = false } = {}) => {
    const seq = ++periodFetchSeqRef.current;
    const cacheKey = `gstr2a:suppliers:${gstin || 'all'}:${rtnPrd}`;
    if (!bypassCache) {
      const cached = getCachedValue(cacheKey);
      if (cached) {
        if (seq !== periodFetchSeqRef.current) return;
        setActivePeriod(cached.period || null);
        setSuppliers(cached.suppliers || []);
        setTotals(cached.totals);
        setLoading(false);
        setFetchError(null);
        return;
      }
    }

    setLoading(true);
    setFetchError(null);
    try {
      const gstinParam = gstin ? `&taxpayer_gstin=${encodeURIComponent(gstin)}` : '';
      const res = await authFetch(
        `/api/gst?action=suppliers&rtn_prd=${encodeURIComponent(rtnPrd)}${gstinParam}`
      );
      const data = await parseJsonResponse(res);
      if (!res.ok) {
        throw new Error(data?.error || data?.message || 'Failed to load GSTR-2A suppliers');
      }
      if (seq !== periodFetchSeqRef.current) return;
      const payload = {
        period: data?.period || null,
        suppliers: data?.suppliers || [],
        totals: data?.totals || {
          supplierCount: 0,
          invoiceCount: 0,
          totalVal: 0,
          totalTxval: 0,
          totalTax: 0,
        },
      };
      setCachedValue(cacheKey, payload);
      setActivePeriod(payload.period);
      setSuppliers(payload.suppliers);
      setTotals(payload.totals);
    } catch (err) {
      if (seq === periodFetchSeqRef.current) {
        setFetchError(err.message);
      }
    } finally {
      if (seq === periodFetchSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await loadProfiles();
      } catch (err) {
        if (active) {
          setFetchError(err.message);
          setProfilesReady(true);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [loadProfiles]);

  useEffect(() => {
    if (!profilesReady) return;
    let active = true;
    (async () => {
      try {
        await loadPeriods(selectedFy, scopedGstin);
      } catch (err) {
        if (active) setFetchError(err.message);
      }
    })();
    return () => {
      active = false;
    };
  }, [profilesReady, selectedFy, scopedGstin, loadPeriods]);

  useEffect(() => {
    if (!profilesReady) return;
    setSelectedSupplier(null);
    setInvoices([]);
    setExpandedInum(null);
    loadSuppliersForPeriod(selectedRtnPrd, scopedGstin);
    activeMonthPillRef.current?.scrollIntoView({
      behavior: 'smooth',
      inline: 'nearest',
      block: 'nearest',
    });
  }, [profilesReady, selectedRtnPrd, scopedGstin, loadSuppliersForPeriod]);

  const handleFyChange = (newFy) => {
    setSelectedFy(newFy);
    const months = getMonthsForFy(newFy);
    const currentMonthNum = parseRtnPrd(selectedRtnPrd)?.monthNum || 11;
    const candidate = months.find((m) => m.monthNum === currentMonthNum);
    const fallback =
      [...months].reverse().find((m) => !isFutureRtnPrd(m.rtnPrd)) || months[0];
    const match = candidate && !isFutureRtnPrd(candidate.rtnPrd) ? candidate : fallback;
    setSelectedRtnPrd(match.rtnPrd);
  };

  const handleSelectProfile = (gstin) => {
    if (gstin === activeProfileGstin) return;
    setActiveProfileGstin(gstin);
    try {
      localStorage.setItem(ACTIVE_GSTIN_STORAGE_KEY, gstin);
    } catch {
      // ignore storage restrictions
    }
    // Reset any GST login session when switching business profiles
    setGstAuthenticated(false);
    setGstSessionToken('');
    setCaptchaImg('');
    setGstPassword('');
    setGstCaptcha('');
    const target = profiles.find((p) => p.gstin === gstin);
    setGstUsername(target?.gst_username || '');
  };

  const resetProfileForm = () => {
    setEditingProfileId(null);
    setProfileNameInput('');
    setProfileGstinInput('');
    setProfileUserInput('');
    setProfileDefaultInput(profiles.length === 0);
    setProfileFormError(null);
  };

  const openManageModal = () => {
    resetProfileForm();
    setManageOpen(true);
  };

  const handleCloseManageModal = useCallback(() => {
    if (!savingProfile) setManageOpen(false);
  }, [savingProfile]);

  const startEditProfile = (prof) => {
    setEditingProfileId(prof.id);
    setProfileNameInput(prof.business_name);
    setProfileGstinInput(prof.gstin);
    setProfileUserInput(prof.gst_username || '');
    setProfileDefaultInput(Boolean(prof.is_default));
    setProfileFormError(null);
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileFormError(null);
    try {
      const res = await authFetch('/api/gst?action=save_profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingProfileId,
          businessName: profileNameInput.trim(),
          gstin: profileGstinInput.trim().toUpperCase(),
          gstUsername: profileUserInput.trim(),
          isDefault: profileDefaultInput,
        }),
      });
      const data = await parseJsonResponse(res);
      if (!res.ok) {
        throw new Error(data?.error || data?.message || 'Failed to save profile');
      }
      deleteCachedValue('gstr2a:profiles');
      const list = data?.profiles || [];
      setCachedValue('gstr2a:profiles', list);
      applyProfilesList(list, data?.profile?.gstin || '');
      resetProfileForm();
    } catch (err) {
      setProfileFormError(err.message);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSetDefaultProfile = async (prof) => {
    setSavingProfile(true);
    setProfileFormError(null);
    try {
      const res = await authFetch('/api/gst?action=save_profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: prof.id,
          businessName: prof.business_name,
          gstin: prof.gstin,
          gstUsername: prof.gst_username || '',
          isDefault: true,
        }),
      });
      const data = await parseJsonResponse(res);
      if (!res.ok) {
        throw new Error(data?.error || data?.message || 'Failed to update default profile');
      }
      const list = data?.profiles || [];
      setCachedValue('gstr2a:profiles', list);
      applyProfilesList(list, prof.gstin);
    } catch (err) {
      setProfileFormError(err.message);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleDeleteProfile = async (prof) => {
    setSavingProfile(true);
    setProfileFormError(null);
    try {
      const res = await authFetch('/api/gst?action=delete_profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: prof.id }),
      });
      const data = await parseJsonResponse(res);
      if (!res.ok) {
        throw new Error(data?.error || data?.message || 'Failed to delete profile');
      }
      const list = data?.profiles || [];
      setCachedValue('gstr2a:profiles', list);
      applyProfilesList(list, '');
      if (editingProfileId === prof.id) {
        resetProfileForm();
      }
    } catch (err) {
      setProfileFormError(err.message);
    } finally {
      setSavingProfile(false);
    }
  };

  const openSupplierInvoices = async (supplier) => {
    const seq = ++invoiceFetchSeqRef.current;
    setSelectedSupplier(supplier);
    setExpandedInum(null);
    setInvoicesError(null);

    const cacheKey = `gstr2a:invoices:${scopedGstin || 'all'}:${selectedRtnPrd}:${supplier.ctin}:${activePeriod?.synced_at || ''}`;
    const cached = getCachedValue(cacheKey);
    if (cached) {
      setInvoices(cached);
      setLoadingInvoices(false);
      return;
    }

    setLoadingInvoices(true);
    try {
      const effGstin = scopedGstin || activePeriod?.taxpayer_gstin || '';
      const gstinParam = effGstin ? `&taxpayer_gstin=${encodeURIComponent(effGstin)}` : '';
      const res = await authFetch(
        `/api/gst?action=invoices&rtn_prd=${encodeURIComponent(selectedRtnPrd)}&ctin=${encodeURIComponent(supplier.ctin)}${gstinParam}`
      );
      const data = await parseJsonResponse(res);
      if (!res.ok) {
        throw new Error(data?.error || data?.message || 'Failed to load supplier invoices');
      }
      if (seq !== invoiceFetchSeqRef.current) return;
      const rows = data?.invoices || [];
      setCachedValue(cacheKey, rows);
      setInvoices(rows);
    } catch (err) {
      if (seq === invoiceFetchSeqRef.current) {
        setInvoicesError(err.message);
      }
    } finally {
      if (seq === invoiceFetchSeqRef.current) {
        setLoadingInvoices(false);
      }
    }
  };

  const handleSort = (key) => {
    setSortConfig((prev) =>
      prev.key === key
        ? { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' }
        : { key, direction: key === 'cname' ? 'asc' : 'desc' }
    );
  };

  const isFiltered = Boolean(search.trim()) || statusFilter !== 'ALL';

  const filteredSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = suppliers.filter((s) => {
      const matchQuery =
        !q ||
        String(s.cname || '').toLowerCase().includes(q) ||
        String(s.ctin || '').toLowerCase().includes(q);
      const matchStatus =
        statusFilter === 'ALL' || String(s.cfs || '').toUpperCase() === statusFilter;
      return matchQuery && matchStatus;
    });

    const dir = sortConfig.direction === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortConfig.key === 'cname') {
        return String(a.cname || '').localeCompare(String(b.cname || '')) * dir;
      }
      return (Number(a[sortConfig.key] || 0) - Number(b[sortConfig.key] || 0)) * dir;
    });
  }, [suppliers, search, statusFilter, sortConfig]);

  const displayedTotals = useMemo(() => {
    if (!isFiltered) return totals;
    return filteredSuppliers.reduce(
      (acc, sup) => {
        acc.supplierCount += 1;
        acc.invoiceCount += Number(sup.invoice_count || sup.synced_invoice_count || 0);
        acc.totalVal += Number(sup.total_val || 0);
        acc.totalTxval += Number(sup.total_txval || 0);
        acc.totalTax += Number(sup.total_tax || 0);
        return acc;
      },
      { supplierCount: 0, invoiceCount: 0, totalVal: 0, totalTxval: 0, totalTax: 0 }
    );
  }, [isFiltered, totals, filteredSuppliers]);

  const invoiceTotals = useMemo(
    () =>
      invoices.reduce(
        (acc, inv) => {
          acc.val += Number(inv.val || 0);
          acc.txval += Number(inv.txval || 0);
          acc.iamt += Number(inv.iamt || 0);
          acc.camt += Number(inv.camt || 0);
          acc.samt += Number(inv.samt || 0);
          acc.csamt += Number(inv.csamt || 0);
          return acc;
        },
        { val: 0, txval: 0, iamt: 0, camt: 0, samt: 0, csamt: 0 }
      ),
    [invoices]
  );

  const fetchCaptcha = useCallback(async () => {
    setLoadingCaptcha(true);
    setSyncError(null);
    try {
      const res = await authFetch('/api/gst?action=captcha');
      const data = await parseJsonResponse(res);
      if (!res.ok) {
        throw new Error(data?.error || data?.message || 'Failed to fetch CAPTCHA');
      }
      setCaptchaImg(data.captchaImageDataUrl);
      setGstSessionToken(data.sessionToken);
      setGstCaptcha('');
    } catch (err) {
      setSyncError(err.message);
    } finally {
      setLoadingCaptcha(false);
    }
  }, []);

  const handleCloseSyncModal = useCallback(() => {
    if (!syncing) setSyncOpen(false);
  }, [syncing]);

  const openSyncModal = () => {
    const defaultSyncPrds = isFutureRtnPrd(selectedRtnPrd)
      ? elapsedFyMonths.length > 0
        ? [elapsedFyMonths[elapsedFyMonths.length - 1].rtnPrd]
        : []
      : [selectedRtnPrd];
    setSyncPrds(defaultSyncPrds);
    setSyncError(null);
    setSyncSuccessMsg(null);
    if (!gstAuthenticated && activeProfile?.gst_username && !gstUsername) {
      setGstUsername(activeProfile.gst_username);
    }
    setSyncOpen(true);
    if (!gstAuthenticated && !captchaImg) {
      fetchCaptcha();
    }
  };

  const toggleSyncPrd = (prd) => {
    setSyncPrds((prev) =>
      prev.includes(prd) ? prev.filter((p) => p !== prd) : [...prev, prd]
    );
  };

  const handleSyncSubmit = async (e) => {
    e.preventDefault();
    if (syncPrds.length === 0) {
      setSyncError('Select at least one month to sync.');
      return;
    }

    setSyncing(true);
    setSyncProgress('');
    setSyncError(null);
    setSyncSuccessMsg(null);

    try {
      let activeSessionToken = gstSessionToken;

      if (!gstAuthenticated) {
        if (!gstUsername.trim() || !gstPassword || !gstCaptcha.trim()) {
          throw new Error('Enter GST username, password, and CAPTCHA.');
        }

        setSyncProgress('Signing in to GST portal...');
        const loginRes = await authFetch('/api/gst?action=login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionToken: activeSessionToken,
            username: gstUsername.trim(),
            password: gstPassword,
            captcha: gstCaptcha.trim(),
          }),
        });
        const loginData = await parseJsonResponse(loginRes);
        if (!loginRes.ok) {
          fetchCaptcha();
          throw new Error(loginData?.error || loginData?.message || 'GST authentication failed');
        }
        activeSessionToken = loginData.sessionToken;
        setGstSessionToken(activeSessionToken);
        setGstAuthenticated(true);
        setGstPassword('');
        setGstCaptcha('');
      }

      const orderedPrds = fyMonths.map((m) => m.rtnPrd).filter((p) => syncPrds.includes(p));
      const allSynced = [];

      try {
        for (let i = 0; i < orderedPrds.length; i += 1) {
          const prd = orderedPrds[i];
          const meta = parseRtnPrd(prd);
          setSyncProgress(`Syncing ${meta?.shortLabel || prd} (${i + 1}/${orderedPrds.length})...`);

          const syncRes = await authFetch('/api/gst?action=sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              sessionToken: activeSessionToken,
              rtnPrds: [prd],
              ...(scopedGstin ? { expectedGstin: scopedGstin } : {}),
            }),
          });

          const syncData = await parseJsonResponse(syncRes);
          if (!syncRes.ok) {
            if (syncRes.status === 401 || /expired|rejected/i.test(syncData?.error || '')) {
              setGstAuthenticated(false);
              fetchCaptcha();
            }
            const prefix =
              allSynced.length > 0
                ? `Synced ${allSynced.map((s) => s.monthLabel).join(', ')}, stopped at ${meta?.monthLabel || prd}: `
                : '';
            throw new Error(prefix + (syncData?.error || syncData?.message || `Failed to sync ${prd}`));
          }

          if (syncData?.sessionToken) {
            activeSessionToken = syncData.sessionToken;
            setGstSessionToken(activeSessionToken);
          }

          for (const item of syncData?.synced || []) {
            allSynced.push(item);
            deleteCachedValue(`gstr2a:suppliers:${item.taxpayerGstin}:${prd}`);
            deleteCachedValue(`gstr2a:suppliers:all:${prd}`);
            deleteCachedValue(`gstr2a:periods:${item.taxpayerGstin}:${item.fy}`);
            deleteCachedValue(`gstr2a:periods:all:${item.fy}`);
          }
        }

        const summaryText = allSynced
          .map((s) => `${s.monthLabel}: ${s.supplierCount} suppliers, ${s.invoiceCount} invoices`)
          .join(' · ');

        setSyncSuccessMsg(`Synced successfully! ${summaryText}`);
      } finally {
        if (allSynced.length > 0) {
          const syncedGstin = allSynced[0]?.taxpayerGstin || scopedGstin;
          await Promise.all([
            loadProfiles({ bypassCache: true, preferredGstin: syncedGstin }),
            loadPeriods(selectedFy, syncedGstin, { bypassCache: true }),
            loadSuppliersForPeriod(selectedRtnPrd, syncedGstin, { bypassCache: true }),
          ]);
        }
      }
    } catch (err) {
      setSyncError(err.message);
    } finally {
      setSyncing(false);
      setSyncProgress('');
    }
  };

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      const wb = XLSX.utils.book_new();
      const supRows = filteredSuppliers.map((s) => ({
        'Supplier GSTIN': s.ctin,
        'Supplier Name': s.cname,
        'Invoice Count': s.invoice_count,
        'Taxable Value': s.total_txval,
        IGST: s.total_iamt,
        CGST: s.total_camt,
        SGST: s.total_samt,
        CESS: s.total_csamt,
        'Invoice Value': s.total_val,
        'GSTR-1 Status': s.cfs || '',
        'GSTR-1 Filing Date': s.filing_date_gstr1 || '',
        'GSTR-1 Period': s.filing_period_gstr1 || '',
        'GSTR-3B Status': s.gstr3b_status || '',
      }));
      const supSheet = XLSX.utils.json_to_sheet(supRows);
      XLSX.utils.book_append_sheet(wb, supSheet, 'Suppliers');

      if (selectedSupplier && invoices.length > 0) {
        const invRows = invoices.map((inv) => ({
          'Supplier GSTIN': inv.ctin,
          'Invoice No': inv.inum,
          'Invoice Date': inv.idt,
          'Invoice Type': inv.inv_typ,
          'Place Of Supply': formatPlaceOfSupply(inv.pos),
          'Reverse Charge': inv.rchrg,
          'Invoice Value': inv.val,
          'Taxable Value': inv.txval,
          IGST: inv.iamt,
          CGST: inv.camt,
          SGST: inv.samt,
          CESS: inv.csamt,
        }));
        const invSheet = XLSX.utils.json_to_sheet(invRows);
        XLSX.utils.book_append_sheet(wb, invSheet, 'Supplier Invoices');
      }

      const gstinPrefix = scopedGstin ? `${scopedGstin}_` : '';
      const suffix = selectedSupplier ? `_${selectedSupplier.ctin}` : '';
      XLSX.writeFile(wb, `GSTR2A_${gstinPrefix}${selectedRtnPrd}${suffix}.xlsx`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-3 sm:p-4 md:p-6 bg-slate-50">
      <div className="max-w-7xl mx-auto space-y-4">
        <PageHeader
          title="GSTR-2A B2B Purchases"
          subtitle={
            activeProfile
              ? `${activeProfile.business_name} · GSTIN ${activeProfile.gstin}${activePeriod ? ` · Synced ${new Date(activePeriod.synced_at).toLocaleString('en-IN')}` : ''}`
              : activePeriod
                ? `GSTIN ${activePeriod.taxpayer_gstin} · Synced ${new Date(activePeriod.synced_at).toLocaleString('en-IN')}`
                : 'Select Financial Year & Month to view synced suppliers or sync from GST portal'
          }
          actions={
            <>
              <button
                type="button"
                onClick={openManageModal}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 font-semibold text-xs border border-slate-200 shadow-sm transition-colors cursor-pointer"
              >
                <Briefcase className="w-3.5 h-3.5" aria-hidden="true" />
                Manage Profiles
              </button>
              <button
                type="button"
                onClick={openSyncModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-slate-900 font-bold text-xs shadow-sm border border-yellow-500/40 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Sync from GST
              </button>
              <button
                type="button"
                onClick={handleExportExcel}
                disabled={filteredSuppliers.length === 0 || exporting}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-700 font-semibold text-xs border border-slate-200 shadow-sm transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Export Excel
              </button>
            </>
          }
        />

        {/* Business Profile Switcher */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="text-xs font-bold text-slate-600 shrink-0">Business Profile:</span>
            {profiles.length === 0 ? (
              <button
                type="button"
                onClick={openManageModal}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Add Business Profile
              </button>
            ) : (
              profiles.map((prof) => {
                const isSelected = prof.gstin === scopedGstin;
                return (
                  <button
                    key={prof.id || prof.gstin}
                    type="button"
                    onClick={() => handleSelectProfile(prof.gstin)}
                    className={`px-3 py-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-yellow-400 text-slate-900 border-yellow-500/50 shadow-sm'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    <div className="text-xs font-bold leading-tight">{prof.business_name}</div>
                    <div className="text-[11px] font-mono opacity-80 leading-tight mt-0.5">{prof.gstin}</div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Period & Filter Controls */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-3.5 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
            <div className="lg:col-span-3">
              <label htmlFor="gstr2a-fy" className="block text-xs font-bold text-slate-600 mb-1">
                Financial Year
              </label>
              <select
                id="gstr2a-fy"
                value={selectedFy}
                onChange={(e) => handleFyChange(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-800 focus:outline-2 focus:outline-yellow-500"
              >
                {fyOptions.map((fy) => (
                  <option key={fy} value={fy}>
                    FY {fy}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-3">
              <label htmlFor="gstr2a-month" className="block text-xs font-bold text-slate-600 mb-1">
                Return Period (Month)
              </label>
              <select
                id="gstr2a-month"
                value={selectedRtnPrd}
                onChange={(e) => setSelectedRtnPrd(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-800 focus:outline-2 focus:outline-yellow-500"
              >
                {fyMonths.map((m) => {
                  const isFuture = isFutureRtnPrd(m.rtnPrd);
                  const isSynced = syncedPrdMap.has(m.rtnPrd);
                  return (
                    <option key={m.rtnPrd} value={m.rtnPrd} disabled={isFuture}>
                      {m.monthLabel} ({m.rtnPrd}) {isFuture ? '— Upcoming' : isSynced ? '● Synced' : '○'}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="lg:col-span-4">
              <label htmlFor="gstr2a-search" className="block text-xs font-bold text-slate-600 mb-1">
                Search Supplier Name or GSTIN
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  id="gstr2a-search"
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search supplier or GSTIN..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 bg-white text-sm text-slate-800 focus:outline-2 focus:outline-yellow-500"
                />
              </div>
            </div>

            <div className="lg:col-span-2">
              <label htmlFor="gstr2a-status" className="block text-xs font-bold text-slate-600 mb-1">
                GSTR-1 Status
              </label>
              <select
                id="gstr2a-status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-800 focus:outline-2 focus:outline-yellow-500"
              >
                <option value="ALL">All</option>
                <option value="Y">Filed (Y)</option>
                <option value="N">Not Filed (N)</option>
              </select>
            </div>
          </div>

          {/* Quick Month Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap pt-2 border-t border-slate-100">
            <span className="text-xs font-bold text-slate-500 mr-1">FY {selectedFy}:</span>
            {fyMonths.map((m) => {
              const isFuture = isFutureRtnPrd(m.rtnPrd);
              const isSelected = m.rtnPrd === selectedRtnPrd;
              const isSynced = syncedPrdMap.has(m.rtnPrd);
              return (
                <button
                  key={m.rtnPrd}
                  ref={isSelected ? activeMonthPillRef : undefined}
                  type="button"
                  disabled={isFuture}
                  onClick={() => setSelectedRtnPrd(m.rtnPrd)}
                  title={isFuture ? `${m.monthLabel} is an upcoming month` : undefined}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                    isFuture
                      ? 'bg-slate-50 text-slate-300 border-slate-100 cursor-not-allowed'
                      : isSelected
                        ? 'bg-yellow-400 text-slate-900 border-yellow-500/50 font-bold cursor-pointer'
                        : isSynced
                          ? 'bg-emerald-50/70 text-emerald-800 border-emerald-200 hover:bg-emerald-100/70 cursor-pointer'
                          : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100 cursor-pointer'
                  }`}
                >
                  {m.shortLabel} {isFuture ? '' : isSynced ? '●' : '○'}
                </button>
              );
            })}
          </div>
        </div>

        {/* Summary KPI Cards */}
        <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard
            label="Suppliers / Invoices"
            value={`${displayedTotals.supplierCount} / ${displayedTotals.invoiceCount}`}
            subtext={isFiltered ? `Month total: ${totals.supplierCount} / ${totals.invoiceCount}` : undefined}
            icon={<Building2 className="w-5 h-5" />}
            iconClassName="bg-slate-100 text-slate-700"
            valueClassName="text-base sm:text-xl text-slate-900"
          />
          <StatCard
            label="Total Taxable Value"
            value={formatGstCurrency(displayedTotals.totalTxval)}
            subtext={isFiltered ? `Month: ${formatGstCurrency(totals.totalTxval)}` : undefined}
            icon={<FileSpreadsheet className="w-5 h-5" />}
            iconClassName="bg-blue-50 text-blue-700"
            valueClassName="text-base sm:text-xl text-slate-900"
          />
          <StatCard
            label="Total Tax (ITC)"
            value={formatGstCurrency(displayedTotals.totalTax)}
            subtext={isFiltered ? `Month: ${formatGstCurrency(totals.totalTax)}` : undefined}
            icon={<ShieldCheck className="w-5 h-5" />}
            iconClassName="bg-emerald-50 text-emerald-700"
            valueClassName="text-base sm:text-xl text-emerald-700"
          />
          <StatCard
            label="Total Invoice Value"
            value={formatGstCurrency(displayedTotals.totalVal)}
            subtext={isFiltered ? `Month: ${formatGstCurrency(totals.totalVal)}` : undefined}
            icon={<IndianRupee className="w-5 h-5" />}
            iconClassName="bg-amber-50 text-amber-700"
            valueClassName="text-base sm:text-xl text-slate-900"
          />
        </div>

        {/* Main Content: Loading / Error / Empty / Suppliers / Supplier Invoices */}
        {loading ? (
          <StatusFeedback type="loading" message={`Loading GSTR-2A data for ${currentMonthMeta.monthLabel} ${currentMonthMeta.year}...`} />
        ) : fetchError ? (
          <StatusFeedback
            type="error"
            title="Could not load GSTR-2A data"
            message={fetchError}
            onAction={() => loadSuppliersForPeriod(selectedRtnPrd, scopedGstin)}
          />
        ) : !activePeriod && suppliers.length === 0 ? (
          <StatusFeedback
            type="empty"
            title={`${currentMonthMeta.monthLabel} ${currentMonthMeta.year} (${selectedRtnPrd}) is not synced yet`}
            message="Sync this month from the GST portal to save all B2B suppliers and invoices in Supabase."
            actionLabel={`Sync ${currentMonthMeta.monthLabel} from GST`}
            onAction={openSyncModal}
          />
        ) : selectedSupplier ? (
          /* Supplier Invoices Drill-Down */
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => setSelectedSupplier(null)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 hover:text-blue-900 hover:underline mb-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  Back to Suppliers ({currentMonthMeta.monthLabel} {currentMonthMeta.year})
                </button>
                <h2 className="text-base font-bold text-slate-900 truncate">{selectedSupplier.cname}</h2>
                <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5">
                  <span>
                    GSTIN: <span className="font-mono font-semibold text-slate-900">{selectedSupplier.ctin}</span>
                  </span>
                  <span>
                    GSTR-1: <strong>{selectedSupplier.cfs || '—'}</strong> ({selectedSupplier.filing_date_gstr1 || '—'} · {selectedSupplier.filing_period_gstr1 || '—'})
                  </span>
                  <span>
                    GSTR-3B: <strong>{selectedSupplier.gstr3b_status || '—'}</strong>
                  </span>
                </div>
              </div>
              <div className="text-left sm:text-right">
                <div className="text-xs font-semibold text-slate-500">Supplier Total</div>
                <div className="text-lg font-black text-slate-900 tabular-nums">
                  {formatGstCurrency(selectedSupplier.total_val)}
                </div>
              </div>
            </div>

            {loadingInvoices ? (
              <StatusFeedback compact type="loading" message="Loading supplier invoices..." className="border-0 rounded-none shadow-none" />
            ) : invoicesError ? (
              <StatusFeedback
                compact
                type="error"
                message={invoicesError}
                onAction={() => openSupplierInvoices(selectedSupplier)}
                className="border-0 rounded-none shadow-none"
              />
            ) : invoices.length === 0 ? (
              <StatusFeedback
                compact
                type="empty"
                title="No invoices found"
                message="No B2B invoices were stored for this supplier in this period."
                className="border-0 rounded-none shadow-none"
              />
            ) : (
              <>
                {/* Desktop Invoices Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 uppercase tracking-wider">
                        <th className="py-3 px-3 font-bold">Invoice No.</th>
                        <th className="py-3 px-3 font-bold">Invoice Date</th>
                        <th className="py-3 px-3 font-bold">Type</th>
                        <th className="py-3 px-3 font-bold">Place Of Supply</th>
                        <th className="py-3 px-3 font-bold text-center">RCM</th>
                        <th className="py-3 px-3 font-bold text-right">Invoice Value</th>
                        <th className="py-3 px-3 font-bold text-right">Taxable Value</th>
                        <th className="py-3 px-3 font-bold text-right">IGST</th>
                        <th className="py-3 px-3 font-bold text-right">CGST</th>
                        <th className="py-3 px-3 font-bold text-right">SGST</th>
                        <th className="py-3 px-3 font-bold text-right">CESS</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {invoices.map((inv) => {
                        const key = `${inv.inum}::${inv.inv_typ}`;
                        const isExpanded = expandedInum === key;
                        const items = Array.isArray(inv.items) ? inv.items : [];
                        return (
                          <React.Fragment key={key}>
                            <tr className="hover:bg-slate-50/80 transition-colors">
                              <td className="py-2.5 px-3 font-semibold">
                                <button
                                  type="button"
                                  onClick={() => setExpandedInum(isExpanded ? null : key)}
                                  className="inline-flex items-center gap-1 text-blue-700 hover:text-blue-900 hover:underline cursor-pointer"
                                >
                                  {isExpanded ? (
                                    <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                                  ) : (
                                    <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                                  )}
                                  {inv.inum}
                                </button>
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap text-slate-700">{inv.idt || '—'}</td>
                              <td className="py-2.5 px-3 text-slate-700">{inv.inv_typ}</td>
                              <td className="py-2.5 px-3 whitespace-nowrap text-slate-700">
                                {formatPlaceOfSupply(inv.pos)}
                              </td>
                              <td className="py-2.5 px-3 text-center text-slate-700">{inv.rchrg || '—'}</td>
                              <td className="py-2.5 px-3 text-right tabular-nums font-bold text-slate-900">
                                {formatGstCurrency(inv.val)}
                              </td>
                              <td className="py-2.5 px-3 text-right tabular-nums text-slate-800">
                                {formatGstCurrency(inv.txval)}
                              </td>
                              <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                                {formatGstCurrency(inv.iamt)}
                              </td>
                              <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                                {formatGstCurrency(inv.camt)}
                              </td>
                              <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                                {formatGstCurrency(inv.samt)}
                              </td>
                              <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                                {formatGstCurrency(inv.csamt)}
                              </td>
                            </tr>
                            {isExpanded && items.length > 0 && (
                              <tr className="bg-slate-50/90">
                                <td colSpan={11} className="px-4 py-2.5">
                                  <div className="text-xs font-bold text-slate-600 mb-1.5">
                                    Rate-Wise Item Breakdown
                                  </div>
                                  <div className="flex flex-wrap gap-2">
                                    {items.map((it, idx) => {
                                      const det = it?.itm_det || it || {};
                                      return (
                                        <div
                                          key={`${key}-item-${idx}`}
                                          className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-700 flex flex-wrap gap-x-3"
                                        >
                                          <span>
                                            Rate: <strong>{det.rt ?? '—'}%</strong>
                                          </span>
                                          <span>
                                            Taxable: <strong>{formatGstCurrency(det.txval)}</strong>
                                          </span>
                                          {Number(det.iamt || 0) > 0 && (
                                            <span>
                                              IGST: <strong>{formatGstCurrency(det.iamt)}</strong>
                                            </span>
                                          )}
                                          <span>
                                            CGST: <strong>{formatGstCurrency(det.camt)}</strong>
                                          </span>
                                          <span>
                                            SGST: <strong>{formatGstCurrency(det.samt)}</strong>
                                          </span>
                                          {Number(det.csamt || 0) > 0 && (
                                            <span>
                                              CESS: <strong>{formatGstCurrency(det.csamt)}</strong>
                                            </span>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-slate-200 bg-slate-50 font-bold text-slate-900">
                        <td colSpan={5} className="py-2.5 px-3 text-right uppercase tracking-wider text-[11px] text-slate-600">
                          Total ({invoices.length} invoice{invoices.length === 1 ? '' : 's'})
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {formatGstCurrency(invoiceTotals.val)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {formatGstCurrency(invoiceTotals.txval)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {formatGstCurrency(invoiceTotals.iamt)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {formatGstCurrency(invoiceTotals.camt)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {formatGstCurrency(invoiceTotals.samt)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {formatGstCurrency(invoiceTotals.csamt)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* Mobile Invoices Cards */}
                <div className="md:hidden divide-y divide-slate-100">
                  {invoices.map((inv) => {
                    const key = `${inv.inum}::${inv.inv_typ}`;
                    const isExpanded = expandedInum === key;
                    const items = Array.isArray(inv.items) ? inv.items : [];
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setExpandedInum(isExpanded ? null : key)}
                        className="w-full text-left p-3.5 space-y-2 hover:bg-slate-50 cursor-pointer block"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 text-sm font-bold text-blue-700">
                            {isExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            )}
                            Invoice #{inv.inum} · {inv.idt || '—'}
                          </span>
                          <span className="text-sm font-bold text-slate-900 tabular-nums">
                            {formatGstCurrency(inv.val)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200">
                            Type: {inv.inv_typ || '—'}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200">
                            RCM: {inv.rchrg || '—'}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200">
                            {formatPlaceOfSupply(inv.pos)}
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5 tabular-nums">
                          <span>Taxable: <strong>{formatGstCurrency(inv.txval)}</strong></span>
                          {Number(inv.iamt) > 0 && <span>IGST: <strong>{formatGstCurrency(inv.iamt)}</strong></span>}
                          <span>CGST: <strong>{formatGstCurrency(inv.camt)}</strong></span>
                          <span>SGST: <strong>{formatGstCurrency(inv.samt)}</strong></span>
                          {Number(inv.csamt) > 0 && <span>CESS: <strong>{formatGstCurrency(inv.csamt)}</strong></span>}
                        </div>
                        {isExpanded && items.length > 0 && (
                          <div className="mt-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1 text-xs">
                            {items.map((it, idx) => {
                              const det = it?.itm_det || it || {};
                              return (
                                <div key={`${key}-mitem-${idx}`}>
                                  Rate <strong>{det.rt ?? '—'}%</strong> · Taxable{' '}
                                  <strong>{formatGstCurrency(det.txval)}</strong>
                                  {Number(det.iamt || 0) > 0 ? ` · IGST ${formatGstCurrency(det.iamt)}` : ''}
                                  {' · '}CGST {formatGstCurrency(det.camt)} · SGST {formatGstCurrency(det.samt)}
                                  {Number(det.csamt || 0) > 0 ? ` · CESS ${formatGstCurrency(det.csamt)}` : ''}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        ) : (
          /* Suppliers List View */
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  B2B Suppliers — {currentMonthMeta.monthLabel} {currentMonthMeta.year}
                </h2>
                <p className="text-xs text-slate-500">
                  Click any Supplier GSTIN to inspect all invoices filed by them.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Sort suppliers"
                  value={`${sortConfig.key}:${sortConfig.direction}`}
                  onChange={(e) => {
                    const [key, direction] = e.target.value.split(':');
                    setSortConfig({ key, direction });
                  }}
                  className="md:hidden px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700"
                >
                  <option value="cname:asc">Name (A–Z)</option>
                  <option value="total_val:desc">Invoice Value (High–Low)</option>
                  <option value="total_tax:desc">Tax (High–Low)</option>
                  <option value="invoice_count:desc">Invoices (Most)</option>
                </select>
                <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                  {filteredSuppliers.length} suppliers
                </span>
              </div>
            </div>

            {suppliers.length === 0 ? (
              <StatusFeedback
                compact
                type="empty"
                title={`No B2B suppliers in ${currentMonthMeta.monthLabel} ${currentMonthMeta.year}`}
                message="This return period was synced and has 0 B2B suppliers."
                className="border-0 rounded-none shadow-none"
              />
            ) : filteredSuppliers.length === 0 ? (
              <StatusFeedback
                compact
                type="empty"
                title="No matching suppliers"
                message="No suppliers match your current search or GSTR-1 filter."
                actionLabel="Clear Filters"
                onAction={() => {
                  setSearch('');
                  setStatusFilter('ALL');
                }}
                className="border-0 rounded-none shadow-none"
              />
            ) : (
              <>
                {/* Desktop Suppliers Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 uppercase tracking-wider">
                        <th className="py-3 px-3 font-bold">GSTIN of Supplier</th>
                        <SortableTh label="Supplier Name" sortKey="cname" sortConfig={sortConfig} onSort={handleSort} />
                        <SortableTh label="Invoices" sortKey="invoice_count" sortConfig={sortConfig} onSort={handleSort} align="center" />
                        <SortableTh label="Taxable Value" sortKey="total_txval" sortConfig={sortConfig} onSort={handleSort} align="right" />
                        <SortableTh label="Total Tax" sortKey="total_tax" sortConfig={sortConfig} onSort={handleSort} align="right" />
                        <SortableTh label="Invoice Value" sortKey="total_val" sortConfig={sortConfig} onSort={handleSort} align="right" />
                        <th className="py-3 px-3 font-bold text-center">GSTR-1</th>
                        <th className="py-3 px-3 font-bold">Filing Date</th>
                        <th className="py-3 px-3 font-bold">Filing Period</th>
                        <th className="py-3 px-3 font-bold text-center">GSTR-3B</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredSuppliers.map((sup) => (
                        <tr key={sup.ctin} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-2.5 px-3 font-mono font-bold">
                            <button
                              type="button"
                              onClick={() => openSupplierInvoices(sup)}
                              className="text-blue-700 hover:text-blue-900 hover:underline cursor-pointer"
                            >
                              {sup.ctin}
                            </button>
                          </td>
                          <td className="py-2.5 px-3 font-medium text-slate-900">{sup.cname}</td>
                          <td className="py-2.5 px-3 text-center tabular-nums font-bold text-slate-800">
                            {sup.invoice_count}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                            {formatGstCurrency(sup.total_txval)}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-emerald-700 font-semibold">
                            {formatGstCurrency(sup.total_tax)}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums font-bold text-slate-900">
                            {formatGstCurrency(sup.total_val)}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <StatusPill value={sup.cfs} />
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap text-slate-600">
                            {sup.filing_date_gstr1 || '—'}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap text-slate-600">
                            {sup.filing_period_gstr1 || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <StatusPill value={sup.gstr3b_status} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Suppliers Cards */}
                <div className="md:hidden divide-y divide-slate-100">
                  {filteredSuppliers.map((sup) => (
                    <button
                      key={sup.ctin}
                      type="button"
                      onClick={() => openSupplierInvoices(sup)}
                      className="w-full text-left p-3.5 space-y-2 hover:bg-slate-50 cursor-pointer block"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-900 truncate">{sup.cname}</div>
                          <div className="text-xs font-mono font-bold text-blue-700 mt-0.5">
                            {sup.ctin} →
                          </div>
                        </div>
                        <span className="shrink-0 px-2 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200">
                          {sup.invoice_count} inv
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 pt-1 text-xs tabular-nums">
                        <div>
                          <div className="text-[11px] text-slate-500">Taxable</div>
                          <div className="font-semibold text-slate-800">{formatGstCurrency(sup.total_txval)}</div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">Tax</div>
                          <div className="font-semibold text-emerald-700">{formatGstCurrency(sup.total_tax)}</div>
                        </div>
                        <div className="text-right">
                          <div className="text-[11px] text-slate-500">Total</div>
                          <div className="font-bold text-slate-900">{formatGstCurrency(sup.total_val)}</div>
                        </div>
                      </div>
                      <div className="text-xs text-slate-600 flex flex-wrap gap-x-2">
                        <span>
                          GSTR-1: <strong>{sup.cfs || '—'}</strong> ({sup.filing_date_gstr1 || '—'} · {sup.filing_period_gstr1 || '—'})
                        </span>
                        <span>
                          · 3B: <strong>{sup.gstr3b_status || '—'}</strong>
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Sync from GST Modal */}
      <Modal open={syncOpen} onClose={handleCloseSyncModal} titleId="gst-sync-title" maxWidth="max-w-lg">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="gst-sync-title" className="text-base font-bold text-slate-900">
              Sync GSTR-2A from GST Portal
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Fetches all B2B suppliers and invoices and saves them to Supabase.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSyncOpen(false)}
            disabled={syncing}
            className="text-slate-400 hover:text-slate-700 px-2 py-1 text-sm font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSyncSubmit} className="p-5 space-y-4 overflow-y-auto text-xs">
          {activeProfile && (
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
              <span className="text-slate-600 font-semibold truncate">{activeProfile.business_name}</span>
              <span className="font-mono font-bold text-slate-900 shrink-0">{activeProfile.gstin}</span>
            </div>
          )}
          {/* Month Checkboxes */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-bold text-slate-700">Months to Sync (FY {selectedFy})</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isFutureRtnPrd(selectedRtnPrd)}
                  onClick={() => setSyncPrds([selectedRtnPrd])}
                  className="text-blue-700 hover:underline disabled:opacity-40 font-semibold cursor-pointer"
                >
                  Current Only
                </button>
                <button
                  type="button"
                  disabled={elapsedFyMonths.length === 0}
                  onClick={() => setSyncPrds(elapsedFyMonths.map((m) => m.rtnPrd))}
                  className="text-blue-700 hover:underline disabled:opacity-40 font-semibold cursor-pointer"
                >
                  All Available ({elapsedFyMonths.length})
                </button>
              </div>
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
              {fyMonths.map((m) => {
                const isFuture = isFutureRtnPrd(m.rtnPrd);
                const checked = !isFuture && syncPrds.includes(m.rtnPrd);
                return (
                  <button
                    key={m.rtnPrd}
                    type="button"
                    disabled={isFuture}
                    onClick={() => toggleSyncPrd(m.rtnPrd)}
                    title={isFuture ? 'Upcoming month cannot be synced yet' : undefined}
                    className={`py-1.5 px-2 rounded-lg font-semibold border transition-colors ${
                      isFuture
                        ? 'bg-slate-50 text-slate-300 border-slate-100 cursor-not-allowed'
                        : checked
                          ? 'bg-yellow-400 text-slate-900 border-yellow-500/50 font-bold cursor-pointer'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 cursor-pointer'
                    }`}
                  >
                    {m.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {gstAuthenticated ? (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-emerald-800 font-semibold">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                GST session active — ready to sync selected month(s).
              </div>
              <button
                type="button"
                onClick={() => {
                  setGstAuthenticated(false);
                  fetchCaptcha();
                }}
                className="text-emerald-900 underline font-bold shrink-0 cursor-pointer"
              >
                Re-login
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">GST Username</label>
                  <input
                    type="text"
                    value={gstUsername}
                    onChange={(e) => setGstUsername(e.target.value)}
                    placeholder="GST portal username"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Password</label>
                  <input
                    type="password"
                    value={gstPassword}
                    onChange={(e) => setGstPassword(e.target.value)}
                    placeholder="GST password"
                    autoComplete="current-password"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">CAPTCHA</label>
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                  <div className="h-10 min-w-[120px] rounded-lg border border-slate-300 bg-slate-100 flex items-center justify-center overflow-hidden px-2">
                    {loadingCaptcha ? (
                      <span className="text-slate-500">Loading...</span>
                    ) : captchaImg ? (
                      <img src={captchaImg} alt="GST Login CAPTCHA" className="h-9 object-contain" />
                    ) : (
                      <span className="text-slate-400">No image</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={fetchCaptcha}
                    disabled={loadingCaptcha}
                    title="Refresh CAPTCHA"
                    className="p-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                  >
                    <RefreshCw className={`w-4 h-4 ${loadingCaptcha ? 'animate-spin' : ''}`} />
                  </button>
                  <input
                    type="text"
                    value={gstCaptcha}
                    onChange={(e) => setGstCaptcha(e.target.value)}
                    placeholder="Type CAPTCHA"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    className="w-full sm:w-auto sm:flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900 font-mono"
                  />
                </div>
              </div>
            </div>
          )}

          {syncError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 font-medium">
              {syncError}
            </div>
          )}

          {syncSuccessMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium">
              {syncSuccessMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setSyncOpen(false)}
              disabled={syncing}
              className="px-3.5 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={syncing}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-yellow-400 hover:bg-yellow-300 disabled:opacity-60 text-slate-900 font-bold border border-yellow-500/40 shadow-sm cursor-pointer"
            >
              {syncing ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  {syncProgress || `Syncing (${syncPrds.length})...`}
                </>
              ) : gstAuthenticated ? (
                `Sync ${syncPrds.length} Month(s)`
              ) : (
                `Login & Sync ${syncPrds.length} Month(s)`
              )}
            </button>
          </div>
        </form>
      </Modal>

      {/* Manage Business Profiles Modal */}
      <Modal open={manageOpen} onClose={handleCloseManageModal} titleId="gst-profiles-title" maxWidth="max-w-lg">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 id="gst-profiles-title" className="text-base font-bold text-slate-900">
              Manage GST Business Profiles
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Store your business GSTINs in Supabase to switch views cleanly. Passwords are never saved.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setManageOpen(false)}
            disabled={savingProfile}
            className="text-slate-400 hover:text-slate-700 px-2 py-1 text-sm font-bold cursor-pointer"
          >
            ✕
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto text-xs">
          {profiles.length > 0 && (
            <div className="space-y-2">
              <div className="font-bold text-slate-600 uppercase tracking-wider">Saved Businesses</div>
              {profiles.map((prof) => (
                <div
                  key={prof.id || prof.gstin}
                  className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 flex items-center gap-1.5">
                      <span className="truncate">{prof.business_name}</span>
                      {prof.is_default && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                          Default
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-slate-600 mt-0.5">
                      {prof.gstin}
                      {prof.gst_username ? ` · User: ${prof.gst_username}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {!prof.is_default && (
                      <button
                        type="button"
                        disabled={savingProfile}
                        onClick={() => handleSetDefaultProfile(prof)}
                        className="px-2 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer"
                      >
                        Set Default
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={savingProfile}
                      onClick={() => startEditProfile(prof)}
                      title="Edit profile"
                      className="p-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={savingProfile}
                      onClick={() => handleDeleteProfile(prof)}
                      title="Remove profile"
                      className="p-1.5 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={handleSaveProfile} className="pt-3 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-800">
                {editingProfileId ? 'Edit Business Profile' : 'Add New Business Profile'}
              </span>
              {editingProfileId && (
                <button
                  type="button"
                  onClick={resetProfileForm}
                  className="text-blue-700 hover:underline font-semibold cursor-pointer"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Business Name *</label>
                <input
                  type="text"
                  value={profileNameInput}
                  onChange={(e) => setProfileNameInput(e.target.value)}
                  placeholder="e.g. Second Firm Name"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">15-Char GSTIN *</label>
                <input
                  type="text"
                  maxLength={15}
                  value={profileGstinInput}
                  onChange={(e) => setProfileGstinInput(e.target.value.toUpperCase())}
                  placeholder="09ACEFS9894G3ZA"
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono uppercase text-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                GST Portal Username (optional, auto-fills on Sync)
              </label>
              <input
                type="text"
                value={profileUserInput}
                onChange={(e) => setProfileUserInput(e.target.value)}
                placeholder="GST username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm text-slate-900"
              />
            </div>

            <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={profileDefaultInput}
                onChange={(e) => setProfileDefaultInput(e.target.checked)}
                className="rounded border-slate-300"
              />
              Set as default business
            </label>

            {profileFormError && (
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 font-medium">
                {profileFormError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setManageOpen(false)}
                disabled={savingProfile}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={savingProfile}
                className="px-4 py-2 rounded-xl bg-yellow-400 hover:bg-yellow-300 disabled:opacity-60 text-slate-900 font-bold border border-yellow-500/40 shadow-sm cursor-pointer"
              >
                {savingProfile ? 'Saving...' : editingProfileId ? 'Update Profile' : 'Save Profile'}
              </button>
            </div>
          </form>
        </div>
      </Modal>
    </div>
  );
}

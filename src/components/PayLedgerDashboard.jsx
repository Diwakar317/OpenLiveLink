import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import * as XLSX from 'xlsx';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Upload,
  Users,
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import { parseStatement, groupTransactions } from '../utils/statementParser';
import { PageHeader } from './ui/PageHeader';
import { StatCard } from './ui/StatCard';
import { StatusFeedback } from './ui/StatusFeedback';
import { Modal } from './ui/Modal';
import { LedgerToolbar } from './ledger/LedgerToolbar';
import { PayeeList } from './ledger/PayeeList';
import { PayeeDetailModal } from './ledger/PayeeDetailModal';
import { formatCurrency } from '../utils/ledgerFormatters';
import { fetchAllPaginated, parseJsonResponse } from '../utils/queryCache';

export default function PayLedgerDashboard() {
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [payments, setPayments] = useState([]);
  const [aliases, setAliases] = useState({});

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [sortConfig, setSortConfig] = useState({ key: 'recent', direction: 'desc' });
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [appliedStartDate, setAppliedStartDate] = useState('');
  const [appliedEndDate, setAppliedEndDate] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [dialog, setDialog] = useState(null);

  const fileInputRef = useRef(null);
  const tableTopRef = useRef(null);
  const fetchSeqRef = useRef(0);

  const authFetch = async (url, options = {}) => {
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
  };

  const confirmAction = (options) => {
    setDialog({
      type: 'confirm',
      confirmText: 'Confirm',
      cancelText: 'Cancel',
      isDestructive: false,
      ...options,
    });
  };

  const showAlert = (message, title = 'Notification') => {
    setDialog({ type: 'alert', title, message, confirmText: 'OK' });
  };

  useEffect(() => {
    if (tableTopRef.current) {
      setTimeout(() => {
        tableTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 10);
    }
  }, [page]);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(handler);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [filterType, sortConfig, pageSize, appliedStartDate, appliedEndDate]);

  const fetchData = useCallback(async () => {
    const requestId = ++fetchSeqRef.current;
    setLoading(true);
    setFetchError(null);
    try {
      const [allPayments, aliasRes] = await Promise.all([
        fetchAllPaginated((from, to) =>
          supabase
            .from('payments')
            .select('*')
            .eq('profile_id', 'Shri Vindvashini')
            .order('date', { ascending: false })
            .order('id', { ascending: true })
            .range(from, to)
        ),
        authFetch('/api/aliases'),
      ]);

      if (!aliasRes.ok) {
        const aliasErr = await parseJsonResponse(aliasRes);
        throw new Error(aliasErr?.error || aliasErr?.message || 'Failed to load payee aliases');
      }

      const ad = await parseJsonResponse(aliasRes);
      if (requestId !== fetchSeqRef.current) return;

      setAliases(ad?.aliases || {});
      setPayments(allPayments);
    } catch (err) {
      if (requestId !== fetchSeqRef.current) return;
      console.error('Fetch error:', err);
      setFetchError(err.message || 'Could not load payee ledger data.');
    } finally {
      if (requestId === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleSaveAlias = async (groupOriginalKeys, newName) => {
    if (!newName || !groupOriginalKeys || groupOriginalKeys.length === 0) return;

    const prevAliases = aliases;
    const prevSelected = selectedGroup;
    const newAliases = { ...aliases };
    groupOriginalKeys.forEach((k) => {
      newAliases[k] = newName;
    });
    setAliases(newAliases);

    if (selectedGroup) {
      setSelectedGroup((prev) => (prev ? { ...prev, name: newName } : prev));
    }

    try {
      const res = await authFetch('/api/aliases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ aliases: newAliases }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch (e) {
      console.error('Failed to save alias', e);
      setAliases(prevAliases);
      setSelectedGroup(prevSelected);
      showAlert('Could not save the payee rename. Your previous name was restored.', 'Save Failed');
    }
  };

  const handleRemoveAlias = async (originalKeyToRemove) => {
    const prevAliases = aliases;
    const prevSelected = selectedGroup;
    const newAliases = { ...aliases };
    delete newAliases[originalKeyToRemove];
    setAliases(newAliases);

    setSelectedGroup((prev) => {
      if (!prev) return null;
      const newOriginalKeys = new Set(prev.originalKeys);
      newOriginalKeys.delete(originalKeyToRemove);
      if (newOriginalKeys.size === 0) return null;

      const updatedTxns = prev.transactions.filter((txn) => {
        let origKey;
        const upiId = txn.upi_id ? txn.upi_id.toLowerCase().trim() : null;
        const accNo = txn.account_number ? txn.account_number.toLowerCase().trim() : null;
        if (upiId) origKey = `UPI:${upiId}`;
        else if (accNo && accNo !== '') origKey = `ACC:${accNo}`;
        else origKey = (txn.recipient_name || 'Unknown').toUpperCase().replace(/[^A-Z0-9]/g, '');

        return origKey !== originalKeyToRemove;
      });

      if (updatedTxns.length === 0) return null;

      let newPaid = 0;
      let newReceived = 0;
      updatedTxns.forEach((t) => {
        if (t.amount < 0) newPaid += Math.abs(t.amount);
        else newReceived += t.amount;
      });

      const newIdentifiers = new Set();
      updatedTxns.forEach((txn) => {
        if (txn.upi_id) newIdentifiers.add(`UPI: ${txn.upi_id}`);
        if (txn.account_number) newIdentifiers.add(`A/C: ${txn.account_number}`);
      });

      return {
        ...prev,
        originalKeys: Array.from(newOriginalKeys),
        identifiers: Array.from(newIdentifiers),
        transactions: updatedTxns,
        totalPaid: newPaid,
        totalReceived: newReceived,
      };
    });

    try {
      const res = await authFetch('/api/aliases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ aliases: newAliases }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch (e) {
      console.error('Failed to remove alias', e);
      setAliases(prevAliases);
      setSelectedGroup(prevSelected);
      showAlert('Could not unlink this identifier. Changes were reverted.', 'Unlink Failed');
    }
  };

  const handleDeleteTransaction = async (transactionId) => {
    if (!transactionId) return;

    const prevPayments = payments;
    const prevSelected = selectedGroup;

    setPayments((prev) => prev.filter((t) => t.id !== transactionId));

    setSelectedGroup((prev) => {
      if (!prev) return prev;
      const updatedTxns = prev.transactions.filter((t) => t.id !== transactionId);
      if (updatedTxns.length === 0) return null;

      let newPaid = 0;
      let newReceived = 0;
      updatedTxns.forEach((t) => {
        if (t.amount < 0) newPaid += Math.abs(t.amount);
        else newReceived += t.amount;
      });

      return {
        ...prev,
        transactions: updatedTxns,
        totalPaid: newPaid,
        totalReceived: newReceived,
      };
    });

    try {
      const res = await authFetch(`/api/payments?id=${transactionId}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch (e) {
      console.error('Failed to delete transaction', e);
      setPayments(prevPayments);
      setSelectedGroup(prevSelected);
      showAlert('Could not delete the transaction. It has been restored.', 'Delete Failed');
    }
  };

  const handleSort = (key) => {
    setSortConfig((prev) => {
      if (prev.key === key) {
        if (prev.direction === 'desc') return { key, direction: 'asc' };
        return { key: 'volume', direction: 'desc' };
      }
      const defaultDir = key === 'alpha' ? 'asc' : 'desc';
      return { key, direction: defaultDir };
    });
  };

  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setUploading(true);
    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const data = new Uint8Array(evt.target.result);
        const workbook = XLSX.read(data, { type: 'array', raw: true });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const json = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true });

        const parsedTxns = parseStatement(json);

        if (parsedTxns.length === 0) {
          showAlert(
            'No valid transactions found in the file or layout not recognized.',
            'Upload Failed'
          );
          setUploading(false);
          return;
        }

        // Deduplicate by source_hash within the upload batch and chunk large uploads
        const dedupedByHash = new Map();
        for (const txn of parsedTxns) {
          if (txn?.source_hash) dedupedByHash.set(txn.source_hash, txn);
        }
        const uniqueTxns = Array.from(dedupedByHash.values());

        const CHUNK_SIZE = 250;
        for (let i = 0; i < uniqueTxns.length; i += CHUNK_SIZE) {
          const chunk = uniqueTxns.slice(i, i + CHUNK_SIZE);
          const res = await authFetch('/api/payments', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ transactions: chunk }),
          });

          if (!res.ok) {
            const err = await parseJsonResponse(res);
            throw new Error(err?.error || err?.message || `Upload failed (${res.status})`);
          }
        }

        const detectedProfile = parsedTxns[0].profile_id;
        if (detectedProfile !== 'Shri Vindvashini') {
          showAlert(
            `Synced ${uniqueTxns.length} transactions, though the uploaded statement profile (${detectedProfile || 'Unknown'}) differs from Shri Vindvashini. Please confirm this file is intentional.`,
            'Upload Complete (Profile Warning)'
          );
        } else {
          showAlert(`Successfully synced ${uniqueTxns.length} transactions!`, 'Upload Complete');
        }
        fetchData();
      } catch (err) {
        console.error('Upload error:', err);
        showAlert('Error processing file: ' + err.message, 'Upload Failed');
      } finally {
        setUploading(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const dynamicallyGroupedData = useMemo(() => {
    let filteredRaw = payments;
    if (appliedStartDate) {
      filteredRaw = filteredRaw.filter((p) => p.date >= appliedStartDate);
    }
    if (appliedEndDate) {
      filteredRaw = filteredRaw.filter((p) => p.date <= appliedEndDate);
    }
    return groupTransactions(filteredRaw, aliases) || [];
  }, [payments, aliases, appliedStartDate, appliedEndDate]);

  const { paginatedData, paginationInfo, summary } = useMemo(() => {
    let result = dynamicallyGroupedData;

    if (debouncedSearch) {
      const lowerSearch = debouncedSearch.toLowerCase();
      result = result.filter(
        (g) =>
          g.name.toLowerCase().includes(lowerSearch) ||
          g.identifiers.some((id) => id.toLowerCase().includes(lowerSearch))
      );
    }

    if (filterType === 'debit') {
      result = result.filter((g) => g.totalPaid > 0);
    } else if (filterType === 'credit') {
      result = result.filter((g) => g.totalReceived > 0);
    }

    result = [...result].sort((a, b) => {
      switch (sortConfig.key) {
        case 'debit':
          return sortConfig.direction === 'desc'
            ? b.totalPaid - a.totalPaid
            : a.totalPaid - b.totalPaid;
        case 'credit':
          return sortConfig.direction === 'desc'
            ? b.totalReceived - a.totalReceived
            : a.totalReceived - b.totalReceived;
        case 'recent': {
          const val = new Date(b.lastTransactionDate || 0) - new Date(a.lastTransactionDate || 0);
          return sortConfig.direction === 'desc' ? val : -val;
        }
        case 'alpha':
          return sortConfig.direction === 'asc'
            ? a.name.localeCompare(b.name)
            : b.name.localeCompare(a.name);
        case 'volume':
        default: {
          const volB = b.totalPaid + b.totalReceived;
          const volA = a.totalPaid + a.totalReceived;
          return sortConfig.direction === 'desc' ? volB - volA : volA - volB;
        }
      }
    });

    const summaryData = {
      totalPaid: filterType === 'credit' ? 0 : result.reduce((s, g) => s + g.totalPaid, 0),
      totalReceived: filterType === 'debit' ? 0 : result.reduce((s, g) => s + g.totalReceived, 0),
      totalPayees: result.length,
    };

    const totalItems = result.length;
    const totalPages = Math.ceil(totalItems / pageSize) || 1;
    const currentPage = Math.max(1, Math.min(page, totalPages));
    const startIndex = (currentPage - 1) * pageSize;
    const paginatedSlice = result.slice(startIndex, startIndex + pageSize);

    return {
      paginatedData: paginatedSlice,
      paginationInfo: { currentPage, totalPages, totalItems, pageSize },
      summary: summaryData,
    };
  }, [dynamicallyGroupedData, debouncedSearch, filterType, sortConfig, page, pageSize]);

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 p-3 md:p-6 w-full">
      <div className="max-w-6xl mx-auto space-y-4 md:space-y-6">
        <PageHeader
          title="Payee Directory"
          subtitle="Grouped analysis of your bank statements (.psv, .csv, .xls, .xlsx)"
          actions={
            <>
              <input
                id="ledger-file-upload"
                name="statementFile"
                type="file"
                accept=".psv,.csv,.xls,.xlsx"
                className="hidden"
                ref={fileInputRef}
                onChange={handleFileUpload}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="inline-flex items-center gap-2 px-4 py-2 bg-yellow-400 hover:bg-yellow-300 text-slate-900 font-bold rounded-lg transition-colors shadow-sm border border-yellow-500/40 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                {uploading ? 'Syncing...' : 'Import'}
              </button>
            </>
          }
        />

        {fetchError ? (
          <StatusFeedback
            type="error"
            title="Unable to load payee ledger"
            message={fetchError}
            actionLabel="Retry"
            onAction={fetchData}
          />
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 md:gap-4">
              <StatCard
                label="Total Debit (Filtered)"
                value={formatCurrency(summary.totalPaid)}
                icon={<ArrowUpRight className="w-5 h-5" aria-hidden="true" />}
                iconClassName="bg-red-100 text-red-700"
              />
              <StatCard
                label="Total Credit (Filtered)"
                value={formatCurrency(summary.totalReceived)}
                icon={<ArrowDownLeft className="w-5 h-5" aria-hidden="true" />}
                iconClassName="bg-emerald-100 text-emerald-700"
              />
              <StatCard
                label="Total Payees"
                value={summary.totalPayees}
                icon={<Users className="w-5 h-5" aria-hidden="true" />}
                iconClassName="bg-yellow-100 text-yellow-800"
              />
            </div>

            <div
              ref={tableTopRef}
              className="scroll-mt-6 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col"
            >
              <LedgerToolbar
                search={search}
                onSearchChange={setSearch}
                startDate={startDate}
                endDate={endDate}
                appliedStartDate={appliedStartDate}
                appliedEndDate={appliedEndDate}
                onStartDateChange={setStartDate}
                onEndDateChange={setEndDate}
                onApplyDateFilter={() => {
                  setAppliedStartDate(startDate);
                  setAppliedEndDate(endDate);
                  setPage(1);
                }}
                onClearDateFilter={() => {
                  setStartDate('');
                  setEndDate('');
                  setAppliedStartDate('');
                  setAppliedEndDate('');
                }}
                onApplyPreset={(start, end) => {
                  setStartDate(start);
                  setEndDate(end);
                  setAppliedStartDate(start);
                  setAppliedEndDate(end);
                  setPage(1);
                }}
                filterType={filterType}
                onFilterTypeChange={(val) => {
                  setFilterType(val);
                  setPage(1);
                }}
                sortConfig={sortConfig}
                onMobileSortChange={(nextSort) => {
                  setSortConfig(nextSort);
                  setPage(1);
                }}
                page={page}
                totalPages={paginationInfo.totalPages}
                onPageChange={setPage}
              />

              <PayeeList
                loading={loading}
                paginatedData={paginatedData}
                filterType={filterType}
                sortConfig={sortConfig}
                onSort={handleSort}
                onSelectGroup={setSelectedGroup}
              />

              {/* Bottom Pagination Controls */}
              <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row justify-between items-center gap-4 text-sm text-slate-700">
                <div className="text-xs sm:text-sm text-center sm:text-left w-full sm:w-auto tabular-nums">
                  Showing {paginatedData.length > 0 ? (page - 1) * pageSize + 1 : 0} to{' '}
                  {(page - 1) * pageSize + paginatedData.length} of {paginationInfo.totalItems}{' '}
                  payees
                </div>
                <div className="flex flex-col sm:flex-row items-center gap-3 w-full sm:w-auto">
                  <label htmlFor="ledger-page-size" className="sr-only">
                    Payees per page
                  </label>
                  <select
                    id="ledger-page-size"
                    name="pageSize"
                    value={pageSize}
                    onChange={(e) => setPageSize(Number(e.target.value))}
                    className="h-9 w-full sm:w-auto px-3 border border-slate-300 rounded-lg text-sm font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-yellow-500 focus:border-yellow-500 bg-white shadow-sm cursor-pointer"
                  >
                    <option value={15}>15 per page</option>
                    <option value={30}>30 per page</option>
                    <option value={50}>50 per page</option>
                  </select>

                  <div className="flex items-center bg-white border border-slate-300 rounded-lg shadow-sm w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page === 1 || loading}
                      aria-label="Previous page"
                      title="Previous Page"
                      className="flex-1 sm:flex-none h-9 w-9 border-r border-slate-200 hover:bg-slate-50 disabled:opacity-40 text-slate-700 flex justify-center items-center rounded-l-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <span className="px-4 py-1.5 text-xs font-bold text-slate-700 whitespace-nowrap text-center flex-grow sm:flex-grow-0 tabular-nums">
                      Page {page} of {paginationInfo.totalPages}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPage((p) => Math.min(paginationInfo.totalPages, p + 1))}
                      disabled={page === paginationInfo.totalPages || loading}
                      aria-label="Next page"
                      title="Next Page"
                      className="flex-1 sm:flex-none h-9 w-9 border-l border-slate-200 hover:bg-slate-50 disabled:opacity-40 text-slate-700 flex justify-center items-center rounded-r-lg transition-colors cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ChevronRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}

        <PayeeDetailModal
          group={selectedGroup}
          aliases={aliases}
          onClose={() => setSelectedGroup(null)}
          onSaveAlias={handleSaveAlias}
          onRemoveAlias={handleRemoveAlias}
          onDeleteTransaction={handleDeleteTransaction}
          confirmAction={confirmAction}
        />

        <Modal
          open={Boolean(dialog)}
          onClose={() => setDialog(null)}
          titleId="ledger-dialog-title"
          maxWidth="max-w-sm"
          zIndexClass="z-[100]"
        >
          {dialog && (
            <>
              <div className="p-6">
                <h2 id="ledger-dialog-title" className="text-lg font-bold text-slate-900 mb-2">
                  {dialog.title}
                </h2>
                <p className="text-slate-600 text-sm leading-relaxed">{dialog.message}</p>
              </div>
              <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-3">
                {dialog.type === 'confirm' && (
                  <button
                    type="button"
                    onClick={() => setDialog(null)}
                    className="px-4 py-2 bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 font-bold rounded-lg text-sm transition-colors shadow-sm cursor-pointer"
                  >
                    {dialog.cancelText || 'Cancel'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (dialog.onConfirm) dialog.onConfirm();
                    setDialog(null);
                  }}
                  className={`px-4 py-2 font-bold rounded-lg text-sm shadow-sm transition-colors cursor-pointer ${
                    dialog.isDestructive
                      ? 'bg-red-600 hover:bg-red-700 text-white'
                      : 'bg-yellow-400 hover:bg-yellow-300 text-slate-900 border border-yellow-500/40'
                  }`}
                >
                  {dialog.confirmText || 'OK'}
                </button>
              </div>
            </>
          )}
        </Modal>
      </div>
    </div>
  );
}

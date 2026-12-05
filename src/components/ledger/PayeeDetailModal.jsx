import React, { useEffect, useState } from 'react';
import { History, Pencil, Trash2, X } from 'lucide-react';
import { Modal } from '../ui/Modal';
import {
  formatCurrency,
  formatLedgerDate,
  formatLedgerTime,
} from '../../utils/ledgerFormatters';

export function PayeeDetailModal({
  group,
  aliases,
  onClose,
  onSaveAlias,
  onRemoveAlias,
  onDeleteTransaction,
  confirmAction,
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState('');

  useEffect(() => {
    if (group) {
      setEditName(group.name);
      setIsEditing(false);
    }
  }, [group]);

  const handleSave = () => {
    const trimmed = editName.trim();
    if (!trimmed || !group) return;
    onSaveAlias(group.originalKeys, trimmed);
    setIsEditing(false);
  };

  return (
    <Modal
      open={Boolean(group)}
      onClose={onClose}
      titleId="payee-modal-title"
      maxWidth="max-w-2xl"
    >
      {group && (
        <>
          {/* Modal Header */}
          <div className="shrink-0 flex justify-between items-start sm:items-center gap-2 p-4 border-b border-slate-100 bg-slate-50">
            <div className="flex-1 min-w-0 flex items-center gap-2">
              {isEditing ? (
                <div className="flex flex-wrap sm:flex-nowrap w-full items-center gap-2 min-w-0">
                  <label htmlFor="payee-rename-input" className="sr-only">
                    Payee display name
                  </label>
                  <input
                    id="payee-rename-input"
                    name="payeeRename"
                    autoFocus
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSave();
                      if (e.key === 'Escape') {
                        e.stopPropagation();
                        setIsEditing(false);
                      }
                    }}
                    className="flex-1 min-w-0 basis-full sm:basis-auto font-semibold text-slate-900 text-base sm:text-lg px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white focus:border-yellow-500 focus:ring-2 focus:ring-yellow-400/30 outline-none"
                    placeholder="Enter custom name..."
                  />
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={handleSave}
                      disabled={!editName.trim()}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold rounded-lg text-sm transition-colors shadow-sm cursor-pointer disabled:cursor-not-allowed"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditName(group.name);
                        setIsEditing(false);
                      }}
                      className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold rounded-lg text-sm transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <h2
                    id="payee-modal-title"
                    className="font-bold text-slate-900 text-base sm:text-lg truncate"
                  >
                    {group.name}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setIsEditing(true)}
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-yellow-100 transition-colors cursor-pointer shrink-0"
                    aria-label="Rename payee"
                    title="Rename payee"
                  >
                    <Pencil className="w-4 h-4" aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close payee details"
              title="Close"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          {/* Scrollable Modal Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 sm:gap-6 bg-slate-50 rounded-xl p-4 border border-slate-200/80">
              <div className="shrink-0">
                <p className="text-xs text-slate-600 uppercase font-bold tracking-wider mb-1 whitespace-nowrap">
                  Total Debit
                </p>
                <p className="text-2xl font-black text-red-600 tabular-nums whitespace-nowrap">
                  {formatCurrency(group.totalPaid)}
                </p>
              </div>
              <div className="shrink-0">
                <p className="text-xs text-slate-600 uppercase font-bold tracking-wider mb-1 whitespace-nowrap">
                  Total Credit
                </p>
                <p className="text-2xl font-black text-emerald-700 tabular-nums whitespace-nowrap">
                  {formatCurrency(group.totalReceived)}
                </p>
              </div>
              <div className="flex-1 min-w-0 md:pl-4 md:border-l md:border-slate-200">
                <p className="text-xs text-slate-600 uppercase font-bold tracking-wider mb-2 whitespace-nowrap">
                  Known Identifiers
                </p>
                <div className="flex flex-wrap gap-2 max-h-24 overflow-y-auto pr-1">
                  {group.originalKeys && group.originalKeys.length > 0 ? (
                    group.originalKeys.map((origKey) => {
                      const isAliased = aliases && aliases[origKey] !== undefined;
                      return (
                        <div
                          key={origKey}
                          className="inline-flex items-center bg-white border border-slate-200 rounded-md shadow-sm overflow-hidden max-w-full"
                        >
                          <span className="px-2 py-1 text-slate-800 text-xs font-mono truncate">
                            {origKey}
                          </span>
                          {isAliased && (
                            <button
                              type="button"
                              onClick={() => {
                                confirmAction({
                                  title: 'Unlink Identifier',
                                  message:
                                    'Are you sure you want to unlink this identifier? It will be separated back into its own group.',
                                  isDestructive: true,
                                  confirmText: 'Unlink',
                                  onConfirm: () => onRemoveAlias(origKey),
                                });
                              }}
                              className="px-2 py-1.5 bg-slate-50 hover:bg-red-50 text-slate-500 hover:text-red-600 border-l border-slate-200 transition-colors cursor-pointer"
                              aria-label={`Unlink identifier ${origKey}`}
                              title="Unlink this identifier"
                            >
                              <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <span className="text-xs text-slate-500">—</span>
                  )}
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
                <History className="w-4 h-4 text-slate-600" aria-hidden="true" />
                Transaction History ({group.transactions.length})
              </h3>

              <div className="max-h-[45dvh] overflow-y-auto overflow-x-hidden border border-slate-200 rounded-xl">
                {/* Desktop Table View */}
                <table className="hidden md:table w-full text-sm table-fixed">
                  <thead className="bg-slate-50 sticky top-0 shadow-sm z-10">
                    <tr>
                      <th className="w-[24%] text-left px-4 py-2.5 text-xs font-bold text-slate-600 uppercase">
                        Date
                      </th>
                      <th className="w-[54%] text-left px-4 py-2.5 text-xs font-bold text-slate-600 uppercase">
                        Details
                      </th>
                      <th className="w-[22%] text-right px-4 py-2.5 text-xs font-bold text-slate-600 uppercase">
                        Amount
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {group.transactions.map((txn) => {
                      const isPaid = txn.amount < 0;
                      const formattedDate = formatLedgerDate(txn.date);
                      return (
                        <tr
                          key={txn.id || txn.transaction_id}
                          className="hover:bg-slate-50 group"
                        >
                          <td className="px-4 py-3 font-medium text-slate-700 whitespace-nowrap">
                            {formattedDate}
                            <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                              {formatLedgerTime(txn.time)}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-start gap-2">
                              <span className="mt-0.5 shrink-0 px-1.5 py-0.5 bg-slate-100 border border-slate-200 text-slate-700 text-[11px] rounded font-bold">
                                {txn.upi_id ? 'UPI' : 'A/C'}
                              </span>
                              <span className="text-xs text-slate-700 whitespace-normal break-all leading-relaxed">
                                {txn.remarks}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-2">
                              <span
                                className={`font-bold tabular-nums ${
                                  isPaid ? 'text-red-600' : 'text-emerald-700'
                                }`}
                              >
                                {isPaid ? '-' : '+'}
                                {formatCurrency(Math.abs(txn.amount))}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  confirmAction({
                                    title: 'Delete Transaction',
                                    message:
                                      'Are you sure you want to permanently delete this transaction? This cannot be undone.',
                                    isDestructive: true,
                                    confirmText: 'Delete',
                                    onConfirm: () => onDeleteTransaction(txn.id),
                                  });
                                }}
                                aria-label={`Delete transaction from ${formattedDate}`}
                                title="Delete Transaction"
                                className="text-slate-400 hover:text-red-600 focus-visible:text-red-600 transition-opacity opacity-100 md:opacity-0 md:group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 p-1.5 rounded-md hover:bg-red-50 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                {/* Mobile Card View */}
                <div className="md:hidden divide-y divide-slate-100">
                  {group.transactions.map((txn) => {
                    const isPaid = txn.amount < 0;
                    const formattedDate = formatLedgerDate(txn.date);
                    return (
                      <div
                        key={txn.id || txn.transaction_id}
                        className="p-3.5 bg-white flex flex-col gap-2.5"
                      >
                        <div className="flex justify-between items-start gap-2">
                          <div>
                            <p className="font-semibold text-sm text-slate-800 leading-none">
                              {formattedDate}
                            </p>
                            <p className="text-xs text-slate-500 mt-1 tabular-nums">
                              {formatLedgerTime(txn.time)}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`font-bold text-base tabular-nums ${
                                isPaid ? 'text-red-600' : 'text-emerald-700'
                              }`}
                            >
                              {isPaid ? '-' : '+'}
                              {formatCurrency(Math.abs(txn.amount))}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                confirmAction({
                                  title: 'Delete Transaction',
                                  message:
                                    'Are you sure you want to permanently delete this transaction? This cannot be undone.',
                                  isDestructive: true,
                                  confirmText: 'Delete',
                                  onConfirm: () => onDeleteTransaction(txn.id),
                                });
                              }}
                              aria-label={`Delete transaction from ${formattedDate}`}
                              title="Delete Transaction"
                              className="inline-flex items-center justify-center w-9 h-9 text-slate-500 hover:text-red-600 transition-colors rounded-lg hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                        <div className="flex items-start gap-2 bg-slate-50 p-2.5 rounded-lg border border-slate-200/70 min-w-0">
                          <span className="shrink-0 px-1.5 py-0.5 bg-white border border-slate-200 text-slate-700 text-[11px] rounded font-bold uppercase">
                            {txn.upi_id ? 'UPI' : 'A/C'}
                          </span>
                          <span className="text-xs text-slate-700 leading-relaxed break-all min-w-0">
                            {txn.remarks}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </Modal>
  );
}

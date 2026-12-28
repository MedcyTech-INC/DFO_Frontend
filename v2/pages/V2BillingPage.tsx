import React, { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Loader2, ReceiptText } from 'lucide-react';
import { apiV2, V2BillingPayment } from '../../lib/api-v2';
import { ExcelGrid, GridColumn } from '../components/ExcelGrid';

export const BILLING_COLUMNS: GridColumn[] = [
    { key: 'bill_date', label: 'Bill Date', type: 'date', width: '125px' },
    { key: 'invoice_number', label: 'Invoice #', width: '170px', placeholder: 'Auto INV-...' },
    { key: 'patient_name', label: 'Patient Name', width: '170px' },
    { key: 'service_name', label: 'Service / Item', width: '180px' },
    { key: 'category', label: 'Category', width: '120px' },
    { key: 'quantity', label: 'Qty', type: 'number', width: '65px' },
    { key: 'unit_price', label: 'Unit Price', type: 'number', width: '100px' },
    { key: 'discount_pct', label: 'Disc %', type: 'number', width: '75px' },
    { key: 'tax_pct', label: 'Tax %', type: 'number', width: '75px' },
    { key: 'line_total', label: 'Total', type: 'number', width: '100px' },
    { key: 'paid_amount', label: 'Paid', type: 'number', width: '100px' },
    { key: 'status', label: 'Status', type: 'select', options: ['unpaid', 'partial', 'paid', 'void'], width: '100px' },
    { key: 'payment_mode', label: 'Mode', type: 'select', options: ['', 'Cash', 'UPI', 'Card', 'Bank Transfer', 'Insurance'], width: '120px' },
    { key: 'notes', label: 'Notes', width: '180px' },
];

type StatusFilter = 'all' | 'unpaid' | 'partial' | 'paid' | 'void';

const PAYMENT_MODE_OPTIONS = [
    { value: 'cash', label: 'Cash' },
    { value: 'upi', label: 'UPI' },
    { value: 'card', label: 'Card' },
    { value: 'bank_transfer', label: 'Bank Transfer' },
    { value: 'insurance', label: 'Insurance' },
];

const formatInr = (val: number) =>
    `₹${Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const formatModeLabel = (mode?: string | null) => {
    const key = String(mode || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    const found = PAYMENT_MODE_OPTIONS.find((m) => m.value === key);
    return found ? found.label : (mode || '—');
};

const getStatusBadgeClass = (status: string) => {
    switch (String(status || '').toLowerCase()) {
        case 'paid':
            return 'bg-emerald-100 text-emerald-800 border-emerald-200';
        case 'partial':
            return 'bg-amber-100 text-amber-800 border-amber-200';
        case 'void':
            return 'bg-slate-200 text-slate-600 border-slate-300';
        default:
            return 'bg-rose-100 text-rose-800 border-rose-200';
    }
};

function readIsAdmin(): boolean {
    try {
        const raw = localStorage.getItem('user');
        if (!raw) return false;
        const user = JSON.parse(raw);
        const role = String(user?.role || user?.designation || '').toLowerCase();
        return Boolean(user?.is_org_admin || user?.is_clinic_admin || role.includes('admin'));
    } catch {
        return false;
    }
}

interface BillingPaymentsPanelProps {
    bill: Record<string, any>;
    payments: V2BillingPayment[];
    loading: boolean;
    isAdmin: boolean;
    onRecorded: (payment: V2BillingPayment, updatedBill: Record<string, any>) => void;
}

const BillingPaymentsPanel: React.FC<BillingPaymentsPanelProps> = ({
    bill,
    payments,
    loading,
    isAdmin,
    onRecorded,
}) => {
    const lineTotal = Number(bill.line_total || 0);
    const paidAmount = Number(bill.paid_amount || 0);
    const balance = Number(bill.balance ?? Math.max(0, lineTotal - paidAmount));
    const status = String(bill.status || 'unpaid').toLowerCase();
    const isVoid = status === 'void';
    const canRecordPayment = !isVoid && balance > 0;
    const canIssueRefund = !isVoid && isAdmin && paidAmount > 0;

    const [entryType, setEntryType] = useState<'payment' | 'refund'>(canRecordPayment ? 'payment' : 'refund');
    const [amount, setAmount] = useState<string>(canRecordPayment ? String(balance) : '');
    const [mode, setMode] = useState<string>('upi');
    const [paidDate, setPaidDate] = useState<string>(new Date().toISOString().slice(0, 10));
    const [referenceNo, setReferenceNo] = useState<string>('');
    const [notes, setNotes] = useState<string>('');
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (canRecordPayment && entryType === 'payment') {
            setAmount(String(balance));
        } else if (!canRecordPayment && canIssueRefund) {
            setEntryType('refund');
            setAmount('');
        }
    }, [bill.id, balance, canRecordPayment, canIssueRefund]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const numericAmount = Number(amount);
        if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
            toast.error('Enter an amount greater than 0');
            return;
        }
        try {
            setSubmitting(true);
            const res = await apiV2.recordBillingPayment(bill.id, {
                entry_type: entryType,
                amount: numericAmount,
                payment_mode: mode,
                paid_date: paidDate,
                reference_no: referenceNo.trim() || undefined,
                notes: notes.trim() || undefined,
            });
            toast.success(
                entryType === 'refund'
                    ? `Refund of ${formatInr(numericAmount)} recorded`
                    : `Payment of ${formatInr(numericAmount)} recorded`,
            );
            setReferenceNo('');
            setNotes('');
            onRecorded(res.payment, res.data);
        } catch (err: any) {
            toast.error(err?.message || 'Failed to record payment');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="px-5 py-4 space-y-3 bg-slate-50/90">
            {/* Sub-header */}
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                    <ReceiptText size={14} className="text-emerald-700" />
                    <span className="text-xs font-bold text-slate-800">
                        Partial Payments &amp; Receipts — {bill.invoice_number || 'Bill'}
                    </span>
                    <span className="text-[11px] text-slate-500">({payments.length} receipt{payments.length === 1 ? '' : 's'})</span>
                </div>
                <div className="flex items-center gap-4 text-xs">
                    <span className="text-slate-500">
                        Total: <strong className="text-slate-900">{formatInr(lineTotal)}</strong>
                    </span>
                    <span className="text-slate-500">
                        Paid: <strong className="text-emerald-700">{formatInr(paidAmount)}</strong>
                    </span>
                    <span className="text-slate-500">
                        Balance Due:{' '}
                        <strong className={balance > 0 ? 'text-rose-600' : 'text-emerald-700'}>
                            {formatInr(balance)}
                        </strong>
                    </span>
                </div>
            </div>

            {/* Receipts list */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                {loading ? (
                    <div className="px-4 py-3 text-xs text-slate-500 flex items-center gap-2">
                        <Loader2 size={13} className="animate-spin text-emerald-600" />
                        Loading payment receipts...
                    </div>
                ) : payments.length === 0 ? (
                    <div className="px-4 py-3 text-xs text-slate-400">
                        No payment receipts recorded in <code>billing_payments</code> for this bill yet.
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs border-collapse">
                            <thead className="bg-slate-100/80 border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-500">
                                <tr>
                                    <th className="px-3 py-1.5 font-bold">Receipt #</th>
                                    <th className="px-3 py-1.5 font-bold">Date</th>
                                    <th className="px-3 py-1.5 font-bold">Type</th>
                                    <th className="px-3 py-1.5 font-bold">Mode</th>
                                    <th className="px-3 py-1.5 font-bold text-right">Amount</th>
                                    <th className="px-3 py-1.5 font-bold">Ref #</th>
                                    <th className="px-3 py-1.5 font-bold">Collected By</th>
                                    <th className="px-3 py-1.5 font-bold">Notes</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {payments.map((p) => {
                                    const isRefund = p.entry_type === 'refund';
                                    return (
                                        <tr key={p.id} className="hover:bg-slate-50">
                                            <td className="px-3 py-1.5 font-mono text-[11px] text-slate-700">{p.receipt_number || '—'}</td>
                                            <td className="px-3 py-1.5 text-slate-600">{p.paid_date ? String(p.paid_date).slice(0, 10) : '—'}</td>
                                            <td className="px-3 py-1.5">
                                                <span
                                                    className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                                                        isRefund
                                                            ? 'bg-rose-100 text-rose-700'
                                                            : 'bg-emerald-100 text-emerald-700'
                                                    }`}
                                                >
                                                    {p.entry_type}
                                                </span>
                                            </td>
                                            <td className="px-3 py-1.5 text-slate-700">{formatModeLabel(p.payment_mode)}</td>
                                            <td className={`px-3 py-1.5 text-right font-bold ${isRefund ? 'text-rose-600' : 'text-emerald-700'}`}>
                                                {isRefund ? `-${formatInr(p.amount)}` : `+${formatInr(p.amount)}`}
                                            </td>
                                            <td className="px-3 py-1.5 text-slate-500 font-mono text-[11px]">{p.reference_no || '—'}</td>
                                            <td className="px-3 py-1.5 text-slate-600">{p.collected_by_name || '—'}</td>
                                            <td className="px-3 py-1.5 text-slate-500">{p.notes || '—'}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Inline record form */}
            {isVoid ? (
                <div className="text-[11px] text-slate-500 italic">This bill is voided — payments and refunds are disabled.</div>
            ) : !canRecordPayment && !canIssueRefund ? (
                <div className="text-[11px] font-semibold text-emerald-700">This bill is fully paid.</div>
            ) : (
                <form
                    onSubmit={handleSubmit}
                    className="flex flex-wrap items-end gap-2 bg-white border border-emerald-200 rounded-xl p-3"
                >
                    <label className="flex flex-col gap-1 text-[10px] font-bold text-slate-500 uppercase">
                        Type
                        <select
                            value={entryType}
                            onChange={(e) => {
                                const next = e.target.value as 'payment' | 'refund';
                                setEntryType(next);
                                setAmount(next === 'payment' && canRecordPayment ? String(balance) : '');
                            }}
                            className="px-2 py-1.5 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 bg-white outline-none focus:border-emerald-500"
                        >
                            {canRecordPayment && <option value="payment">Payment</option>}
                            {canIssueRefund && <option value="refund">Refund</option>}
                        </select>
                    </label>

                    <label className="flex flex-col gap-1 text-[10px] font-bold text-slate-500 uppercase">
                        Amount (₹)
                        <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            max={entryType === 'payment' ? balance : paidAmount}
                            value={amount}
                            onChange={(e) => setAmount(e.target.value)}
                            placeholder="0.00"
                            required
                            className="w-28 px-2 py-1.5 border border-slate-200 rounded-lg text-xs font-semibold text-slate-900 outline-none focus:border-emerald-500"
                        />
                    </label>

                    <label className="flex flex-col gap-1 text-[10px] font-bold text-slate-500 uppercase">
                        Mode
                        <select
                            value={mode}
                            onChange={(e) => setMode(e.target.value)}
                            className="px-2 py-1.5 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 bg-white outline-none focus:border-emerald-500"
                        >
                            {PAYMENT_MODE_OPTIONS.map((m) => (
                                <option key={m.value} value={m.value}>{m.label}</option>
                            ))}
                        </select>
                    </label>

                    <label className="flex flex-col gap-1 text-[10px] font-bold text-slate-500 uppercase">
                        Date
                        <input
                            type="date"
                            value={paidDate}
                            onChange={(e) => setPaidDate(e.target.value)}
                            className="px-2 py-1.5 border border-slate-200 rounded-lg text-xs text-slate-800 outline-none focus:border-emerald-500"
                        />
                    </label>

                    <label className="flex flex-col gap-1 text-[10px] font-bold text-slate-500 uppercase">
                        Ref #
                        <input
                            type="text"
                            value={referenceNo}
                            onChange={(e) => setReferenceNo(e.target.value)}
                            placeholder="UTR / txn id"
                            className="w-32 px-2 py-1.5 border border-slate-200 rounded-lg text-xs text-slate-800 outline-none focus:border-emerald-500"
                        />
                    </label>

                    <label className="flex flex-col gap-1 text-[10px] font-bold text-slate-500 uppercase flex-1 min-w-[140px]">
                        Note
                        <input
                            type="text"
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder="Optional receipt note"
                            className="px-2 py-1.5 border border-slate-200 rounded-lg text-xs text-slate-800 outline-none focus:border-emerald-500"
                        />
                    </label>

                    <button
                        type="submit"
                        disabled={submitting}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-bold text-white transition-colors shrink-0 ${
                            entryType === 'refund'
                                ? 'bg-rose-600 hover:bg-rose-700 disabled:bg-rose-300'
                                : 'bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300'
                        }`}
                    >
                        {submitting
                            ? 'Saving...'
                            : `${entryType === 'refund' ? 'Refund' : 'Record'} ${Number(amount) > 0 ? formatInr(Number(amount)) : ''}`}
                    </button>
                </form>
            )}
        </div>
    );
};

export const V2BillingPage: React.FC = () => {
    const [rows, setRows] = useState<Record<string, any>[]>([]);
    const [loading, setLoading] = useState(false);
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
    const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
    const [paymentsByBillId, setPaymentsByBillId] = useState<Record<string, V2BillingPayment[]>>({});
    const [loadingPaymentsId, setLoadingPaymentsId] = useState<string | null>(null);
    const isAdmin = useMemo(() => readIsAdmin(), []);

    const loadRows = useCallback(async (q?: string) => {
        try {
            setLoading(true);
            const res = await apiV2.list('billing', { limit: 500, search: q });
            setRows(res.data || []);
        } catch (err: any) {
            toast.error(err?.message || 'Failed to load billing');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        const timer = setTimeout(() => {
            loadRows(search);
        }, 250);
        return () => clearTimeout(timer);
    }, [search, loadRows]);

    const columns = useMemo<GridColumn[]>(() => {
        const result: GridColumn[] = [];
        for (const col of BILLING_COLUMNS) {
            if (col.key === 'status') {
                result.push({
                    ...col,
                    emptyOptionLabel: 'Auto',
                });
                continue;
            }
            result.push(col);
            if (col.key === 'paid_amount') {
                result.push({
                    key: 'balance',
                    label: 'Balance',
                    type: 'number',
                    readOnly: true,
                    width: '100px',
                });
            }
        }
        return result;
    }, []);

    const filteredRows = useMemo(() => {
        if (statusFilter === 'all') return rows;
        return rows.filter((r) => String(r.status || 'unpaid').toLowerCase() === statusFilter);
    }, [rows, statusFilter]);

    const summary = useMemo(() => {
        let totalBilled = 0;
        let totalCollected = 0;
        let pendingDue = 0;
        let pendingCount = 0;
        for (const r of rows) {
            const st = String(r.status || 'unpaid').toLowerCase();
            if (st === 'void') continue;
            const total = Number(r.line_total || 0);
            const paid = Number(r.paid_amount || 0);
            const bal = Number(r.balance ?? Math.max(0, total - paid));
            totalBilled += total;
            totalCollected += paid;
            pendingDue += bal;
            if (bal > 0) pendingCount += 1;
        }
        return { totalBilled, totalCollected, pendingDue, pendingCount };
    }, [rows]);

    const fetchPaymentsForBill = useCallback(async (billId: string) => {
        try {
            setLoadingPaymentsId(billId);
            const res = await apiV2.getBillingPayments(billId);
            setPaymentsByBillId((prev) => ({ ...prev, [billId]: res.data || [] }));
        } catch (err: any) {
            toast.error(err?.message || 'Failed to load payment receipts');
        } finally {
            setLoadingPaymentsId((prev) => (prev === billId ? null : prev));
        }
    }, []);

    const handleToggleExpandRow = useCallback(
        (row: Record<string, any>) => {
            if (!row?.id) return;
            if (expandedRowId === row.id) {
                setExpandedRowId(null);
                return;
            }
            setExpandedRowId(row.id);
            if (!paymentsByBillId[row.id]) {
                fetchPaymentsForBill(row.id);
            }
        },
        [expandedRowId, paymentsByBillId, fetchPaymentsForBill],
    );

    const handleUpdateCell = async (rowId: string, key: string, value: any) => {
        const res = await apiV2.update('billing', rowId, { [key]: value });
        setRows((prev) => prev.map((r) => (r.id === rowId ? { ...r, ...res.data } : r)));
    };

    const handleUpdateRow = async (rowId: string, patch: Record<string, any>) => {
        const res = await apiV2.update('billing', rowId, patch);
        setRows((prev) => prev.map((r) => (r.id === rowId ? { ...r, ...res.data } : r)));
    };

    const handleCreateRow = async (newRow: Record<string, any>) => {
        const res = await apiV2.create('billing', newRow);
        setRows((prev) => [res.data, ...prev]);
    };

    const handleDeleteRow = async (rowId: string) => {
        if (!window.confirm('Delete this bill row?')) return;
        await apiV2.remove('billing', rowId);
        setRows((prev) => prev.filter((r) => r.id !== rowId));
        if (expandedRowId === rowId) setExpandedRowId(null);
    };

    const handleImportRows = async (imported: Record<string, any>[], overwrite: boolean) => {
        const res = await apiV2.importRows('billing', imported, overwrite);
        await loadRows(search);
        setPaymentsByBillId({});
        return res;
    };

    const handlePaymentRecorded = useCallback((billId: string, payment: V2BillingPayment, updatedBill: Record<string, any>) => {
        setRows((prev) => prev.map((r) => (r.id === billId ? { ...r, ...updatedBill } : r)));
        setPaymentsByBillId((prev) => ({
            ...prev,
            [billId]: [payment, ...(prev[billId] || [])],
        }));
    }, []);

    return (
        <ExcelGrid
            title="Billing Ledger (v2)"
            subtitle="Expand any bill row (▸) to view receipts or record partial payments & refunds in billing_payments"
            exportFileName="opdesk-v2-billing"
            columns={columns}
            rows={filteredRows}
            loading={loading}
            searchValue={search}
            onSearchChange={setSearch}
            onRefresh={() => {
                setPaymentsByBillId({});
                loadRows(search);
                if (expandedRowId) fetchPaymentsForBill(expandedRowId);
            }}
            onUpdateCell={handleUpdateCell}
            onUpdateRow={handleUpdateRow}
            onCreateRow={handleCreateRow}
            onDeleteRow={handleDeleteRow}
            onImportRows={handleImportRows}
            expandedRowId={expandedRowId}
            onToggleExpandRow={handleToggleExpandRow}
            expandColumnLabel="Pay"
            expandOnRowClick
            getRowExpandBadge={(row) => {
                const count = Number(row.payment_count || 0);
                return count > 0 ? <span>{count}</span> : null;
            }}
            renderExpandedRow={(row) => (
                <BillingPaymentsPanel
                    bill={row}
                    payments={paymentsByBillId[row.id] || []}
                    loading={loadingPaymentsId === row.id}
                    isAdmin={isAdmin}
                    onRecorded={(payment, updatedBill) => handlePaymentRecorded(row.id, payment, updatedBill)}
                />
            )}
            renderCell={(col, row, displayVal) => {
                if (col.key === 'status') {
                    return (
                        <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${getStatusBadgeClass(
                                row.status,
                            )}`}
                        >
                            {displayVal || 'unpaid'}
                        </span>
                    );
                }
                if (col.key === 'balance') {
                    const bal = Number(row.balance || 0);
                    return (
                        <span
                            className={`font-bold ${bal > 0 ? 'text-rose-600' : 'text-emerald-700'}`}
                        >
                            {formatInr(bal)}
                        </span>
                    );
                }
                if (col.key === 'payment_mode') {
                    return <span className="block truncate max-w-[140px]">{formatModeLabel(displayVal)}</span>;
                }
                return (
                    <span className="block min-h-[18px] truncate max-w-[240px]">
                        {displayVal}
                    </span>
                );
            }}
            defaultNewRow={{
                bill_date: new Date().toISOString().slice(0, 10),
                quantity: 1,
                discount_pct: 0,
                tax_pct: 0,
                status: '',
                payment_mode: 'Cash',
            }}
            extraHeader={
                <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3">
                            <p className="text-[11px] font-bold text-slate-400 uppercase">Total Billed</p>
                            <p className="text-lg font-black text-slate-900">{formatInr(summary.totalBilled)}</p>
                        </div>
                        <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3">
                            <p className="text-[11px] font-bold text-slate-400 uppercase">Total Collected</p>
                            <p className="text-lg font-black text-emerald-600">{formatInr(summary.totalCollected)}</p>
                        </div>
                        <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3">
                            <p className="text-[11px] font-bold text-slate-400 uppercase">Pending Due</p>
                            <p className="text-lg font-black text-rose-600">{formatInr(summary.pendingDue)}</p>
                            <p className="text-[11px] text-amber-700 mt-0.5">{summary.pendingCount} unpaid/partial bill(s)</p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                        {(['all', 'unpaid', 'partial', 'paid', 'void'] as StatusFilter[]).map((st) => (
                            <button
                                key={st}
                                type="button"
                                onClick={() => setStatusFilter(st)}
                                className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors capitalize ${
                                    statusFilter === st
                                        ? 'bg-slate-900 text-white border-slate-900'
                                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                }`}
                            >
                                {st}
                            </button>
                        ))}
                    </div>
                </div>
            }
        />
    );
};

import React, { useCallback, useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Receipt, UserCheck, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { billingApi, BillingDoctor, BillingPayment, BillingRow } from '../services/billingApi';

interface BillPaymentsModalProps {
    isOpen: boolean;
    bill: BillingRow | null;
    doctors: BillingDoctor[];
    canRefund: boolean;
    onClose: () => void;
    onUpdated: (updatedBill: BillingRow) => void;
}

function getEffectivePaid(row: BillingRow): number {
    if (row.status === 'void') return 0;
    const total = Number(row.line_total || 0);
    const rawPaid = Number(row.paid_amount || 0);
    if (rawPaid > 0) return Math.min(total > 0 ? total : rawPaid, rawPaid);
    if (row.status === 'paid' && total > 0) return total;
    return 0;
}

function getBalanceDue(row: BillingRow): number {
    if (row.status === 'void') return 0;
    const total = Number(row.line_total || 0);
    return Math.max(0, Math.round((total - getEffectivePaid(row)) * 100) / 100);
}

export const BillPaymentsModal: React.FC<BillPaymentsModalProps> = ({
    isOpen,
    bill,
    doctors,
    canRefund,
    onClose,
    onUpdated,
}) => {
    const [activeBill, setActiveBill] = useState<BillingRow | null>(bill);
    const [payments, setPayments] = useState<BillingPayment[]>([]);
    const [loading, setLoading] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [savingDoctor, setSavingDoctor] = useState(false);

    const [entryType, setEntryType] = useState<'payment' | 'refund'>('payment');
    const [amount, setAmount] = useState<string>('');
    const [mode, setMode] = useState<'cash' | 'upi' | 'card' | 'insurance' | 'bank_transfer'>('upi');
    const [paidDate, setPaidDate] = useState<string>(new Date().toISOString().slice(0, 10));
    const [referenceNo, setReferenceNo] = useState<string>('');
    const [notes, setNotes] = useState<string>('');

    const loadHistory = useCallback(async (billingId: string) => {
        setLoading(true);
        try {
            const res = await billingApi.getBillPayments(billingId);
            if (res.success) {
                setPayments(res.data || []);
                if (res.bill) {
                    setActiveBill((prev) => (prev ? { ...prev, ...res.bill } : prev));
                }
            }
        } catch {
            toast.error('Failed to load payment history');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (!isOpen || !bill?.id) return;
        setActiveBill(bill);
        const due = getBalanceDue(bill);
        const paid = getEffectivePaid(bill);
        const defaultType: 'payment' | 'refund' = due > 0 ? 'payment' : canRefund && paid > 0 ? 'refund' : 'payment';
        setEntryType(defaultType);
        setAmount(defaultType === 'payment' ? (due > 0 ? String(due) : '') : '');
        setPaidDate(new Date().toISOString().slice(0, 10));
        setReferenceNo('');
        setNotes('');
        loadHistory(bill.id);
    }, [isOpen, bill, canRefund, loadHistory]);

    if (!isOpen || !activeBill?.id) return null;

    const total = Number(activeBill.line_total || 0);
    const paid = getEffectivePaid(activeBill);
    const due = getBalanceDue(activeBill);
    const isVoid = activeBill.status === 'void';
    const maxAmount = entryType === 'payment' ? due : paid;

    const handleTypeSwitch = (nextType: 'payment' | 'refund') => {
        setEntryType(nextType);
        if (nextType === 'payment') {
            setAmount(due > 0 ? String(due) : '');
        } else {
            setAmount('');
        }
    };

    const handleDoctorChange = async (doctorId: string) => {
        if (!activeBill.id) return;
        setSavingDoctor(true);
        try {
            const res = await billingApi.assignDoctor(activeBill.id, doctorId || null);
            if (res.success && res.data) {
                setActiveBill((prev) => (prev ? { ...prev, ...res.data } : res.data!));
                onUpdated(res.data);
                toast.success(doctorId ? 'Doctor updated on bill' : 'Doctor unassigned');
            } else {
                toast.error(res.error || 'Failed to update doctor');
            }
        } catch (err: any) {
            toast.error(err?.message || 'Failed to update doctor');
        } finally {
            setSavingDoctor(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!activeBill.id) return;
        const amt = Number(amount);
        if (!Number.isFinite(amt) || amt <= 0) {
            toast.error('Enter an amount greater than 0');
            return;
        }
        if (amt > maxAmount + 0.001) {
            toast.error(
                entryType === 'payment'
                    ? `Amount cannot exceed balance due (₹${due.toFixed(2)})`
                    : `Refund cannot exceed paid amount (₹${paid.toFixed(2)})`,
            );
            return;
        }

        setSubmitting(true);
        try {
            const res = await billingApi.recordPayment({
                invoice_id: activeBill.id,
                amount: Math.round(amt * 100) / 100,
                mode,
                entry_type: entryType,
                paid_date: paidDate,
                reference_no: referenceNo.trim() || undefined,
                notes: notes.trim() || undefined,
            });
            if (!res.success || !res.data) {
                toast.error(res.error || res.message || 'Could not save entry');
                return;
            }
            toast.success(
                entryType === 'payment'
                    ? `Payment of ₹${amt.toLocaleString('en-IN')} recorded (${res.payment?.receipt_number || 'Saved'})`
                    : `Refund of ₹${amt.toLocaleString('en-IN')} recorded (${res.payment?.receipt_number || 'Saved'})`,
            );
            setActiveBill(res.data);
            onUpdated(res.data);
            setReferenceNo('');
            setNotes('');
            const nextDue = getBalanceDue(res.data);
            setAmount(entryType === 'payment' && nextDue > 0 ? String(nextDue) : '');
            await loadHistory(activeBill.id);
        } catch (err: any) {
            toast.error(err?.message || 'Request failed');
        } finally {
            setSubmitting(false);
        }
    };

    const statusBadgeClass =
        activeBill.status === 'paid'
            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
            : activeBill.status === 'partial'
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : activeBill.status === 'void'
                    ? 'bg-slate-100 text-slate-500 border-slate-200'
                    : 'bg-rose-50 text-rose-700 border-rose-200';

    return (
        <div className="fixed inset-0 z-[70] bg-black/40 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
            <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
                {/* Header */}
                <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 bg-slate-50/70 shrink-0">
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <Receipt className="w-4 h-4 text-[#0D0E10]" />
                            <h3 className="text-base font-bold text-[#0D0E10] truncate">
                                {activeBill.patient_name}
                            </h3>
                            <span className="font-mono text-xs px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
                                #{activeBill.invoice_number || 'BILL'}
                            </span>
                            <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border capitalize ${statusBadgeClass}`}>
                                {activeBill.status}
                            </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-1 truncate">
                            {activeBill.service_name}
                            {activeBill.bill_date ? ` • Bill Date: ${new Date(activeBill.bill_date).toLocaleDateString('en-IN')}` : ''}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="w-8 h-8 rounded-full flex items-center justify-center bg-slate-200/70 text-slate-600 hover:bg-slate-300 shrink-0 cursor-pointer"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
                    {/* Summary Cards */}
                    <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                        <div className="rounded-2xl bg-[#F4F5F7] p-3">
                            <p className="text-[11px] text-[#8B929A] font-medium">Total Bill</p>
                            <p className="font-display text-base sm:text-lg font-bold text-[#0D0E10] mt-0.5">
                                ₹{total.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </p>
                        </div>
                        <div className="rounded-2xl bg-emerald-50 p-3">
                            <p className="text-[11px] text-emerald-700 font-medium">Paid So Far</p>
                            <p className="font-display text-base sm:text-lg font-bold text-emerald-800 mt-0.5">
                                ₹{paid.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </p>
                        </div>
                        <div className={`rounded-2xl p-3 ${due > 0 ? 'bg-amber-50' : 'bg-slate-50'}`}>
                            <p className={`text-[11px] font-medium ${due > 0 ? 'text-amber-700' : 'text-slate-500'}`}>Balance Due</p>
                            <p className={`font-display text-base sm:text-lg font-bold mt-0.5 ${due > 0 ? 'text-amber-800' : 'text-slate-600'}`}>
                                ₹{due.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </p>
                        </div>
                    </div>

                    {/* Doctor Attribution */}
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl border border-slate-200 bg-white">
                        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                            <UserCheck className="w-4 h-4 text-slate-500" />
                            <span>Attributed Doctor</span>
                        </div>
                        <select
                            value={activeBill.doctor_id || ''}
                            disabled={savingDoctor}
                            onChange={(e) => handleDoctorChange(e.target.value)}
                            className="text-xs font-medium border border-slate-200 rounded-lg px-3 py-1.5 bg-slate-50 text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500 min-w-[180px]"
                        >
                            <option value="">Unassigned / General</option>
                            {activeBill.doctor_id && !doctors.some((d) => d.id === activeBill.doctor_id) && (
                                <option value={activeBill.doctor_id}>{activeBill.doctor_name || 'Assigned Doctor'}</option>
                            )}
                            {doctors.map((d) => (
                                <option key={d.id} value={d.id}>
                                    {d.name}{d.specialization ? ` (${d.specialization})` : ''}
                                </option>
                            ))}
                        </select>
                    </div>

                    {/* Record Payment / Issue Refund Form */}
                    {!isVoid && (due > 0 || (canRefund && paid > 0)) && (
                        <form onSubmit={handleSubmit} className="border border-slate-200 rounded-2xl p-4 space-y-3 bg-slate-50/40">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="inline-flex rounded-xl bg-slate-200/70 p-0.5 text-xs font-semibold">
                                    <button
                                        type="button"
                                        disabled={due <= 0}
                                        onClick={() => handleTypeSwitch('payment')}
                                        className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer disabled:opacity-40 ${
                                            entryType === 'payment' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-600'
                                        }`}
                                    >
                                        Record Payment
                                    </button>
                                    {canRefund && (
                                        <button
                                            type="button"
                                            disabled={paid <= 0}
                                            onClick={() => handleTypeSwitch('refund')}
                                            className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer disabled:opacity-40 ${
                                                entryType === 'refund' ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-600'
                                            }`}
                                        >
                                            Issue Refund
                                        </button>
                                    )}
                                </div>
                                <span className="text-[11px] text-slate-500">
                                    Max: <strong>₹{maxAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
                                </span>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                                <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Amount (₹)</label>
                                    <input
                                        type="number"
                                        step="0.01"
                                        min="0.01"
                                        max={maxAmount}
                                        required
                                        value={amount}
                                        onChange={(e) => setAmount(e.target.value)}
                                        placeholder="Enter amount"
                                        className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Payment Mode</label>
                                    <select
                                        value={mode}
                                        onChange={(e) => setMode(e.target.value as any)}
                                        className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                                    >
                                        <option value="upi">UPI</option>
                                        <option value="cash">Cash</option>
                                        <option value="card">Card</option>
                                        <option value="bank_transfer">Bank Transfer</option>
                                        <option value="insurance">Insurance</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Payment Date</label>
                                    <input
                                        type="date"
                                        value={paidDate}
                                        onChange={(e) => setPaidDate(e.target.value)}
                                        className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Reference / UTR # (Optional)</label>
                                    <input
                                        type="text"
                                        value={referenceNo}
                                        onChange={(e) => setReferenceNo(e.target.value)}
                                        placeholder="e.g. UTR123456789"
                                        className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                                    />
                                </div>
                                <div>
                                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Notes (Optional)</label>
                                    <input
                                        type="text"
                                        value={notes}
                                        onChange={(e) => setNotes(e.target.value)}
                                        placeholder={entryType === 'payment' ? 'e.g. Term 1 of 3' : 'e.g. Refund reason'}
                                        className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                                    />
                                </div>
                            </div>

                            <div className="flex justify-end pt-1">
                                <button
                                    type="submit"
                                    disabled={submitting}
                                    className={`px-4 py-2 rounded-full text-xs font-semibold text-white transition-colors disabled:opacity-50 cursor-pointer ${
                                        entryType === 'payment'
                                            ? 'bg-[#0D0E10] hover:bg-neutral-800'
                                            : 'bg-rose-600 hover:bg-rose-700'
                                    }`}
                                >
                                    {submitting
                                        ? 'Saving...'
                                        : entryType === 'payment'
                                            ? 'Save Payment Receipt'
                                            : 'Save Refund Entry'}
                                </button>
                            </div>
                        </form>
                    )}

                    {/* Payment Receipts History */}
                    <div className="space-y-2">
                        <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                            Payment &amp; Receipt History ({payments.length})
                        </h4>
                        {loading ? (
                            <p className="text-xs text-slate-400 py-4 text-center">Loading receipts...</p>
                        ) : payments.length === 0 ? (
                            <div className="text-xs text-slate-400 py-5 text-center border border-dashed border-slate-200 rounded-2xl">
                                No payment receipts recorded yet for this bill.
                            </div>
                        ) : (
                            <div className="border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden bg-white">
                                {payments.map((p) => {
                                    const isRefund = p.entry_type === 'refund';
                                    return (
                                        <div key={p.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
                                            <div className="flex items-start gap-2.5 min-w-0">
                                                <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                                                    isRefund ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-700'
                                                }`}>
                                                    {isRefund ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownLeft className="w-3.5 h-3.5" />}
                                                </div>
                                                <div className="min-w-0">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span className="font-mono font-semibold text-slate-800">
                                                            {p.receipt_number || 'LEGACY-PAID'}
                                                        </span>
                                                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                                                            isRefund ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'
                                                        }`}>
                                                            {p.entry_type}
                                                        </span>
                                                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] uppercase font-medium">
                                                            {p.payment_mode || 'unspecified'}
                                                        </span>
                                                    </div>
                                                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                                                        {[
                                                            p.paid_date ? new Date(p.paid_date).toLocaleDateString('en-IN') : '',
                                                            p.reference_no ? `Ref: ${p.reference_no}` : '',
                                                            p.collected_by_name ? `By: ${p.collected_by_name}` : '',
                                                            p.notes || '',
                                                        ].filter(Boolean).join(' • ')}
                                                    </p>
                                                </div>
                                            </div>
                                            <span className={`font-display font-bold text-sm shrink-0 ${
                                                isRefund ? 'text-rose-600' : 'text-emerald-700'
                                            }`}>
                                                {isRefund ? '-' : '+'}₹{Number(p.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                            </span>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

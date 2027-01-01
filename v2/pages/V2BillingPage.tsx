import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as XLSX from 'xlsx';
import toast from 'react-hot-toast';
import {
    ChevronDown,
    ChevronUp,
    Download,
    Loader2,
    Printer,
    ReceiptText,
    RefreshCw,
    Search,
    Upload,
    X,
} from 'lucide-react';
import { apiV2, V2BillingPayment, V2PatientLookup } from '../../lib/api-v2';
import { GridColumn } from '../components/ExcelGrid';
import { SearchSelectInput, SearchSelectOption } from '../components/SearchSelectInput';

// Kept exported for V2ImportExportPage template/column display compatibility
export const BILLING_COLUMNS: GridColumn[] = [
    { key: 'bill_date', label: 'Date', type: 'date', width: '125px' },
    { key: 'invoice_number', label: 'Bill No.', width: '150px', placeholder: 'Auto' },
    { key: 'patient_name', label: 'Patient', width: '170px', required: true },
    { key: 'category', label: 'Category', width: '130px' },
    { key: 'service_name', label: 'Service', width: '190px', required: true },
    { key: 'quantity', label: 'Qty', type: 'number', min: 1, width: '65px' },
    { key: 'unit_price', label: 'Price', type: 'number', min: 0, required: true, width: '100px' },
    { key: 'discount_pct', label: 'Disc %', type: 'number', min: 0, max: 100, width: '75px' },
    { key: 'tax_pct', label: 'Tax %', type: 'number', min: 0, max: 100, width: '75px' },
    { key: 'line_total', label: 'Total', type: 'number', min: 0, readOnly: true, width: '100px' },
    { key: 'paid_amount', label: 'Paid', type: 'number', min: 0, width: '100px' },
    { key: 'status', label: 'Status', type: 'select', options: ['unpaid', 'partial', 'paid', 'void'], width: '100px' },
    { key: 'payment_mode', label: 'Mode', type: 'select', options: ['', 'Cash', 'UPI', 'Card', 'Bank Transfer', 'Insurance'], width: '125px' },
    { key: 'notes', label: 'Note', width: '190px' },
];

type StatusFilter = 'all' | 'pending' | 'partial' | 'unpaid' | 'paid' | 'void';

interface CatalogItem {
    id: string;
    service_type: string;
    service_name: string;
    service_cost: number;
    max_discount_pct: number;
    tax_pct: number;
}

interface ClinicInfo {
    id: string;
    name: string;
    branch_code?: string | null;
    address?: string | null;
    contact_phone?: string | null;
    contact_email?: string | null;
}

type PrintDocumentData =
    | {
          kind: 'receipt';
          bill: Record<string, any>;
          payment: V2BillingPayment;
          netPaid: number;
          dueAfter: number;
          balanceIsHistorical: boolean;
          clinic: ClinicInfo;
      }
    | {
          kind: 'invoice';
          bill: Record<string, any>;
          payments: V2BillingPayment[];
          clinic: ClinicInfo;
      };

const PRIMARY_MODES = [
    { value: 'cash', label: 'Cash' },
    { value: 'upi', label: 'UPI' },
    { value: 'card', label: 'Card' },
] as const;

const OTHER_MODES = [
    { value: 'bank_transfer', label: 'Bank Transfer' },
    { value: 'insurance', label: 'Insurance (TPA)' },
] as const;

const ALL_MODES = [...PRIMARY_MODES, ...OTHER_MODES];

function round2(val: number): number {
    return Math.round(Number(val || 0) * 100) / 100;
}

function todayIst(): string {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(new Date());
}

function formatDateIst(raw?: string | null): string {
    if (!raw) return '—';
    const s = String(raw).trim();
    const dateOnly = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (dateOnly) {
        return `${dateOnly[3]}/${dateOnly[2]}/${dateOnly[1]}`;
    }
    const parsed = new Date(s);
    if (Number.isNaN(parsed.getTime())) return s.slice(0, 10);
    return new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    }).format(parsed);
}

function formatShortDateIst(raw?: string | null): string {
    const full = formatDateIst(raw);
    return full === '—' ? '' : full.slice(0, 5);
}

function formatDateTimeIst(date: Date = new Date()): string {
    return new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
    }).format(date);
}

function twoDigitWords(n: number): string {
    const ones = [
        '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
        'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
        'Seventeen', 'Eighteen', 'Nineteen',
    ];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    if (n < 20) return ones[n];
    return `${tens[Math.floor(n / 10)]}${n % 10 ? ` ${ones[n % 10]}` : ''}`;
}

function integerToIndianWords(num: number): string {
    let n = Math.floor(Math.abs(num));
    if (n === 0) return 'Zero';
    const parts: string[] = [];
    const crore = Math.floor(n / 10000000);
    if (crore > 0) {
        parts.push(`${integerToIndianWords(crore)} Crore`);
        n %= 10000000;
    }
    const lakh = Math.floor(n / 100000);
    if (lakh > 0) {
        parts.push(`${twoDigitWords(lakh)} Lakh`);
        n %= 100000;
    }
    const thousand = Math.floor(n / 1000);
    if (thousand > 0) {
        parts.push(`${twoDigitWords(thousand)} Thousand`);
        n %= 1000;
    }
    const hundred = Math.floor(n / 100);
    if (hundred > 0) {
        parts.push(`${twoDigitWords(hundred)} Hundred`);
        n %= 100;
    }
    if (n > 0) {
        parts.push(twoDigitWords(n));
    }
    return parts.join(' ');
}

function numberToIndianWords(amount: number): string {
    const safe = Math.abs(Number(amount || 0));
    const rupees = Math.floor(safe + 0.0001);
    const paise = Math.round((safe - rupees) * 100);
    if (paise >= 100) {
        return `Rupees ${integerToIndianWords(rupees + 1)} Only`;
    }
    const rupeeText = `Rupees ${integerToIndianWords(rupees)}`;
    if (paise > 0) {
        return `${rupeeText} and ${twoDigitWords(paise)} Paise Only`;
    }
    return `${rupeeText} Only`;
}

function sortPaymentsChronological(payments: V2BillingPayment[]): V2BillingPayment[] {
    return [...payments].sort((a, b) => {
        const da = String(a.paid_date || '');
        const db = String(b.paid_date || '');
        if (da !== db) return da.localeCompare(db);
        const ta = String(a.created_at || a.paid_at || '');
        const tb = String(b.created_at || b.paid_at || '');
        if (ta !== tb) return ta.localeCompare(tb);
        return String(a.receipt_number || a.id || '').localeCompare(String(b.receipt_number || b.id || ''));
    });
}

function computeReceiptBalances(
    bill: Record<string, any>,
    payments: V2BillingPayment[],
    targetPayment: V2BillingPayment,
): { netPaid: number; dueAfter: number; balanceIsHistorical: boolean } {
    const lineTotal = round2(Number(bill.line_total || 0));
    const currentNetPaid = round2(Number(bill.paid_amount || 0));
    const isVoid = String(bill.status || '').toLowerCase() === 'void';
    const currentDue = isVoid ? 0 : Math.max(0, round2(lineTotal - currentNetPaid));

    if (payments.length === 0) {
        return { netPaid: currentNetPaid, dueAfter: currentDue, balanceIsHistorical: false };
    }

    const ordered = sortPaymentsChronological(payments);
    const loadedTotal = round2(
        ordered.reduce((sum, p) => sum + (p.entry_type === 'refund' ? -Number(p.amount || 0) : Number(p.amount || 0)), 0),
    );
    if (Math.abs(loadedTotal - currentNetPaid) > 0.05) {
        return { netPaid: currentNetPaid, dueAfter: currentDue, balanceIsHistorical: false };
    }

    let running = 0;
    let found = false;
    for (const p of ordered) {
        running = round2(running + (p.entry_type === 'refund' ? -Number(p.amount || 0) : Number(p.amount || 0)));
        if (p.id === targetPayment.id) {
            found = true;
            break;
        }
    }
    if (!found) {
        return { netPaid: currentNetPaid, dueAfter: currentDue, balanceIsHistorical: false };
    }
    const clampedPaid = Math.max(0, running);
    return {
        netPaid: clampedPaid,
        dueAfter: isVoid ? 0 : Math.max(0, round2(lineTotal - clampedPaid)),
        balanceIsHistorical: true,
    };
}

function formatInr(val: number | string | null | undefined): string {
    const num = Number(val || 0);
    const hasPaise = Math.abs(num - Math.round(num)) > 0.001;
    return `₹${num.toLocaleString('en-IN', {
        minimumFractionDigits: hasPaise ? 2 : 0,
        maximumFractionDigits: 2,
    })}`;
}

function formatModeLabel(mode?: string | null): string {
    const key = String(mode || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    const found = ALL_MODES.find((m) => m.value === key);
    return found ? found.label : (mode ? String(mode) : '—');
}

function formatStatusLabel(status?: string | null): string {
    switch (String(status || '').toLowerCase()) {
        case 'paid':
            return 'Paid';
        case 'partial':
            return 'Part paid';
        case 'void':
            return 'Cancelled';
        default:
            return 'Unpaid';
    }
}

function getStatusPillClass(status?: string | null, refundPending = 0): string {
    const st = String(status || '').toLowerCase();
    if (st === 'void' && refundPending > 0) return 'bg-amber-100 text-amber-900 border-amber-300';
    if (st === 'paid') return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    if (st === 'partial') return 'bg-amber-100 text-amber-800 border-amber-200';
    if (st === 'void') return 'bg-slate-200 text-slate-600 border-slate-300';
    return 'bg-rose-100 text-rose-800 border-rose-200';
}

function toPlainError(err: any, fallback = 'Something went wrong. Please try again.'): string {
    const raw = String(err?.message || err || '').trim();
    if (!raw) return fallback;
    if (/failed to fetch|networkerror/i.test(raw)) return 'Could not reach the server. Please check your connection.';
    if (/http 401|unauthorized|expired token/i.test(raw)) return 'Your login expired. Please sign in again.';
    if (/billing_payments|billing_ledger|opdesk_|pgrst|sql/i.test(raw)) return fallback;
    return raw;
}

function readStoredUser(): any {
    try {
        const raw = localStorage.getItem('user');
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

function readIsAdmin(): boolean {
    const user = readStoredUser();
    if (!user) return false;
    const role = String(user?.role || user?.designation || '').toLowerCase();
    return Boolean(user?.is_org_admin || user?.is_clinic_admin || role.includes('admin'));
}

function computeTotal(qty: number, price: number, discPct: number, taxPct: number): number {
    const safeQty = Math.max(1, Number(qty || 1));
    const safePrice = Math.max(0, Number(price || 0));
    const safeDisc = Math.min(100, Math.max(0, Number(discPct || 0)));
    const safeTax = Math.min(100, Math.max(0, Number(taxPct || 0)));
    return round2(safeQty * safePrice * (1 - safeDisc / 100) * (1 + safeTax / 100));
}

function parseExcelDateToIso(raw: any): string {
    if (raw === undefined || raw === null || raw === '') return '';
    if (typeof raw === 'number' && Number.isFinite(raw)) {
        const parsed = XLSX.SSF.parse_date_code(raw);
        if (parsed && parsed.y && parsed.m && parsed.d) {
            return `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
        }
    }
    const s = String(raw).trim();
    const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (dmy) {
        return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
    }
    const ymd = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (ymd) return `${ymd[1]}-${ymd[2]}-${ymd[3]}`;
    return s;
}

function mapExcelStatus(raw: any): string {
    const s = String(raw || '').trim().toLowerCase();
    if (!s || s === 'auto') return '';
    if (s.includes('cancel') || s === 'void') return 'void';
    if (s.includes('part')) return 'partial';
    if (s === 'paid') return 'paid';
    if (s === 'unpaid' || s === 'pending' || s === 'due') return 'unpaid';
    return s;
}

function mapExcelMode(raw: any): string {
    const s = String(raw || '').trim().toLowerCase();
    if (!s) return '';
    if (s.includes('upi') || s.includes('gpay') || s.includes('phonepe') || s.includes('paytm')) return 'upi';
    if (s.includes('card') || s.includes('pos')) return 'card';
    if (s.includes('bank') || s.includes('neft') || s.includes('rtgs') || s.includes('imps')) return 'bank_transfer';
    if (s.includes('insur') || s.includes('tpa')) return 'insurance';
    if (s.includes('cash')) return 'cash';
    return s;
}

// Accepts both old technical column keys and new plain headings
export function normalizeBillingImportRow(raw: Record<string, any>): Record<string, any> {
    const lowerMap = new Map<string, any>();
    for (const [k, v] of Object.entries(raw || {})) {
        lowerMap.set(k.trim().toLowerCase().replace(/\s+/g, ' '), v);
    }
    const pick = (...keys: string[]) => {
        for (const k of keys) {
            const val = lowerMap.get(k.toLowerCase());
            if (val !== undefined && val !== null && String(val).trim() !== '') return val;
        }
        return undefined;
    };

    const billDateRaw = pick('bill_date', 'date', 'bill date');
    const billDate = parseExcelDateToIso(billDateRaw);
    const id = pick('id', 'bill id', 'bill_id');
    const clinicId = pick('clinic_id', 'clinic id');
    const patientId = pick('patient_id', 'patient id');
    const invoiceNumber = pick('invoice_number', 'bill no.', 'bill no', 'invoice #', 'invoice no', 'invoice no.', 'invoice');
    const patientName = pick('patient_name', 'patient', 'patient name', 'name');
    const category = pick('category', 'service type', 'group');
    const serviceName = pick('service_name', 'service', 'service / item', 'item');
    const quantity = pick('quantity', 'qty');
    const unitPrice = pick('unit_price', 'price', 'rate', 'unit price');
    const discountPct = pick('discount_pct', 'disc %', 'disc', 'discount %', 'discount');
    const taxPct = pick('tax_pct', 'tax %', 'tax', 'gst %', 'gst');
    const lineTotal = pick('line_total', 'total', 'bill total', 'amount');
    const paidAmount = pick('paid_amount', 'paid', 'paid now', 'received', 'amount received');
    const status = mapExcelStatus(pick('status'));
    const paymentMode = mapExcelMode(pick('payment_mode', 'mode', 'payment mode'));
    const notes = pick('notes', 'note', 'reason', 'remarks', 'notes / justification');

    return {
        ...(id !== undefined ? { id: String(id).trim() } : {}),
        ...(clinicId !== undefined ? { clinic_id: String(clinicId).trim() } : {}),
        ...(patientId !== undefined ? { patient_id: String(patientId).trim() } : {}),
        ...(billDate ? { bill_date: billDate } : {}),
        ...(invoiceNumber !== undefined ? { invoice_number: String(invoiceNumber).trim() } : {}),
        patient_name: patientName !== undefined ? String(patientName).trim() : '',
        ...(category !== undefined ? { category: String(category).trim() } : {}),
        service_name: serviceName !== undefined ? String(serviceName).trim() : '',
        ...(quantity !== undefined ? { quantity } : {}),
        ...(unitPrice !== undefined ? { unit_price: unitPrice } : {}),
        ...(discountPct !== undefined ? { discount_pct: discountPct } : {}),
        ...(taxPct !== undefined ? { tax_pct: taxPct } : {}),
        ...(lineTotal !== undefined ? { line_total: lineTotal } : {}),
        ...(paidAmount !== undefined ? { paid_amount: paidAmount } : {}),
        ...(status ? { status } : {}),
        ...(paymentMode ? { payment_mode: paymentMode } : {}),
        ...(notes !== undefined ? { notes: String(notes).trim() } : {}),
    };
}

function getReasonRequirement(
    serviceName: string,
    category: string,
    unitPrice: number,
    discountPct: number,
    catalogItems: CatalogItem[],
): string | null {
    const trimmed = String(serviceName || '').trim();
    if (!trimmed) return null;
    if (/^other(\s*\(custom item\))?$/i.test(trimmed)) {
        return 'Please write a short reason for this custom item.';
    }
    const lowerName = trimmed.toLowerCase();
    const lowerCat = String(category || '').trim().toLowerCase();
    const match =
        catalogItems.find(
            (c) =>
                c.service_name.toLowerCase() === lowerName &&
                (!lowerCat || lowerCat === 'general' || lowerCat === 'other' || c.service_type.toLowerCase() === lowerCat),
        ) || catalogItems.find((c) => c.service_name.toLowerCase() === lowerName);

    if (!match) {
        return 'Please write a short reason because this item is not in the standard list.';
    }
    if (Math.abs(round2(unitPrice) - round2(match.service_cost)) > 0.01) {
        return `Please write a short reason because the price was changed from ${formatInr(match.service_cost)}.`;
    }
    if (Number(discountPct || 0) > Number(match.max_discount_pct ?? 100)) {
        return `Please write a short reason because the discount is above the allowed ${match.max_discount_pct}%.`;
    }
    return null;
}

interface BillDetailPanelProps {
    bill: Record<string, any>;
    payments: V2BillingPayment[];
    loadingPayments: boolean;
    isAdmin: boolean;
    catalogItems: CatalogItem[];
    onClose: () => void;
    onBillUpdated: (updatedBill: Record<string, any>) => void;
    onPaymentSaved: (payment: V2BillingPayment, updatedBill: Record<string, any>) => void;
    onBillDeleted: (billId: string) => void;
    onPrintReceipt: (payment: V2BillingPayment) => void;
    onPrintInvoice: () => void;
}

const BillDetailPanel: React.FC<BillDetailPanelProps> = ({
    bill,
    payments,
    loadingPayments,
    isAdmin,
    catalogItems,
    onClose,
    onBillUpdated,
    onPaymentSaved,
    onBillDeleted,
    onPrintReceipt,
    onPrintInvoice,
}) => {
    const lineTotal = round2(Number(bill.line_total || 0));
    const paidAmount = round2(Number(bill.paid_amount || 0));
    const status = String(bill.status || 'unpaid').toLowerCase();
    const isVoid = status === 'void';
    const due = isVoid ? 0 : Math.max(0, round2(lineTotal - paidAmount));
    const refundPending = isVoid && paidAmount > 0 ? paidAmount : 0;
    const collectedTotal = round2(Number(bill.collected_total ?? paidAmount));
    const refundedTotal = round2(Number(bill.refunded_total ?? 0));
    const hasReceipts = Number(bill.payment_count || payments.length || 0) > 0;

    // Payment form state
    const [amount, setAmount] = useState<string>(due > 0 ? String(due) : '');
    const [mode, setMode] = useState<string>('');
    const [showOtherModes, setShowOtherModes] = useState(false);
    const [paidDate, setPaidDate] = useState<string>(todayIst());
    const [referenceNo, setReferenceNo] = useState<string>('');
    const [notes, setNotes] = useState<string>('');
    const [savingPayment, setSavingPayment] = useState(false);
    const [lastSaved, setLastSaved] = useState<{ payment: V2BillingPayment; newDue: number } | null>(null);

    // Refund form (admin only, separate toggle)
    const [showRefundForm, setShowRefundForm] = useState(false);
    const [refundAmount, setRefundAmount] = useState('');
    const [refundMode, setRefundMode] = useState('cash');
    const [refundRef, setRefundRef] = useState('');
    const [refundNote, setRefundNote] = useState('');
    const [savingRefund, setSavingRefund] = useState(false);

    // Inline confirmations (no pop-up forms)
    const [confirmCancel, setConfirmCancel] = useState(false);
    const [cancelling, setCancelling] = useState(false);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [deleting, setDeleting] = useState(false);

    // Optional rare bill correction editor (keeps Paid read-only)
    const [showEditDetails, setShowEditDetails] = useState(false);
    const [editDate, setEditDate] = useState(String(bill.bill_date || '').slice(0, 10));
    const [editBillNo, setEditBillNo] = useState(String(bill.invoice_number || ''));
    const [editPatient, setEditPatient] = useState(String(bill.patient_name || ''));
    const [editService, setEditService] = useState(String(bill.service_name || ''));
    const [editQty, setEditQty] = useState(String(bill.quantity ?? 1));
    const [editPrice, setEditPrice] = useState(String(bill.unit_price ?? 0));
    const [editDisc, setEditDisc] = useState(String(bill.discount_pct ?? 0));
    const [editTax, setEditTax] = useState(String(bill.tax_pct ?? 0));
    const [editNote, setEditNote] = useState(String(bill.notes || ''));
    const [savingEdit, setSavingEdit] = useState(false);

    useEffect(() => {
        setAmount(due > 0 ? String(due) : '');
    }, [bill.id, due]);

    const typedAmount = Number(amount);
    const validTyped = Number.isFinite(typedAmount) && typedAmount > 0;
    const isOverDue = validTyped && typedAmount > due + 0.001;
    const dueAfterThis = validTyped ? Math.max(0, round2(due - typedAmount)) : due;

    const handleSavePayment = async (e: React.FormEvent) => {
        e.preventDefault();
        if (savingPayment) return;
        if (!validTyped) {
            toast.error('Please enter an amount greater than ₹0.');
            return;
        }
        if (isOverDue) {
            toast.error(`Amount cannot be more than the due amount (${formatInr(due)}).`);
            return;
        }
        if (!mode) {
            toast.error('Please choose how the patient paid (Cash, UPI, Card, Bank Transfer, or Insurance).');
            return;
        }

        try {
            setSavingPayment(true);
            const res = await apiV2.recordBillingPayment(bill.id, {
                entry_type: 'payment',
                amount: typedAmount,
                payment_mode: mode,
                paid_date: paidDate,
                reference_no: referenceNo.trim() || undefined,
                notes: notes.trim() || undefined,
            });
            const newDue = Number(res.data?.balance ?? Math.max(0, round2(lineTotal - Number(res.data?.paid_amount || 0))));
            setLastSaved({ payment: res.payment, newDue });
            setReferenceNo('');
            setNotes('');
            onPaymentSaved(res.payment, res.data);
        } catch (err: any) {
            toast.error(toPlainError(err, 'Could not save payment. Please try again.'));
        } finally {
            setSavingPayment(false);
        }
    };

    const handleSaveRefund = async (e: React.FormEvent) => {
        e.preventDefault();
        if (savingRefund) return;
        const amt = Number(refundAmount);
        if (!Number.isFinite(amt) || amt <= 0) {
            toast.error('Please enter a refund amount greater than ₹0.');
            return;
        }
        if (amt > paidAmount + 0.001) {
            toast.error(`Refund cannot be more than the paid amount (${formatInr(paidAmount)}).`);
            return;
        }
        try {
            setSavingRefund(true);
            const res = await apiV2.recordBillingPayment(bill.id, {
                entry_type: 'refund',
                amount: amt,
                payment_mode: refundMode,
                paid_date: todayIst(),
                reference_no: refundRef.trim() || undefined,
                notes: refundNote.trim() || undefined,
            });
            toast.success(`Refund of ${formatInr(amt)} saved.`);
            setShowRefundForm(false);
            setRefundAmount('');
            setRefundRef('');
            setRefundNote('');
            onPaymentSaved(res.payment, res.data);
        } catch (err: any) {
            toast.error(toPlainError(err, 'Could not save refund.'));
        } finally {
            setSavingRefund(false);
        }
    };

    const handleCancelBill = async () => {
        try {
            setCancelling(true);
            const res = await apiV2.update('billing', bill.id, { status: 'void' });
            setConfirmCancel(false);
            toast.success(
                paidAmount > 0
                    ? `Bill cancelled. Refund pending: ${formatInr(paidAmount)}.`
                    : 'Bill cancelled.',
            );
            onBillUpdated(res.data);
        } catch (err: any) {
            toast.error(toPlainError(err, 'Could not cancel this bill.'));
        } finally {
            setCancelling(false);
        }
    };

    const handleDeleteBill = async () => {
        try {
            setDeleting(true);
            await apiV2.remove('billing', bill.id);
            toast.success('Bill deleted.');
            onBillDeleted(bill.id);
        } catch (err: any) {
            toast.error(toPlainError(err, 'Could not delete this bill.'));
            setConfirmDelete(false);
        } finally {
            setDeleting(false);
        }
    };

    const handleSaveDetails = async (e: React.FormEvent) => {
        e.preventDefault();
        const reasonNeeded = getReasonRequirement(
            editService,
            String(bill.category || ''),
            Number(editPrice || 0),
            Number(editDisc || 0),
            catalogItems,
        );
        if (reasonNeeded && !editNote.trim()) {
            toast.error(reasonNeeded);
            return;
        }
        try {
            setSavingEdit(true);
            const res = await apiV2.update('billing', bill.id, {
                bill_date: editDate,
                invoice_number: editBillNo.trim(),
                patient_name: editPatient.trim(),
                service_name: editService.trim(),
                quantity: Number(editQty || 1),
                unit_price: Number(editPrice || 0),
                discount_pct: Number(editDisc || 0),
                tax_pct: Number(editTax || 0),
                notes: editNote.trim(),
            });
            setShowEditDetails(false);
            toast.success('Bill details updated.');
            onBillUpdated(res.data);
        } catch (err: any) {
            toast.error(toPlainError(err, 'Could not update bill details.'));
        } finally {
            setSavingEdit(false);
        }
    };

    const editReasonHint = getReasonRequirement(
        editService,
        String(bill.category || ''),
        Number(editPrice || 0),
        Number(editDisc || 0),
        catalogItems,
    );

    const isOtherSelected = OTHER_MODES.some((m) => m.value === mode);
    const nonCashSelected = mode && mode !== 'cash';

    const qtyNum = Number(bill.quantity || 1);
    const priceNum = Number(bill.unit_price || 0);
    const discNum = Number(bill.discount_pct || 0);
    const taxNum = Number(bill.tax_pct || 0);

    return (
        <div className="bg-slate-50 border-l-4 border-emerald-600 px-5 py-4 space-y-4">
            {/* Panel header with Print invoice and Close */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                <div>
                    <div className="text-sm font-extrabold text-slate-900">
                        {bill.patient_name} — <span className="font-mono text-slate-700">{bill.invoice_number || 'Bill'}</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                        Bill date: {formatDateIst(bill.bill_date)} · {bill.service_name}
                    </div>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        disabled={loadingPayments}
                        onClick={onPrintInvoice}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 text-xs font-bold text-white"
                    >
                        {loadingPayments ? <Loader2 size={13} className="animate-spin" /> : <Printer size={13} />}
                        Print invoice
                    </button>
                    <button
                        type="button"
                        onClick={onClose}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700"
                    >
                        <X size={14} /> Close
                    </button>
                </div>
            </div>

            {/* Cancelled refund pending notice */}
            {refundPending > 0 && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-sm font-semibold text-amber-900 flex flex-wrap items-center justify-between gap-2">
                    <span>
                        This bill is cancelled. Refund pending: <strong>{formatInr(refundPending)}</strong>
                    </span>
                    {!isAdmin && <span className="text-xs font-normal text-amber-800">Ask an admin to record the refund.</span>}
                </div>
            )}

            {/* Saved confirmation + Print receipt / Print invoice */}
            {lastSaved && (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-sm font-bold text-emerald-900">
                        Saved {formatInr(lastSaved.payment.amount)} by {formatModeLabel(lastSaved.payment.payment_mode)}.
                        {' '}
                        {lastSaved.newDue > 0 ? `New due: ${formatInr(lastSaved.newDue)}.` : 'Bill is now fully paid.'}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={() => onPrintReceipt(lastSaved.payment)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 text-xs font-bold"
                        >
                            <Printer size={14} /> Print receipt
                        </button>
                        <button
                            type="button"
                            onClick={onPrintInvoice}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                        >
                            <Printer size={14} /> Print invoice
                        </button>
                    </div>
                </div>
            )}

            {/* SECTION 1: Take payment (big & clear) */}
            {!isVoid && due > 0 && (
                <form onSubmit={handleSavePayment} className="bg-white border border-emerald-200 rounded-xl p-4 space-y-3.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h3 className="text-sm font-extrabold text-slate-900">Take payment</h3>
                        <div className="text-sm text-slate-600">
                            Amount due now:{' '}
                            <span className="text-lg font-black text-rose-600">{formatInr(due)}</span>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                        <div className="space-y-2">
                            <label className="block text-xs font-bold text-slate-600">Amount to collect (₹)</label>
                            <div className="flex items-center gap-2">
                                <input
                                    type="number"
                                    min="0.01"
                                    step="0.01"
                                    value={amount}
                                    onChange={(e) => setAmount(e.target.value)}
                                    placeholder="Enter amount"
                                    className={`w-44 h-11 px-3 border rounded-xl text-base font-bold outline-none ${
                                        isOverDue
                                            ? 'border-rose-400 bg-rose-50 text-rose-900'
                                            : 'border-slate-300 focus:border-emerald-600 text-slate-900'
                                    }`}
                                />
                                <button
                                    type="button"
                                    onClick={() => setAmount(String(due))}
                                    className="h-11 px-3.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-sm font-bold text-emerald-800 whitespace-nowrap"
                                >
                                    Full amount ({formatInr(due)})
                                </button>
                            </div>
                            <div className={`text-sm font-semibold ${isOverDue ? 'text-rose-600' : 'text-slate-700'}`}>
                                {isOverDue
                                    ? `Cannot be more than the due amount (${formatInr(due)}).`
                                    : <>Due after this: <span className={dueAfterThis > 0 ? 'text-amber-700 font-bold' : 'text-emerald-700 font-bold'}>{formatInr(dueAfterThis)}</span></>}
                            </div>
                        </div>

                        <div className="space-y-2">
                            <label className="block text-xs font-bold text-slate-600">Paid by</label>
                            <div className="grid grid-cols-4 gap-2">
                                {PRIMARY_MODES.map((m) => (
                                    <button
                                        key={m.value}
                                        type="button"
                                        onClick={() => {
                                            setMode(m.value);
                                            setShowOtherModes(false);
                                        }}
                                        className={`h-11 rounded-xl border text-sm font-bold transition-colors ${
                                            mode === m.value
                                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                                : 'bg-slate-50 hover:bg-slate-100 border-slate-300 text-slate-800'
                                        }`}
                                    >
                                        {m.label}
                                    </button>
                                ))}
                                <button
                                    type="button"
                                    onClick={() => setShowOtherModes((v) => !v)}
                                    className={`h-11 rounded-xl border text-sm font-bold transition-colors ${
                                        isOtherSelected || showOtherModes
                                            ? 'bg-slate-900 border-slate-900 text-white'
                                            : 'bg-slate-50 hover:bg-slate-100 border-slate-300 text-slate-800'
                                    }`}
                                >
                                    {isOtherSelected ? formatModeLabel(mode).split(' ')[0] : 'Other'}
                                </button>
                            </div>
                            {(showOtherModes || isOtherSelected) && (
                                <div className="flex flex-wrap gap-2 pt-1">
                                    {OTHER_MODES.map((m) => (
                                        <button
                                            key={m.value}
                                            type="button"
                                            onClick={() => setMode(m.value)}
                                            className={`px-3.5 py-2 rounded-lg border text-xs font-bold transition-colors ${
                                                mode === m.value
                                                    ? 'bg-emerald-600 border-emerald-600 text-white'
                                                    : 'bg-white hover:bg-slate-50 border-slate-300 text-slate-700'
                                            }`}
                                        >
                                            {m.label}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="flex flex-wrap items-end gap-3 pt-1">
                        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                            Payment date
                            <input
                                type="date"
                                value={paidDate}
                                onChange={(e) => setPaidDate(e.target.value)}
                                className="h-10 px-3 border border-slate-300 rounded-xl text-sm text-slate-800 bg-white outline-none focus:border-emerald-600"
                            />
                        </label>

                        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600 flex-1 min-w-[180px]">
                            {nonCashSelected ? 'UTR / Card / Ref No.' : 'Ref No. (optional)'}
                            <input
                                type="text"
                                value={referenceNo}
                                onChange={(e) => setReferenceNo(e.target.value)}
                                placeholder={
                                    mode === 'upi'
                                        ? 'GPay / PhonePe UTR number'
                                        : mode === 'card'
                                            ? 'Last 4 digits / slip no.'
                                            : 'Reference number (optional)'
                                }
                                className={`h-10 px-3 border rounded-xl text-sm text-slate-800 bg-white outline-none focus:border-emerald-600 ${
                                    nonCashSelected ? 'border-emerald-400 bg-emerald-50/30' : 'border-slate-300'
                                }`}
                            />
                        </label>

                        <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600 flex-1 min-w-[160px]">
                            Note (optional)
                            <input
                                type="text"
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                placeholder="Short note"
                                className="h-10 px-3 border border-slate-300 rounded-xl text-sm text-slate-800 bg-white outline-none focus:border-emerald-600"
                            />
                        </label>

                        <button
                            type="submit"
                            disabled={savingPayment || isOverDue}
                            className="h-10 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white text-sm font-extrabold whitespace-nowrap"
                        >
                            {savingPayment ? 'Saving...' : 'Save payment'}
                        </button>
                    </div>
                </form>
            )}

            {/* SECTION 2: Past payments (simple numbered lines) */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                        <ReceiptText size={15} className="text-slate-600" />
                        <h3 className="text-sm font-extrabold text-slate-900">
                            Past payments ({payments.length})
                        </h3>
                    </div>
                    {refundedTotal > 0 ? (
                        <div className="text-xs font-semibold text-slate-600">
                            Collected <strong className="text-emerald-700">{formatInr(collectedTotal)}</strong>
                            {' − '}Refunded <strong className="text-rose-600">{formatInr(refundedTotal)}</strong>
                            {' = '}Net paid <strong className="text-slate-900">{formatInr(paidAmount)}</strong>
                        </div>
                    ) : (
                        <div className="text-xs text-slate-500">
                            Total paid: <strong className="text-emerald-700">{formatInr(paidAmount)}</strong>
                        </div>
                    )}
                </div>

                {loadingPayments ? (
                    <div className="py-2 text-xs text-slate-500 flex items-center gap-2">
                        <Loader2 size={13} className="animate-spin text-emerald-600" />
                        Loading past payments...
                    </div>
                ) : payments.length === 0 ? (
                    <div className="py-1 text-xs text-slate-500">No payments recorded for this bill yet.</div>
                ) : (
                    <ol className="divide-y divide-slate-100">
                        {payments.map((p, idx) => {
                            const isRefund = p.entry_type === 'refund';
                            return (
                                <li key={p.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-slate-800">
                                        <span className="text-xs font-bold text-slate-400">{idx + 1}.</span>
                                        <span className="font-medium">{formatDateIst(p.paid_date)}</span>
                                        <span className="text-slate-300">—</span>
                                        <span className={`font-extrabold ${isRefund ? 'text-rose-600' : 'text-emerald-700'}`}>
                                            {isRefund ? `Refund ${formatInr(p.amount)}` : formatInr(p.amount)}
                                        </span>
                                        <span className="text-slate-300">—</span>
                                        <span className="font-semibold">{formatModeLabel(p.payment_mode)}</span>
                                        <span className="text-slate-300">—</span>
                                        <span className="font-mono text-xs text-slate-500">{p.receipt_number || 'No receipt no.'}</span>
                                        {p.reference_no && (
                                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-xs">
                                                UTR/Ref: {p.reference_no}
                                            </span>
                                        )}
                                        {p.collected_by_name && (
                                            <span className="text-xs text-slate-500">({p.collected_by_name})</span>
                                        )}
                                        {p.notes && (
                                            <span className="text-xs text-slate-500 italic">“{p.notes}”</span>
                                        )}
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => onPrintReceipt(p)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                                    >
                                        <Printer size={12} /> Print receipt
                                    </button>
                                </li>
                            );
                        })}
                    </ol>
                )}

                {/* Admin-only refund toggle (kept visually separate from Take payment) */}
                {isAdmin && paidAmount > 0 && (
                    <div className="pt-2 border-t border-slate-100">
                        {!showRefundForm ? (
                            <button
                                type="button"
                                onClick={() => {
                                    setRefundAmount(refundPending > 0 ? String(refundPending) : '');
                                    setShowRefundForm(true);
                                }}
                                className="text-xs font-semibold text-rose-700 hover:underline"
                            >
                                {refundPending > 0 ? `Record refund (${formatInr(refundPending)} pending)` : 'Issue refund (admin)'}
                            </button>
                        ) : (
                            <form onSubmit={handleSaveRefund} className="mt-2 p-3 rounded-xl bg-rose-50 border border-rose-200 flex flex-wrap items-end gap-2.5">
                                <label className="flex flex-col gap-1 text-xs font-bold text-rose-800">
                                    Refund amount (₹)
                                    <input
                                        type="number"
                                        min="0.01"
                                        step="0.01"
                                        max={paidAmount}
                                        value={refundAmount}
                                        onChange={(e) => setRefundAmount(e.target.value)}
                                        placeholder="0"
                                        required
                                        className="w-32 h-9 px-2.5 border border-rose-300 rounded-lg bg-white text-sm font-bold text-slate-900"
                                    />
                                </label>
                                <label className="flex flex-col gap-1 text-xs font-bold text-rose-800">
                                    Mode
                                    <select
                                        value={refundMode}
                                        onChange={(e) => setRefundMode(e.target.value)}
                                        className="h-9 px-2.5 border border-rose-300 rounded-lg bg-white text-sm text-slate-800"
                                    >
                                        {ALL_MODES.map((m) => (
                                            <option key={m.value} value={m.value}>{m.label}</option>
                                        ))}
                                    </select>
                                </label>
                                <label className="flex flex-col gap-1 text-xs font-bold text-rose-800">
                                    UTR / Ref No.
                                    <input
                                        type="text"
                                        value={refundRef}
                                        onChange={(e) => setRefundRef(e.target.value)}
                                        placeholder="Optional"
                                        className="w-36 h-9 px-2.5 border border-rose-300 rounded-lg bg-white text-sm text-slate-800"
                                    />
                                </label>
                                <label className="flex flex-col gap-1 text-xs font-bold text-rose-800 flex-1 min-w-[140px]">
                                    Reason
                                    <input
                                        type="text"
                                        value={refundNote}
                                        onChange={(e) => setRefundNote(e.target.value)}
                                        placeholder="Reason for refund"
                                        className="h-9 px-2.5 border border-rose-300 rounded-lg bg-white text-sm text-slate-800"
                                    />
                                </label>
                                <button
                                    type="submit"
                                    disabled={savingRefund}
                                    className="h-9 px-3.5 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:bg-rose-300 text-white text-xs font-bold"
                                >
                                    {savingRefund ? 'Saving...' : 'Save refund'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setShowRefundForm(false)}
                                    className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700"
                                >
                                    Cancel
                                </button>
                            </form>
                        )}
                    </div>
                )}
            </div>

            {/* SECTION 3: Item math & optional rare details edit */}
            <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                    <div>
                        <span className="font-bold text-slate-800">Bill breakdown:</span>{' '}
                        Qty {qtyNum} × {formatInr(priceNum)}
                        {discNum > 0 ? ` − ${discNum}% disc` : ''}
                        {taxNum > 0 ? ` + ${taxNum}% tax` : ''}
                        {' = '}
                        <strong className="text-slate-900">{formatInr(lineTotal)}</strong>
                        {bill.category ? ` · ${bill.category}` : ''}
                        {bill.notes ? ` · Note: “${bill.notes}”` : ''}
                    </div>
                    {!isVoid && (
                        <button
                            type="button"
                            onClick={() => setShowEditDetails((v) => !v)}
                            className="text-xs font-semibold text-slate-700 hover:text-slate-900 underline"
                        >
                            {showEditDetails ? 'Hide edit' : 'Edit bill details'}
                        </button>
                    )}
                </div>

                {showEditDetails && !isVoid && (
                    <form onSubmit={handleSaveDetails} className="pt-2 border-t border-slate-100 space-y-2.5">
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
                            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                                Date
                                <input type="date" value={editDate} onChange={(e) => setEditDate(e.target.value)} className="h-9 px-2.5 border border-slate-300 rounded-lg text-sm" />
                            </label>
                            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                                Bill No.
                                <input type="text" value={editBillNo} onChange={(e) => setEditBillNo(e.target.value)} className="h-9 px-2.5 border border-slate-300 rounded-lg text-sm font-mono" />
                            </label>
                            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                                Patient
                                <input type="text" required value={editPatient} onChange={(e) => setEditPatient(e.target.value)} className="h-9 px-2.5 border border-slate-300 rounded-lg text-sm" />
                            </label>
                            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                                Service
                                <input type="text" required value={editService} onChange={(e) => setEditService(e.target.value)} className="h-9 px-2.5 border border-slate-300 rounded-lg text-sm" />
                            </label>
                            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                                Qty
                                <input type="number" min="1" value={editQty} onChange={(e) => setEditQty(e.target.value)} className="h-9 px-2.5 border border-slate-300 rounded-lg text-sm" />
                            </label>
                            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                                Price (₹)
                                <input type="number" min="0" step="0.01" value={editPrice} onChange={(e) => setEditPrice(e.target.value)} className="h-9 px-2.5 border border-slate-300 rounded-lg text-sm" />
                            </label>
                            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                                Disc %
                                <input type="number" min="0" max="100" value={editDisc} onChange={(e) => setEditDisc(e.target.value)} className="h-9 px-2.5 border border-slate-300 rounded-lg text-sm" />
                            </label>
                            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600">
                                Tax %
                                <input type="number" min="0" max="100" value={editTax} onChange={(e) => setEditTax(e.target.value)} className="h-9 px-2.5 border border-slate-300 rounded-lg text-sm" />
                            </label>
                        </div>
                        <div className="flex flex-wrap items-end gap-2.5">
                            <label className="flex flex-col gap-1 text-xs font-semibold text-slate-600 flex-1 min-w-[220px]">
                                {editReasonHint ? <span className="text-amber-800">{editReasonHint}</span> : 'Note (optional)'}
                                <input
                                    type="text"
                                    value={editNote}
                                    onChange={(e) => setEditNote(e.target.value)}
                                    className={`h-9 px-2.5 border rounded-lg text-sm ${editReasonHint && !editNote.trim() ? 'border-amber-400 bg-amber-50' : 'border-slate-300'}`}
                                />
                            </label>
                            <button
                                type="submit"
                                disabled={savingEdit}
                                className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                            >
                                {savingEdit ? 'Saving...' : 'Save changes'}
                            </button>
                        </div>
                        <div className="text-[11px] text-slate-500">
                            Paid amount cannot be changed here — use <strong>Take payment</strong> above. Status can only be changed via <strong>Cancel bill</strong> below.
                        </div>
                    </form>
                )}
            </div>

            {/* SECTION 4: Muted bottom danger actions (Cancel bill + admin-only Delete) */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                    {!isVoid && !confirmCancel && (
                        <button
                            type="button"
                            onClick={() => {
                                setConfirmDelete(false);
                                setConfirmCancel(true);
                            }}
                            className="px-3 py-1.5 rounded-lg border border-amber-300 bg-white hover:bg-amber-50 text-xs font-semibold text-amber-800"
                        >
                            Cancel bill
                        </button>
                    )}
                    {!isVoid && confirmCancel && (
                        <div className="flex flex-wrap items-center gap-2 bg-amber-50 border border-amber-300 px-3 py-1.5 rounded-lg text-xs text-amber-900">
                            <span className="font-semibold">
                                Cancel this bill?
                                {paidAmount > 0 ? ` (${formatInr(paidAmount)} will show as refund pending.)` : ''}
                            </span>
                            <button
                                type="button"
                                disabled={cancelling}
                                onClick={handleCancelBill}
                                className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-bold"
                            >
                                {cancelling ? 'Cancelling...' : 'Yes, cancel'}
                            </button>
                            <button
                                type="button"
                                onClick={() => setConfirmCancel(false)}
                                className="px-2.5 py-1 rounded border border-slate-300 bg-white font-semibold text-slate-700"
                            >
                                No
                            </button>
                        </div>
                    )}
                </div>

                {isAdmin && (
                    <div className="flex flex-wrap items-center gap-2">
                        {hasReceipts ? (
                            <span className="text-xs text-slate-500">
                                This bill has payments. Use <strong>Cancel bill</strong> instead.
                            </span>
                        ) : !confirmDelete ? (
                            <button
                                type="button"
                                onClick={() => {
                                    setConfirmCancel(false);
                                    setConfirmDelete(true);
                                }}
                                className="px-3 py-1.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-xs font-semibold text-rose-700"
                            >
                                Delete
                            </button>
                        ) : (
                            <div className="flex flex-wrap items-center gap-2 bg-rose-50 border border-rose-300 px-3 py-1.5 rounded-lg text-xs text-rose-900">
                                <span className="font-semibold">Delete this bill permanently?</span>
                                <button
                                    type="button"
                                    disabled={deleting}
                                    onClick={handleDeleteBill}
                                    className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white font-bold"
                                >
                                    {deleting ? 'Deleting...' : 'Yes, delete'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setConfirmDelete(false)}
                                    className="px-2.5 py-1 rounded border border-slate-300 bg-white font-semibold text-slate-700"
                                >
                                    No
                                </button>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};

export const V2BillingPage: React.FC = () => {
    const [rows, setRows] = useState<Record<string, any>[]>([]);
    const [loading, setLoading] = useState(false);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
    const [page, setPage] = useState(1);
    const [totalRows, setTotalRows] = useState(0);
    const [totalPages, setTotalPages] = useState(1);
    const [billingSummary, setBillingSummary] = useState<{
        totalBilled: number;
        totalCollected: number;
        pendingDue: number;
        pendingCount: number;
    }>({
        totalBilled: 0,
        totalCollected: 0,
        pendingDue: 0,
        pendingCount: 0,
    });
    const pageSize = 100;

    const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
    const [paymentsByBillId, setPaymentsByBillId] = useState<Record<string, V2BillingPayment[]>>({});
    const [loadingPaymentsId, setLoadingPaymentsId] = useState<string | null>(null);
    const [catalogItems, setCatalogItems] = useState<CatalogItem[]>([]);

    // Excel upload/download inline states (no pop-up forms)
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [pendingUpload, setPendingUpload] = useState<{ fileName: string; rows: Record<string, any>[] } | null>(null);
    const [uploadingExcel, setUploadingExcel] = useState(false);
    const [uploadReport, setUploadReport] = useState<{ inserted: number; updated: number; skipped: number; errors: Array<{ row: number; error: string }> } | null>(null);
    const [downloadingExcel, setDownloadingExcel] = useState(false);

    // Printable invoice/receipt state & page-level post-save banners
    const [clinics, setClinics] = useState<ClinicInfo[]>([]);
    const [printData, setPrintData] = useState<PrintDocumentData | null>(null);
    const [lastReceiptBanner, setLastReceiptBanner] = useState<{
        bill: Record<string, any>;
        payment: V2BillingPayment;
        payments: V2BillingPayment[];
    } | null>(null);
    const [lastCreatedBillBanner, setLastCreatedBillBanner] = useState<{
        bill: Record<string, any>;
        payments: V2BillingPayment[];
    } | null>(null);

    // New bill entry row state
    const [newPatientId, setNewPatientId] = useState<string | null>(null);
    const [newPatientName, setNewPatientName] = useState('');
    const [newCategory, setNewCategory] = useState('');
    const [newServiceName, setNewServiceName] = useState('');
    const [newPrice, setNewPrice] = useState('');
    const [newPaidNow, setNewPaidNow] = useState('');
    const [newMode, setNewMode] = useState('');
    const [newDate, setNewDate] = useState(() => todayIst());
    const [newBillNo, setNewBillNo] = useState('');
    const [newQty, setNewQty] = useState('1');
    const [newDisc, setNewDisc] = useState('0');
    const [newTax, setNewTax] = useState('0');
    const [newStatus, setNewStatus] = useState('');
    const [newNote, setNewNote] = useState('');
    const [showMoreFields, setShowMoreFields] = useState(false);
    const [confirmZeroSave, setConfirmZeroSave] = useState(false);
    const [savingNewBill, setSavingNewBill] = useState(false);
    const savingNewRef = useRef(false);

    const isAdmin = useMemo(() => readIsAdmin(), []);
    const storedUser = useMemo(() => readStoredUser(), []);
    const fallbackClinicName = storedUser?.clinic_name || storedUser?.clinicName || storedUser?.organization_name || 'Hospital / Clinic';

    const resolveClinicInfo = useCallback(
        (clinicId?: string | null): ClinicInfo => {
            const activeClinicId = localStorage.getItem('activeClinicId') || '';
            const matched =
                (clinicId ? clinics.find((c) => c.id === clinicId) : undefined) ||
                (activeClinicId ? clinics.find((c) => c.id === activeClinicId) : undefined) ||
                (clinics.length === 1 ? clinics[0] : undefined);
            if (matched) return matched;
            return { id: clinicId || activeClinicId || '', name: fallbackClinicName };
        },
        [clinics, fallbackClinicName],
    );

    useEffect(() => {
        apiV2.list<ClinicInfo>('clinics')
            .then((res) => {
                setClinics(res.data || []);
            })
            .catch(() => {});
        apiV2.list('treatments')
            .then((res) => {
                const items: CatalogItem[] = (res.data || [])
                    .filter((t: any) => t.is_active !== false && t.is_billable !== false)
                    .map((t: any) => ({
                        id: String(t.id),
                        service_type: String(t.service_type || 'General').trim(),
                        service_name: String(t.service_name || '').trim(),
                        service_cost: Math.max(0, Number(t.service_cost || 0)),
                        max_discount_pct: Number(t.max_discount_pct ?? 100),
                        tax_pct: Math.max(0, Number(t.tax_pct || 0)),
                    }))
                    .filter((t: CatalogItem) => t.service_name);
                setCatalogItems(items);
            })
            .catch(() => {});
    }, []);

    useEffect(() => {
        const clearPrint = () => setPrintData(null);
        window.addEventListener('afterprint', clearPrint);
        return () => window.removeEventListener('afterprint', clearPrint);
    }, []);

    const loadRows = useCallback(async (q?: string, status: StatusFilter = 'all', targetPage = 1) => {
        try {
            setLoading(true);
            setLoadError(null);
            const res = await apiV2.list('billing', {
                page: targetPage,
                limit: pageSize,
                search: q,
                status: status === 'all' ? undefined : status,
            });
            setRows(res.data || []);
            setTotalRows(res.total ?? (res.data || []).length);
            setTotalPages(res.totalPages ?? Math.max(1, Math.ceil((res.total ?? (res.data || []).length) / pageSize)));
            if (res.summary) {
                setBillingSummary({
                    totalBilled: Number(res.summary.totalBilled || 0),
                    totalCollected: Number(res.summary.totalCollected || 0),
                    pendingDue: Number(res.summary.pendingDue || 0),
                    pendingCount: Number(res.summary.pendingCount || 0),
                });
            }
        } catch (err: any) {
            const msg = toPlainError(err, 'Could not load bills. Please try again.');
            setLoadError(msg);
            toast.error(msg);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        const timer = setTimeout(() => {
            loadRows(search, statusFilter, page);
        }, 250);
        return () => clearTimeout(timer);
    }, [search, statusFilter, page, loadRows]);

    const categories = useMemo(() => {
        const set = new Set<string>(catalogItems.map((c) => c.service_type).filter(Boolean));
        const list = Array.from(set).sort((a, b) => a.localeCompare(b));
        if (!list.includes('Other')) list.push('Other');
        return list;
    }, [catalogItems]);

    const fetchPatientOptions = useCallback(async (query: string): Promise<SearchSelectOption[]> => {
        const res = await apiV2.searchOpVisitPatients(query, 20);
        return (res.data || []).map((p: V2PatientLookup) => ({
            id: p.id,
            value: p.name,
            label: p.name,
            badge: p.uhid || undefined,
            sublabel: [p.mobile, p.doctor_name].filter(Boolean).join(' · ') || undefined,
            meta: p,
        }));
    }, []);

    const fetchServiceOptions = useCallback(
        async (query: string): Promise<SearchSelectOption[]> => {
            const q = query.trim().toLowerCase();
            const activeCat = newCategory.trim().toLowerCase();
            const filtered = catalogItems
                .filter((t) => {
                    if (activeCat && activeCat !== 'other' && t.service_type.toLowerCase() !== activeCat) {
                        return false;
                    }
                    if (!q) return true;
                    return (
                        t.service_name.toLowerCase().includes(q) ||
                        t.service_type.toLowerCase().includes(q)
                    );
                })
                .slice(0, 30)
                .map((t) => ({
                    id: t.id,
                    value: t.service_name,
                    label: t.service_name,
                    badge: formatInr(t.service_cost),
                    sublabel: t.service_type,
                    meta: t,
                }));

            filtered.push({
                id: '__other__',
                value: 'Other (Custom Item)',
                label: 'Other (Custom Item)',
                badge: 'Custom',
                sublabel: 'Requires a short reason',
                meta: { isOther: true },
            });
            return filtered;
        },
        [catalogItems, newCategory],
    );

    const newTotal = useMemo(
        () => computeTotal(Number(newQty || 1), Number(newPrice || 0), Number(newDisc || 0), Number(newTax || 0)),
        [newQty, newPrice, newDisc, newTax],
    );
    const newPaidNum = newPaidNow.trim() === '' ? 0 : Math.max(0, round2(Number(newPaidNow || 0)));
    const newDue = newStatus === 'void' ? 0 : Math.max(0, round2(newTotal - newPaidNum));
    const reasonRequiredMessage = useMemo(
        () => getReasonRequirement(newServiceName, newCategory, Number(newPrice || 0), Number(newDisc || 0), catalogItems),
        [newServiceName, newCategory, newPrice, newDisc, catalogItems],
    );

    const resetNewBillForm = () => {
        setNewPatientId(null);
        setNewPatientName('');
        setNewCategory('');
        setNewServiceName('');
        setNewPrice('');
        setNewPaidNow('');
        setNewMode('');
        setNewDate(todayIst());
        setNewBillNo('');
        setNewQty('1');
        setNewDisc('0');
        setNewTax('0');
        setNewStatus('');
        setNewNote('');
        setConfirmZeroSave(false);
    };

    const submitNewBill = async (skipZeroCheck = false) => {
        if (savingNewBill || savingNewRef.current) return;
        const patient = newPatientName.trim();
        const service = newServiceName.trim();
        if (!patient) {
            toast.error('Please enter the patient name.');
            return;
        }
        if (!service) {
            toast.error('Please choose or enter a service.');
            return;
        }
        if (newPrice.trim() === '') {
            toast.error('Please enter the price.');
            return;
        }
        const priceVal = Number(newPrice);
        if (!Number.isFinite(priceVal) || priceVal < 0) {
            toast.error('Price must be 0 or more.');
            return;
        }
        if (reasonRequiredMessage && !newNote.trim()) {
            toast.error(reasonRequiredMessage);
            return;
        }
        if (newPaidNow.trim() !== '' && newTotal > 0 && newPaidNum > newTotal + 0.001) {
            toast.error(`Paid now cannot be more than the total (${formatInr(newTotal)}).`);
            return;
        }
        if (newPaidNum > 0 && !newMode) {
            toast.error('Please select the payment mode (Cash, UPI, Card, Bank Transfer, or Insurance).');
            return;
        }
        if (!skipZeroCheck && priceVal === 0) {
            setConfirmZeroSave(true);
            return;
        }

        try {
            savingNewRef.current = true;
            setSavingNewBill(true);
            setConfirmZeroSave(false);
            const res = await apiV2.create('billing', {
                bill_date: newDate,
                invoice_number: newBillNo.trim() || undefined,
                patient_id: newPatientId || undefined,
                patient_name: patient,
                category: newCategory || 'General',
                service_name: service,
                quantity: Number(newQty || 1),
                unit_price: priceVal,
                discount_pct: Number(newDisc || 0),
                tax_pct: Number(newTax || 0),
                paid_amount: newPaidNow.trim() === '' ? '' : newPaidNum,
                status: newStatus || '',
                payment_mode: newMode || undefined,
                notes: newNote.trim() || undefined,
            });
            const createdBill = res.data;
            let createdPayments: V2BillingPayment[] = [];
            if (createdBill?.id && Number(createdBill.paid_amount || 0) > 0 && createdBill.status !== 'void') {
                try {
                    const pRes = await apiV2.getBillingPayments(createdBill.id);
                    createdPayments = pRes.data || [];
                    setPaymentsByBillId((prev) => ({ ...prev, [createdBill.id]: createdPayments }));
                } catch {
                    createdPayments = [];
                }
            }
            if (createdBill?.id) {
                setLastReceiptBanner(null);
                setLastCreatedBillBanner({ bill: createdBill, payments: createdPayments });
            }
            resetNewBillForm();
            toast.success('Bill saved.');
            loadRows(search, statusFilter, 1);
            if (page !== 1) setPage(1);
        } catch (err: any) {
            toast.error(toPlainError(err, 'Could not save bill. Please try again.'));
        } finally {
            savingNewRef.current = false;
            setSavingNewBill(false);
        }
    };

    const fetchPaymentsForBill = useCallback(async (billId: string) => {
        try {
            setLoadingPaymentsId(billId);
            const res = await apiV2.getBillingPayments(billId);
            setPaymentsByBillId((prev) => ({ ...prev, [billId]: res.data || [] }));
        } catch (err: any) {
            toast.error(toPlainError(err, 'Could not load past payments.'));
        } finally {
            setLoadingPaymentsId((prev) => (prev === billId ? null : prev));
        }
    }, []);

    const handleToggleRow = useCallback(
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

    const handleBillUpdated = useCallback(
        (updatedBill: Record<string, any>) => {
            setRows((prev) => prev.map((r) => (r.id === updatedBill.id ? { ...r, ...updatedBill } : r)));
            loadRows(search, statusFilter, page);
        },
        [loadRows, search, statusFilter, page],
    );

    const handlePaymentSaved = useCallback(
        (billRow: Record<string, any>, payment: V2BillingPayment, updatedBill: Record<string, any>) => {
            const nextPayments = [payment, ...(paymentsByBillId[billRow.id] || [])];
            setRows((prev) => prev.map((r) => (r.id === billRow.id ? { ...r, ...updatedBill } : r)));
            setPaymentsByBillId((prev) => ({
                ...prev,
                [billRow.id]: nextPayments,
            }));
            const mergedBill = { ...billRow, ...updatedBill };
            if (payment.entry_type === 'payment') {
                setLastCreatedBillBanner(null);
                setLastReceiptBanner({
                    bill: mergedBill,
                    payment,
                    payments: nextPayments,
                });
            }
            // Refresh list & global Pending Due summary
            loadRows(search, statusFilter, page);
        },
        [loadRows, search, statusFilter, page, paymentsByBillId],
    );

    const handleBillDeleted = useCallback(
        (billId: string) => {
            setRows((prev) => prev.filter((r) => r.id !== billId));
            setExpandedRowId(null);
            loadRows(search, statusFilter, page);
        },
        [loadRows, search, statusFilter, page],
    );

    const handlePickExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            const buf = await file.arrayBuffer();
            const wb = XLSX.read(buf, { type: 'array' });
            const ws = wb.Sheets[wb.SheetNames[0]];
            const rawRows = XLSX.utils.sheet_to_json<Record<string, any>>(ws, { defval: '' });
            if (rawRows.length === 0) {
                toast.error('This Excel file is empty.');
                return;
            }
            const normalized = rawRows.map(normalizeBillingImportRow);
            setUploadReport(null);
            setPendingUpload({ fileName: file.name, rows: normalized });
        } catch {
            toast.error('Could not read this Excel file. Please upload a valid .xlsx, .xls, or .csv file.');
        } finally {
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const handleConfirmUpload = async (overwrite: boolean) => {
        if (!pendingUpload || uploadingExcel) return;
        try {
            setUploadingExcel(true);
            const res = await apiV2.importRows('billing', pendingUpload.rows, overwrite);
            setUploadReport({
                inserted: res.inserted,
                updated: res.updated,
                skipped: res.skipped,
                errors: res.errors || [],
            });
            setPendingUpload(null);
            setPaymentsByBillId({});
            setPage(1);
            await loadRows(search, statusFilter, 1);
            toast.success(`Upload done: ${res.inserted} added, ${res.updated} updated, ${res.skipped} skipped.`);
        } catch (err: any) {
            toast.error(toPlainError(err, 'Excel upload failed. Please try again.'));
        } finally {
            setUploadingExcel(false);
        }
    };

    // Downloads all bills matching the active search & filter — NO prompt!
    const handleDownloadExcel = async () => {
        if (downloadingExcel) return;
        try {
            setDownloadingExcel(true);
            const allRows: Record<string, any>[] = [];
            const batchLimit = 1000;
            let p = 1;
            while (true) {
                const res = await apiV2.list('billing', {
                    page: p,
                    limit: batchLimit,
                    search,
                    status: statusFilter === 'all' ? undefined : statusFilter,
                });
                const batch = res.data || [];
                allRows.push(...batch);
                const pages = res.totalPages ?? 1;
                if (p >= pages || batch.length === 0) break;
                p += 1;
            }
            const exportRows = allRows.map((r) => ({
                'Bill ID': r.id || '',
                Date: formatDateIst(r.bill_date),
                'Bill No.': r.invoice_number || '',
                Patient: r.patient_name || '',
                Category: r.category || '',
                Service: r.service_name || '',
                Qty: r.quantity ?? 1,
                Price: r.unit_price ?? 0,
                'Disc %': r.discount_pct ?? 0,
                'Tax %': r.tax_pct ?? 0,
                Total: r.line_total ?? 0,
                Paid: r.paid_amount ?? 0,
                Due: r.status === 'void' ? 0 : (r.balance ?? 0),
                Status: formatStatusLabel(r.status),
                Mode: r.payment_mode ? formatModeLabel(r.payment_mode) : '',
                Note: r.notes || '',
            }));
            const ws = XLSX.utils.json_to_sheet(exportRows);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'Bills');
            XLSX.writeFile(wb, `bills-${statusFilter}-${todayIst()}.xlsx`);
            toast.success(`Downloaded ${exportRows.length} bill${exportRows.length === 1 ? '' : 's'}.`);
        } catch (err: any) {
            toast.error(toPlainError(err, 'Could not download Excel. Please try again.'));
        } finally {
            setDownloadingExcel(false);
        }
    };

    const handleTriggerPrint = useCallback((data: PrintDocumentData) => {
        setPrintData(data);
        setTimeout(() => {
            window.print();
        }, 80);
    }, []);

    const handlePrintReceipt = useCallback(
        (bill: Record<string, any>, payment: V2BillingPayment, knownPayments?: V2BillingPayment[]) => {
            const list = knownPayments ?? paymentsByBillId[bill.id] ?? [payment];
            const balances = computeReceiptBalances(bill, list, payment);
            handleTriggerPrint({
                kind: 'receipt',
                bill,
                payment,
                netPaid: balances.netPaid,
                dueAfter: balances.dueAfter,
                balanceIsHistorical: balances.balanceIsHistorical,
                clinic: resolveClinicInfo(bill.clinic_id),
            });
        },
        [handleTriggerPrint, paymentsByBillId, resolveClinicInfo],
    );

    const handlePrintInvoice = useCallback(
        async (bill: Record<string, any>, knownPayments?: V2BillingPayment[]) => {
            let list = knownPayments ?? paymentsByBillId[bill.id];
            if (!list && bill?.id && Number(bill.payment_count || bill.paid_amount || 0) > 0) {
                try {
                    const res = await apiV2.getBillingPayments(bill.id);
                    list = res.data || [];
                    setPaymentsByBillId((prev) => ({ ...prev, [bill.id]: list! }));
                } catch {
                    list = [];
                }
            }
            handleTriggerPrint({
                kind: 'invoice',
                bill,
                payments: sortPaymentsChronological(list || []),
                clinic: resolveClinicInfo(bill.clinic_id),
            });
        },
        [handleTriggerPrint, paymentsByBillId, resolveClinicInfo],
    );

    const filterTabs: Array<{ key: StatusFilter; label: string }> = [
        { key: 'all', label: 'All' },
        { key: 'pending', label: `Pending (${billingSummary.pendingCount})` },
        { key: 'partial', label: 'Part paid' },
        { key: 'unpaid', label: 'Unpaid' },
        { key: 'paid', label: 'Paid' },
        { key: 'void', label: 'Cancelled' },
    ];

    return (
        <>
            {/* Main screen (hidden during print) */}
            <div className="space-y-3 print:hidden">
                {/* Header: Title, Pending Due, Upload / Download Excel */}
                <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h1 className="text-xl font-black text-slate-900">Billing</h1>
                            <p className="text-xs text-slate-500 mt-0.5">
                                All non-cancelled bills across your clinic
                            </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept=".xlsx,.xls,.csv"
                                onChange={handlePickExcel}
                                className="hidden"
                            />
                            <button
                                type="button"
                                disabled={uploadingExcel}
                                onClick={() => fileInputRef.current?.click()}
                                className="h-10 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-bold text-slate-800 inline-flex items-center gap-1.5"
                            >
                                <Upload size={15} />
                                {uploadingExcel ? 'Uploading...' : 'Upload Excel'}
                            </button>
                            <button
                                type="button"
                                disabled={downloadingExcel}
                                onClick={handleDownloadExcel}
                                className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white text-sm font-bold inline-flex items-center gap-1.5"
                            >
                                <Download size={15} />
                                {downloadingExcel ? 'Downloading...' : 'Download Excel'}
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setPaymentsByBillId({});
                                    loadRows(search, statusFilter, page);
                                    if (expandedRowId) fetchPaymentsForBill(expandedRowId);
                                }}
                                className="h-10 w-10 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-600 inline-flex items-center justify-center"
                                title="Refresh"
                            >
                                <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
                            </button>
                        </div>
                    </div>

                    {/* Filter tabs + Single search box */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                            {filterTabs.map((tab) => (
                                <button
                                    key={tab.key}
                                    type="button"
                                    onClick={() => {
                                        setStatusFilter(tab.key);
                                        setPage(1);
                                        setExpandedRowId(null);
                                    }}
                                    className={`h-9 px-3.5 rounded-full text-sm font-bold border transition-colors ${
                                        statusFilter === tab.key
                                            ? tab.key === 'pending'
                                                ? 'bg-rose-600 text-white border-rose-600'
                                                : 'bg-slate-900 text-white border-slate-900'
                                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                    }`}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>

                        <div className="relative flex-1 min-w-[240px] max-w-sm">
                            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => {
                                    setPage(1);
                                    setSearch(e.target.value);
                                }}
                                placeholder="Search patient name, bill no. or service..."
                                className="w-full h-10 pl-9 pr-3 text-sm border border-slate-300 rounded-xl bg-slate-50 focus:bg-white focus:border-emerald-600 outline-none"
                            />
                        </div>
                    </div>
                </div>

                {/* 3 Summary Cards (across all non-cancelled bills in clinic) */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3 shadow-xs">
                        <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">Total Billed</p>
                        <p className="text-2xl font-black text-slate-900 mt-0.5">{formatInr(billingSummary.totalBilled)}</p>
                        <p className="text-xs text-slate-400 mt-0.5">Excludes cancelled bills</p>
                    </div>
                    <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3 shadow-xs">
                        <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">Total Collected</p>
                        <p className="text-2xl font-black text-emerald-600 mt-0.5">{formatInr(billingSummary.totalCollected)}</p>
                        <p className="text-xs text-slate-400 mt-0.5">Net paid across all bills</p>
                    </div>
                    <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3 shadow-xs">
                        <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">Pending Due</p>
                        <p className="text-2xl font-black text-rose-600 mt-0.5">{formatInr(billingSummary.pendingDue)}</p>
                        <p className="text-xs text-amber-700 font-semibold mt-0.5">
                            {billingSummary.pendingCount} unpaid / part paid bill{billingSummary.pendingCount === 1 ? '' : 's'}
                        </p>
                    </div>
                </div>

                {/* Page-level newly created bill banner (Print invoice / Print receipt) */}
                {lastCreatedBillBanner && (
                    <div className="bg-emerald-50 border border-emerald-300 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="text-sm font-bold text-emerald-900">
                            Bill saved for {lastCreatedBillBanner.bill.patient_name}
                            {lastCreatedBillBanner.bill.invoice_number ? ` (${lastCreatedBillBanner.bill.invoice_number})` : ''}.
                            {' '}Total: {formatInr(lastCreatedBillBanner.bill.line_total)}
                            {' · '}Paid: {formatInr(lastCreatedBillBanner.bill.paid_amount)}
                            {' · '}Due: {formatInr(lastCreatedBillBanner.bill.status === 'void' ? 0 : (lastCreatedBillBanner.bill.balance ?? 0))}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            {lastCreatedBillBanner.payments[0] && (
                                <button
                                    type="button"
                                    onClick={() =>
                                        handlePrintReceipt(
                                            lastCreatedBillBanner.bill,
                                            lastCreatedBillBanner.payments[0],
                                            lastCreatedBillBanner.payments,
                                        )
                                    }
                                    className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 text-xs font-bold"
                                >
                                    <Printer size={14} /> Print receipt
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() =>
                                    handlePrintInvoice(lastCreatedBillBanner.bill, lastCreatedBillBanner.payments)
                                }
                                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                            >
                                <Printer size={14} /> Print invoice
                            </button>
                            <button
                                type="button"
                                onClick={() => setLastCreatedBillBanner(null)}
                                className="p-1.5 text-emerald-700 hover:text-emerald-950"
                                title="Close"
                            >
                                <X size={15} />
                            </button>
                        </div>
                    </div>
                )}

                {/* Page-level saved receipt banner (stays visible even if bill leaves Pending tab) */}
                {lastReceiptBanner && (
                    <div className="bg-emerald-50 border border-emerald-300 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="text-sm font-bold text-emerald-900">
                            Saved {formatInr(lastReceiptBanner.payment.amount)} for {lastReceiptBanner.bill.patient_name} by{' '}
                            {formatModeLabel(lastReceiptBanner.payment.payment_mode)}.{' '}
                            {Number(lastReceiptBanner.bill.balance || 0) > 0
                                ? `New due: ${formatInr(lastReceiptBanner.bill.balance)}.`
                                : 'Bill is now fully paid.'}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <button
                                type="button"
                                onClick={() =>
                                    handlePrintReceipt(
                                        lastReceiptBanner.bill,
                                        lastReceiptBanner.payment,
                                        lastReceiptBanner.payments,
                                    )
                                }
                                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 text-xs font-bold"
                            >
                                <Printer size={14} /> Print receipt
                            </button>
                            <button
                                type="button"
                                onClick={() =>
                                    handlePrintInvoice(lastReceiptBanner.bill, lastReceiptBanner.payments)
                                }
                                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                            >
                                <Printer size={14} /> Print invoice
                            </button>
                            <button
                                type="button"
                                onClick={() => setLastReceiptBanner(null)}
                                className="p-1.5 text-emerald-700 hover:text-emerald-950"
                                title="Close"
                            >
                                <X size={15} />
                            </button>
                        </div>
                    </div>
                )}

                {/* Inline Excel overwrite confirmation bar (no pop-up form) */}
                {pendingUpload && (
                    <div className="bg-amber-50 border border-amber-300 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="text-sm font-semibold text-amber-950">
                            “{pendingUpload.fileName}” ({pendingUpload.rows.length} row{pendingUpload.rows.length === 1 ? '' : 's'}).{' '}
                            <strong>Replace old entries?</strong>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <button
                                type="button"
                                disabled={uploadingExcel}
                                onClick={() => handleConfirmUpload(true)}
                                className="h-9 px-4 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold"
                            >
                                {uploadingExcel ? 'Uploading...' : 'Yes'}
                            </button>
                            <button
                                type="button"
                                disabled={uploadingExcel}
                                onClick={() => handleConfirmUpload(false)}
                                className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold"
                            >
                                No
                            </button>
                            <button
                                type="button"
                                disabled={uploadingExcel}
                                onClick={() => setPendingUpload(null)}
                                className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700"
                            >
                                Cancel
                            </button>
                        </div>
                    </div>
                )}

                {/* Inline upload summary / warnings */}
                {uploadReport && (
                    <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                            <div className="text-sm font-bold text-slate-800">
                                Upload complete: <span className="text-emerald-700">{uploadReport.inserted} added</span>,{' '}
                                <span className="text-blue-700">{uploadReport.updated} updated</span>,{' '}
                                <span className="text-slate-600">{uploadReport.skipped} skipped</span>
                            </div>
                            <button
                                type="button"
                                onClick={() => setUploadReport(null)}
                                className="text-slate-400 hover:text-slate-700 p-1"
                                title="Close"
                            >
                                <X size={15} />
                            </button>
                        </div>
                        {uploadReport.errors.length > 0 && (
                            <ul className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-2.5 space-y-1 max-h-40 overflow-y-auto">
                                {uploadReport.errors.map((er, idx) => (
                                    <li key={idx}>
                                        <strong>Row {er.row}:</strong> {er.error}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                )}

                {/* Table card with pinned NEW BILL entry row */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                    {/* JOB 1: Simple pinned NEW BILL entry row */}
                    <div className="bg-emerald-50/70 border-b-2 border-emerald-200 px-4 py-3 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-extrabold uppercase tracking-wide text-emerald-900">+ New bill</span>
                            <div className="flex flex-wrap items-center gap-4 text-sm">
                                <span className="text-slate-700">
                                    Total: <strong className="text-slate-900">{formatInr(newTotal)}</strong>
                                </span>
                                <span className="text-slate-700">
                                    Due: <strong className={newDue > 0 ? 'text-rose-600' : 'text-emerald-700'}>{formatInr(newDue)}</strong>
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setShowMoreFields((v) => !v)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-300 bg-white hover:bg-emerald-50 text-xs font-bold text-emerald-800"
                                >
                                    More {showMoreFields ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                                </button>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                            <div className="md:col-span-3 flex flex-col gap-1">
                                <label className="text-xs font-bold text-slate-700">Patient</label>
                                <SearchSelectInput
                                    value={newPatientName}
                                    placeholder="Search patient or type new name"
                                    emptyText="New patient name (will be saved as typed)"
                                    fetchOptions={fetchPatientOptions}
                                    onChange={(val) => {
                                        setNewPatientId(null);
                                        setNewPatientName(val);
                                    }}
                                    onSelect={(opt) => {
                                        const p = opt.meta as V2PatientLookup;
                                        setNewPatientId(p.id);
                                        setNewPatientName(p.name);
                                    }}
                                    onEnter={() => submitNewBill()}
                                    className="w-full h-10 px-3 border border-slate-300 rounded-xl bg-white text-sm outline-none focus:border-emerald-600"
                                />
                            </div>

                            <div className="md:col-span-3 flex flex-col gap-1">
                                <label className="text-xs font-bold text-slate-700">Service</label>
                                <SearchSelectInput
                                    value={newServiceName}
                                    placeholder="Choose service or Other"
                                    emptyText="Custom service (reason required)"
                                    fetchOptions={fetchServiceOptions}
                                    onChange={(val) => setNewServiceName(val)}
                                    onSelect={(opt) => {
                                        const meta = opt.meta as any;
                                        if (meta?.isOther) {
                                            setNewCategory('Other');
                                            setNewServiceName('Other (Custom Item)');
                                            return;
                                        }
                                        setNewServiceName(meta.service_name);
                                        setNewCategory(meta.service_type);
                                        setNewPrice(String(meta.service_cost));
                                        setNewTax(String(meta.tax_pct || 0));
                                    }}
                                    onEnter={() => submitNewBill()}
                                    className="w-full h-10 px-3 border border-slate-300 rounded-xl bg-white text-sm outline-none focus:border-emerald-600"
                                />
                            </div>

                            <div className="md:col-span-2 flex flex-col gap-1">
                                <label className="text-xs font-bold text-slate-700">Price (₹)</label>
                                <input
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={newPrice}
                                    onChange={(e) => setNewPrice(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                            e.preventDefault();
                                            submitNewBill();
                                        }
                                    }}
                                    placeholder="0"
                                    className="w-full h-10 px-3 border border-slate-300 rounded-xl bg-white text-sm font-semibold outline-none focus:border-emerald-600"
                                />
                            </div>

                            <div className="md:col-span-1 flex flex-col gap-1">
                                <label className="text-xs font-bold text-slate-700">Paid now</label>
                                <input
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={newPaidNow}
                                    onChange={(e) => setNewPaidNow(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                            e.preventDefault();
                                            submitNewBill();
                                        }
                                    }}
                                    placeholder="0"
                                    className="w-full h-10 px-2.5 border border-slate-300 rounded-xl bg-white text-sm font-semibold outline-none focus:border-emerald-600"
                                />
                            </div>

                            <div className="md:col-span-2 flex flex-col gap-1">
                                <label className="text-xs font-bold text-slate-700">Mode</label>
                                <select
                                    value={newMode}
                                    onChange={(e) => setNewMode(e.target.value)}
                                    className="w-full h-10 px-2.5 border border-slate-300 rounded-xl bg-white text-sm outline-none focus:border-emerald-600"
                                >
                                    <option value="">Select mode</option>
                                    {ALL_MODES.map((m) => (
                                        <option key={m.value} value={m.value}>{m.label}</option>
                                    ))}
                                </select>
                            </div>

                            <div className="md:col-span-1">
                                <button
                                    type="button"
                                    disabled={savingNewBill}
                                    onClick={() => submitNewBill()}
                                    className="w-full h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white text-sm font-extrabold"
                                >
                                    {savingNewBill ? '...' : 'Save'}
                                </button>
                            </div>
                        </div>

                        {/* Plain-English reason box — shown ONLY when required */}
                        {reasonRequiredMessage && (
                            <div className="flex flex-wrap items-center gap-2 bg-amber-50 border border-amber-300 rounded-xl px-3 py-2">
                                <span className="text-xs font-bold text-amber-900">{reasonRequiredMessage}</span>
                                <input
                                    type="text"
                                    value={newNote}
                                    onChange={(e) => setNewNote(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                            e.preventDefault();
                                            submitNewBill();
                                        }
                                    }}
                                    placeholder="Write reason here..."
                                    className="flex-1 min-w-[200px] h-9 px-3 border border-amber-400 rounded-lg bg-white text-sm outline-none focus:border-amber-600"
                                />
                            </div>
                        )}

                        {/* Inline ₹0 confirmation (no pop-up) */}
                        {confirmZeroSave && (
                            <div className="flex flex-wrap items-center gap-2 bg-amber-50 border border-amber-300 rounded-xl px-3 py-2 text-sm text-amber-950">
                                <span className="font-semibold">Price is ₹0. Save this ₹0 bill?</span>
                                <button
                                    type="button"
                                    disabled={savingNewBill}
                                    onClick={() => submitNewBill(true)}
                                    className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                                >
                                    Yes, save
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setConfirmZeroSave(false)}
                                    className="px-3 py-1 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700"
                                >
                                    No
                                </button>
                            </div>
                        )}

                        {/* Collapsible "More" fields */}
                        {showMoreFields && (
                            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 pt-2 border-t border-emerald-200/80">
                                <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
                                    Date
                                    <input
                                        type="date"
                                        value={newDate}
                                        onChange={(e) => setNewDate(e.target.value)}
                                        className="h-9 px-2.5 border border-slate-300 rounded-lg bg-white text-sm"
                                    />
                                </label>
                                <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
                                    Bill No.
                                    <input
                                        type="text"
                                        value={newBillNo}
                                        onChange={(e) => setNewBillNo(e.target.value)}
                                        placeholder="Auto"
                                        className="h-9 px-2.5 border border-slate-300 rounded-lg bg-white text-sm font-mono"
                                    />
                                </label>
                                <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
                                    Category
                                    <select
                                        value={newCategory}
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            setNewCategory(val);
                                            if (val === 'Other') setNewServiceName('Other (Custom Item)');
                                        }}
                                        className="h-9 px-2 border border-slate-300 rounded-lg bg-white text-sm"
                                    >
                                        <option value="">All</option>
                                        {categories.map((c) => (
                                            <option key={c} value={c}>{c}</option>
                                        ))}
                                    </select>
                                </label>
                                <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
                                    Qty
                                    <input
                                        type="number"
                                        min="1"
                                        value={newQty}
                                        onChange={(e) => setNewQty(e.target.value)}
                                        className="h-9 px-2.5 border border-slate-300 rounded-lg bg-white text-sm"
                                    />
                                </label>
                                <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
                                    Disc %
                                    <input
                                        type="number"
                                        min="0"
                                        max="100"
                                        value={newDisc}
                                        onChange={(e) => setNewDisc(e.target.value)}
                                        className="h-9 px-2.5 border border-slate-300 rounded-lg bg-white text-sm"
                                    />
                                </label>
                                <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
                                    Tax %
                                    <input
                                        type="number"
                                        min="0"
                                        max="100"
                                        value={newTax}
                                        onChange={(e) => setNewTax(e.target.value)}
                                        className="h-9 px-2.5 border border-slate-300 rounded-lg bg-white text-sm"
                                    />
                                </label>
                                <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700">
                                    Status
                                    <select
                                        value={newStatus}
                                        onChange={(e) => setNewStatus(e.target.value)}
                                        className="h-9 px-2 border border-slate-300 rounded-lg bg-white text-sm"
                                    >
                                        <option value="">Auto</option>
                                        <option value="unpaid">Unpaid</option>
                                        <option value="partial">Part paid</option>
                                        <option value="paid">Paid</option>
                                        <option value="void">Cancelled</option>
                                    </select>
                                </label>
                                {!reasonRequiredMessage && (
                                    <label className="flex flex-col gap-1 text-xs font-semibold text-slate-700 col-span-2 sm:col-span-4 lg:col-span-7">
                                        Note (optional)
                                        <input
                                            type="text"
                                            value={newNote}
                                            onChange={(e) => setNewNote(e.target.value)}
                                            placeholder="Optional note for this bill"
                                            className="h-9 px-2.5 border border-slate-300 rounded-lg bg-white text-sm"
                                        />
                                    </label>
                                )}
                            </div>
                        )}
                    </div>

                    {/* JOB 3: Clean 7-column + Action table (no horizontal scroll on standard laptops) */}
                    <div>
                        <table className="w-full table-fixed text-left border-collapse">
                            <thead className="bg-slate-100 border-b border-slate-200 text-xs font-bold uppercase tracking-wide text-slate-600">
                                <tr>
                                    <th className="py-2.5 pl-4 pr-2 w-[10%]">Date</th>
                                    <th className="py-2.5 px-2 w-[13%]">Bill No.</th>
                                    <th className="py-2.5 px-2 w-[17%]">Patient</th>
                                    <th className="py-2.5 px-2 w-[18%]">Service</th>
                                    <th className="py-2.5 px-2 w-[9%] text-right">Total</th>
                                    <th className="py-2.5 px-2 w-[12%] text-right">Paid</th>
                                    <th className="py-2.5 px-2 w-[10%] text-right">Due</th>
                                    <th className="py-2.5 pl-2 pr-4 w-[11%] text-right">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-sm">
                                {loading && rows.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                                            Loading bills...
                                        </td>
                                    </tr>
                                ) : loadError && rows.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="py-10 text-center text-sm text-rose-700 space-y-2">
                                            <div>{loadError}</div>
                                            <button
                                                type="button"
                                                onClick={() => loadRows(search, statusFilter, page)}
                                                className="px-4 py-1.5 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-xs font-bold text-rose-800"
                                            >
                                                Try again
                                            </button>
                                        </td>
                                    </tr>
                                ) : rows.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                                            No bills found.
                                        </td>
                                    </tr>
                                ) : (
                                    rows.map((row) => {
                                        const isExpanded = expandedRowId === row.id;
                                        const st = String(row.status || 'unpaid').toLowerCase();
                                        const due = st === 'void' ? 0 : Number(row.balance || 0);
                                        const refundPending = Number(row.refund_pending || 0);
                                        const count = Number(row.payment_count || 0);
                                        const refunded = Number(row.refunded_total || 0);
                                        const lastDate = formatShortDateIst(row.last_paid_date);
                                        const modesList = Array.isArray(row.payment_modes)
                                            ? row.payment_modes.map((m: string) => formatModeLabel(m).split(' ')[0]).join(' + ')
                                            : '';

                                        return (
                                            <React.Fragment key={row.id}>
                                                <tr
                                                    onClick={() => handleToggleRow(row)}
                                                    className={`cursor-pointer transition-colors ${
                                                        isExpanded
                                                            ? 'bg-emerald-50/60 border-l-4 border-emerald-600'
                                                            : 'hover:bg-slate-50'
                                                    }`}
                                                >
                                                    <td className="py-3 pl-4 pr-2 text-slate-700 whitespace-nowrap">
                                                        {formatDateIst(row.bill_date)}
                                                    </td>
                                                    <td className="py-3 px-2 font-mono text-xs text-slate-700 truncate" title={row.invoice_number}>
                                                        {row.invoice_number || '—'}
                                                    </td>
                                                    <td className="py-3 px-2 font-bold text-slate-900 truncate" title={row.patient_name}>
                                                        {row.patient_name}
                                                    </td>
                                                    <td className="py-3 px-2 text-slate-700 truncate" title={row.service_name}>
                                                        {row.service_name}
                                                    </td>
                                                    <td className="py-3 px-2 text-right font-semibold text-slate-900 whitespace-nowrap">
                                                        {formatInr(row.line_total)}
                                                    </td>
                                                    <td className="py-3 px-2 text-right whitespace-nowrap">
                                                        <div className="font-semibold text-emerald-700">{formatInr(row.paid_amount)}</div>
                                                        {(count > 0 || refunded > 0) && (
                                                            <div className="text-[11px] text-slate-500 leading-tight truncate">
                                                                {count > 0 ? `${count} receipt${count === 1 ? '' : 's'}` : ''}
                                                                {lastDate ? ` · ${lastDate}` : ''}
                                                                {refunded > 0 ? ' · incl. refund' : modesList && count > 1 ? ` · ${modesList}` : ''}
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="py-3 px-2 text-right whitespace-nowrap">
                                                        <div className={`font-extrabold ${due > 0 ? 'text-rose-600' : refundPending > 0 ? 'text-amber-700' : 'text-slate-400'}`}>
                                                            {refundPending > 0 ? formatInr(refundPending) : formatInr(due)}
                                                        </div>
                                                        <span className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold border ${getStatusPillClass(st, refundPending)}`}>
                                                            {st === 'void' && refundPending > 0 ? 'Refund due' : formatStatusLabel(st)}
                                                        </span>
                                                    </td>
                                                    <td className="py-3 pl-2 pr-4 text-right whitespace-nowrap">
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                handleToggleRow(row);
                                                            }}
                                                            className={`h-9 px-3 rounded-lg text-xs font-bold transition-colors ${
                                                                isExpanded
                                                                    ? 'bg-slate-900 text-white'
                                                                    : due > 0 && st !== 'void'
                                                                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                                                        : 'bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300'
                                                            }`}
                                                        >
                                                            {isExpanded
                                                                ? 'Close'
                                                                : due > 0 && st !== 'void'
                                                                    ? 'Take payment'
                                                                    : count > 0
                                                                        ? `View (${count})`
                                                                        : 'View'}
                                                        </button>
                                                    </td>
                                                </tr>
                                                {isExpanded && (
                                                    <tr className="border-b-2 border-emerald-200">
                                                        <td colSpan={8} className="p-0">
                                                            <BillDetailPanel
                                                                bill={row}
                                                                payments={paymentsByBillId[row.id] || []}
                                                                loadingPayments={loadingPaymentsId === row.id}
                                                                isAdmin={isAdmin}
                                                                catalogItems={catalogItems}
                                                                onClose={() => setExpandedRowId(null)}
                                                                onBillUpdated={handleBillUpdated}
                                                                onPaymentSaved={(payment, updatedBill) =>
                                                                    handlePaymentSaved(row, payment, updatedBill)
                                                                }
                                                                onBillDeleted={handleBillDeleted}
                                                                onPrintReceipt={(payment) =>
                                                                    handlePrintReceipt(row, payment, paymentsByBillId[row.id])
                                                                }
                                                                onPrintInvoice={() =>
                                                                    handlePrintInvoice(row, paymentsByBillId[row.id])
                                                                }
                                                            />
                                                        </td>
                                                    </tr>
                                                )}
                                            </React.Fragment>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>

                    {/* Footer & Pagination */}
                    <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                        <span>
                            {statusFilter === 'pending'
                                ? 'Showing oldest pending bills first · Click Take payment to collect'
                                : 'Click any row or button to view receipts or take payment'}
                        </span>
                        <div className="flex items-center gap-2">
                            {totalPages > 1 && (
                                <>
                                    <button
                                        type="button"
                                        disabled={page <= 1}
                                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                                        className="px-3 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 font-semibold"
                                    >
                                        Prev
                                    </button>
                                    <span className="font-semibold">
                                        Page {page} of {totalPages}
                                    </span>
                                    <button
                                        type="button"
                                        disabled={page >= totalPages}
                                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                                        className="px-3 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 font-semibold"
                                    >
                                        Next
                                    </button>
                                </>
                            )}
                            <span className="font-semibold ml-1">
                                {rows.length} of {totalRows} bill{totalRows === 1 ? '' : 's'}
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Printable Hospital Bill / Invoice & Payment Receipt (portaled to <body> so @media print renders cleanly) */}
            {printData &&
                createPortal(
                    <div id="billing-print-container" className="hidden">
                        {printData.kind === 'invoice' ? (() => {
                            const { bill, payments, clinic } = printData;
                            const qty = Math.max(1, Number(bill.quantity || 1));
                            const rate = round2(Number(bill.unit_price || 0));
                            const discPct = Math.min(100, Math.max(0, Number(bill.discount_pct || 0)));
                            const taxPct = Math.min(100, Math.max(0, Number(bill.tax_pct || 0)));
                            const grossAmt = round2(qty * rate);
                            const discAmt = round2(grossAmt * (discPct / 100));
                            const taxableAmt = round2(grossAmt - discAmt);
                            const taxAmt = round2(taxableAmt * (taxPct / 100));
                            const grandTotal = round2(Number(bill.line_total ?? taxableAmt + taxAmt));

                            const netPaid = round2(Number(bill.paid_amount || 0));
                            const isVoid = String(bill.status || '').toLowerCase() === 'void';
                            const balanceDue = isVoid ? 0 : Math.max(0, round2(grandTotal - netPaid));
                            const refundPending = isVoid && netPaid > 0 ? netPaid : 0;

                            const orderedPayments = sortPaymentsChronological(payments || []);
                            const collectedFromRows = round2(
                                orderedPayments
                                    .filter((p) => p.entry_type !== 'refund')
                                    .reduce((sum, p) => sum + Number(p.amount || 0), 0),
                            );
                            const refundedFromRows = round2(
                                orderedPayments
                                    .filter((p) => p.entry_type === 'refund')
                                    .reduce((sum, p) => sum + Number(p.amount || 0), 0),
                            );
                            const hasRowTotalMismatch =
                                (orderedPayments.length === 0 && netPaid > 0) ||
                                (orderedPayments.length > 0 && Math.abs(collectedFromRows - refundedFromRows - netPaid) > 0.05);

                            const singleFullPayment =
                                !isVoid &&
                                !hasRowTotalMismatch &&
                                balanceDue === 0 &&
                                grandTotal > 0 &&
                                orderedPayments.length === 1 &&
                                orderedPayments[0].entry_type !== 'refund'
                                    ? orderedPayments[0]
                                    : null;

                            const hasAnyRef = orderedPayments.some((p) => Boolean(p.reference_no && String(p.reference_no).trim()));
                            const hasBreakdown = discAmt > 0 || taxAmt > 0;

                            const stampLabel =
                                refundPending > 0
                                    ? 'REFUND PENDING'
                                    : isVoid
                                      ? 'CANCELLED'
                                      : String(bill.status || '').toLowerCase() === 'paid'
                                        ? 'PAID'
                                        : String(bill.status || '').toLowerCase() === 'partial'
                                          ? 'PART PAID'
                                          : 'UNPAID';
                            const stampClass =
                                stampLabel === 'PAID'
                                    ? 'bp-stamp bp-stamp-paid'
                                    : stampLabel === 'PART PAID' || stampLabel === 'REFUND PENDING'
                                      ? 'bp-stamp bp-stamp-warn'
                                      : stampLabel === 'CANCELLED'
                                        ? 'bp-stamp bp-stamp-void'
                                        : 'bp-stamp bp-stamp-due';

                            const staffName = storedUser?.name || storedUser?.email || 'Staff';

                            return (
                                <div className="bp-doc">
                                    {/* Hospital / Clinic Letterhead */}
                                    <div className="bp-header">
                                        <div>
                                            <div className="bp-clinic-row">
                                                <h1 className="bp-clinic-name">{clinic.name}</h1>
                                                {clinic.branch_code && (
                                                    <span className="bp-branch-badge">Branch: {clinic.branch_code}</span>
                                                )}
                                            </div>
                                            {clinic.address && <p className="bp-clinic-sub">{clinic.address}</p>}
                                            {(clinic.contact_phone || clinic.contact_email) && (
                                                <p className="bp-clinic-sub">
                                                    {clinic.contact_phone ? `Ph: ${clinic.contact_phone}` : ''}
                                                    {clinic.contact_phone && clinic.contact_email ? '  |  ' : ''}
                                                    {clinic.contact_email ? `Email: ${clinic.contact_email}` : ''}
                                                </p>
                                            )}
                                        </div>

                                        <div className="bp-doc-right">
                                            <div className="bp-doc-title">{isVoid ? 'CANCELLED BILL' : 'BILL / INVOICE'}</div>
                                            <span className={stampClass}>{stampLabel}</span>
                                        </div>
                                    </div>

                                    {/* Patient & Bill Details Grid */}
                                    <table className="bp-meta-box">
                                        <tbody>
                                            <tr>
                                                <td>
                                                    <table className="bp-kv">
                                                        <tbody>
                                                            <tr>
                                                                <td className="bp-k">Patient Name</td>
                                                                <td className="bp-colon">:</td>
                                                                <td className="bp-v"><strong>{bill.patient_name || '—'}</strong></td>
                                                            </tr>
                                                            <tr>
                                                                <td className="bp-k">Category</td>
                                                                <td className="bp-colon">:</td>
                                                                <td className="bp-v">{bill.category || 'General'}</td>
                                                            </tr>
                                                            <tr>
                                                                <td className="bp-k">Bill Status</td>
                                                                <td className="bp-colon">:</td>
                                                                <td className="bp-v">
                                                                    {formatStatusLabel(bill.status)}
                                                                    {refundPending > 0 ? ' (Refund Pending)' : ''}
                                                                </td>
                                                            </tr>
                                                        </tbody>
                                                    </table>
                                                </td>
                                                <td>
                                                    <table className="bp-kv">
                                                        <tbody>
                                                            <tr>
                                                                <td className="bp-k">Bill No.</td>
                                                                <td className="bp-colon">:</td>
                                                                <td className="bp-v bp-code">{bill.invoice_number || '—'}</td>
                                                            </tr>
                                                            <tr>
                                                                <td className="bp-k">Bill Date</td>
                                                                <td className="bp-colon">:</td>
                                                                <td className="bp-v bp-num">{formatDateIst(bill.bill_date)}</td>
                                                            </tr>
                                                            <tr>
                                                                <td className="bp-k">Printed On</td>
                                                                <td className="bp-colon">:</td>
                                                                <td className="bp-v bp-num">{formatDateTimeIst()}</td>
                                                            </tr>
                                                        </tbody>
                                                    </table>
                                                </td>
                                            </tr>
                                        </tbody>
                                    </table>

                                    {/* Itemized Service / Particulars Table */}
                                    <table className="bp-table">
                                        <thead>
                                            <tr>
                                                <th className="bp-center" style={{ width: '38px' }}>S.No</th>
                                                <th className="bp-left">Service / Particulars</th>
                                                <th className="bp-right" style={{ width: '44px' }}>Qty</th>
                                                <th className="bp-right" style={{ width: '82px' }}>Rate (₹)</th>
                                                <th className="bp-right" style={{ width: '56px' }}>Disc %</th>
                                                <th className="bp-right" style={{ width: '56px' }}>Tax %</th>
                                                <th className="bp-right" style={{ width: '92px' }}>Amount (₹)</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            <tr>
                                                <td className="bp-center bp-num">1</td>
                                                <td className="bp-left">
                                                    <div className="bp-service-title">{bill.service_name || '—'}</div>
                                                    {bill.category && <div className="bp-service-cat">{bill.category}</div>}
                                                </td>
                                                <td className="bp-right bp-num">{qty}</td>
                                                <td className="bp-right bp-num">{formatInr(rate)}</td>
                                                <td className="bp-right bp-num">{discPct > 0 ? `${discPct}%` : '—'}</td>
                                                <td className="bp-right bp-num">{taxPct > 0 ? `${taxPct}%` : '—'}</td>
                                                <td className="bp-right bp-num"><strong>{formatInr(hasBreakdown ? grossAmt : grandTotal)}</strong></td>
                                            </tr>
                                            {hasBreakdown && (
                                                <>
                                                    <tr className="bp-sub-row">
                                                        <td colSpan={6} className="bp-right">Gross Amount</td>
                                                        <td className="bp-right bp-num">{formatInr(grossAmt)}</td>
                                                    </tr>
                                                    {discAmt > 0 && (
                                                        <tr className="bp-sub-row">
                                                            <td colSpan={6} className="bp-right">Discount ({discPct}%)</td>
                                                            <td className="bp-right bp-num">− {formatInr(discAmt)}</td>
                                                        </tr>
                                                    )}
                                                    <tr className="bp-sub-row">
                                                        <td colSpan={6} className="bp-right">Taxable Amount</td>
                                                        <td className="bp-right bp-num">{formatInr(taxableAmt)}</td>
                                                    </tr>
                                                    {taxAmt > 0 && (
                                                        <tr className="bp-sub-row">
                                                            <td colSpan={6} className="bp-right">Tax / GST ({taxPct}%)</td>
                                                            <td className="bp-right bp-num">+ {formatInr(taxAmt)}</td>
                                                        </tr>
                                                    )}
                                                </>
                                            )}
                                            <tr className="bp-total-row">
                                                <td colSpan={6} className="bp-right" style={{ textTransform: 'uppercase' }}>
                                                    Grand Total
                                                </td>
                                                <td className="bp-right bp-num">{formatInr(grandTotal)}</td>
                                            </tr>
                                        </tbody>
                                    </table>

                                    {/* Amount in Words */}
                                    <div className="bp-words">
                                        <strong>Bill Amount in Words:</strong> {numberToIndianWords(grandTotal)}
                                    </div>

                                    {/* Single full payment strip OR full Installment / Term Payment table */}
                                    {singleFullPayment ? (
                                        <div className="bp-single-pay">
                                            <div className="bp-single-pay-items">
                                                <span>
                                                    <strong>Payment:</strong> Paid in Full ({formatInr(singleFullPayment.amount)})
                                                </span>
                                                <span>
                                                    <strong>Mode:</strong> {formatModeLabel(singleFullPayment.payment_mode)}
                                                </span>
                                                {singleFullPayment.reference_no && (
                                                    <span>
                                                        <strong>UTR / Ref:</strong>{' '}
                                                        <span className="bp-code">{singleFullPayment.reference_no}</span>
                                                    </span>
                                                )}
                                            </div>
                                            {singleFullPayment.paid_date && singleFullPayment.paid_date !== bill.bill_date && (
                                                <span className="bp-num">
                                                    <strong>Paid On:</strong> {formatDateIst(singleFullPayment.paid_date)}
                                                </span>
                                            )}
                                        </div>
                                    ) : (
                                        <div style={{ marginBottom: '12px' }}>
                                            <div className="bp-section-title">Payment Details (Installments / Receipts)</div>
                                            <table className="bp-table" style={{ marginBottom: 0 }}>
                                                <thead>
                                                    <tr>
                                                        <th className="bp-center" style={{ width: '36px' }}>S.No</th>
                                                        <th className="bp-left" style={{ width: '74px' }}>Date</th>
                                                        <th className="bp-left">Receipt No.</th>
                                                        <th className="bp-left" style={{ width: '60px' }}>Type</th>
                                                        <th className="bp-left" style={{ width: '62px' }}>Mode</th>
                                                        {hasAnyRef && <th className="bp-left">UTR / Ref No.</th>}
                                                        <th className="bp-left">Received By</th>
                                                        <th className="bp-right" style={{ width: '82px' }}>Amount (₹)</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {orderedPayments.length === 0 ? (
                                                        <tr>
                                                            <td
                                                                colSpan={hasAnyRef ? 8 : 7}
                                                                className="bp-center"
                                                                style={{ color: '#64748b', padding: '10px' }}
                                                            >
                                                                {netPaid > 0
                                                                    ? 'Individual receipt rows could not be loaded for this bill.'
                                                                    : 'No payments recorded yet.'}
                                                            </td>
                                                        </tr>
                                                    ) : (
                                                        orderedPayments.map((p, idx) => {
                                                            const isRefund = p.entry_type === 'refund';
                                                            return (
                                                                <tr key={p.id}>
                                                                    <td className="bp-center bp-num">{idx + 1}</td>
                                                                    <td className="bp-left bp-num">{formatDateIst(p.paid_date)}</td>
                                                                    <td className="bp-left bp-code">{p.receipt_number || '—'}</td>
                                                                    <td
                                                                        className={`bp-left ${isRefund ? 'bp-text-rose' : ''}`}
                                                                        style={{ fontWeight: 600, whiteSpace: 'nowrap' }}
                                                                    >
                                                                        {isRefund ? 'Refund' : 'Payment'}
                                                                    </td>
                                                                    <td className="bp-left" style={{ whiteSpace: 'nowrap' }}>
                                                                        {formatModeLabel(p.payment_mode)}
                                                                    </td>
                                                                    {hasAnyRef && (
                                                                        <td className="bp-left bp-num">{p.reference_no || '—'}</td>
                                                                    )}
                                                                    <td className="bp-left">{p.collected_by_name || '—'}</td>
                                                                    <td
                                                                        className={`bp-right bp-num ${isRefund ? 'bp-text-rose' : ''}`}
                                                                        style={{ fontWeight: 700 }}
                                                                    >
                                                                        {isRefund ? `− ${formatInr(p.amount)}` : formatInr(p.amount)}
                                                                    </td>
                                                                </tr>
                                                            );
                                                        })
                                                    )}
                                                </tbody>
                                            </table>
                                            {hasRowTotalMismatch && (
                                                <p className="bp-warn-note">
                                                    Note: Bill shows net paid total of {formatInr(netPaid)}.
                                                </p>
                                            )}
                                        </div>
                                    )}

                                    {/* Notes + Net Payment Summary Box */}
                                    <div className="bp-bottom-row">
                                        <div className="bp-notes-col">
                                            {bill.notes && (
                                                <div className="bp-notes-box">
                                                    <div className="bp-notes-label">Remarks / Notes</div>
                                                    <div>{bill.notes}</div>
                                                </div>
                                            )}
                                            {!singleFullPayment && orderedPayments.length > 1 && (
                                                <p className="bp-muted-note">
                                                    Payments are listed in chronological order (Term 1 onwards).
                                                </p>
                                            )}
                                        </div>

                                        <div className="bp-summary-box">
                                            <div className="bp-sum-line">
                                                <span>Bill Total</span>
                                                <span className="bp-num" style={{ fontWeight: 600 }}>{formatInr(grandTotal)}</span>
                                            </div>
                                            {!hasRowTotalMismatch && refundedFromRows > 0 && (
                                                <>
                                                    <div className="bp-sum-line">
                                                        <span>Total Collected</span>
                                                        <span className="bp-num" style={{ fontWeight: 600 }}>{formatInr(collectedFromRows)}</span>
                                                    </div>
                                                    <div className="bp-sum-line bp-text-rose">
                                                        <span>Total Refunded</span>
                                                        <span className="bp-num" style={{ fontWeight: 600 }}>− {formatInr(refundedFromRows)}</span>
                                                    </div>
                                                </>
                                            )}
                                            <div className="bp-sum-line bp-sum-line-paid">
                                                <span>{singleFullPayment ? 'Amount Paid' : 'Net Paid'}</span>
                                                <span className="bp-num bp-text-emerald">{formatInr(netPaid)}</span>
                                            </div>
                                            {refundPending > 0 ? (
                                                <div className="bp-sum-line bp-sum-final-warn">
                                                    <span>Refund Pending</span>
                                                    <span className="bp-num">{formatInr(refundPending)}</span>
                                                </div>
                                            ) : (
                                                <div className={`bp-sum-line ${balanceDue > 0 ? 'bp-sum-final-due' : 'bp-sum-final-ok'}`}>
                                                    <span>Balance Due</span>
                                                    <span className="bp-num">{formatInr(balanceDue)}</span>
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* Signatures */}
                                    <div className="bp-signatures">
                                        <div className="bp-sig-item">Prepared by: {staffName}</div>
                                        <div className="bp-sig-item">Patient / Attendant Signature</div>
                                        <div className="bp-sig-item bp-sig-item-bold">Authorised Signatory</div>
                                    </div>
                                    <p className="bp-footer-note">This is a computer-generated bill / invoice.</p>
                                </div>
                            );
                        })() : (
                            (() => {
                                const { bill, payment, netPaid, dueAfter, balanceIsHistorical, clinic } = printData;
                                const isRefund = payment.entry_type === 'refund';
                                return (
                                    <div className="bp-doc bp-doc-receipt">
                                        <div className="bp-header-center">
                                            <h1 className="bp-clinic-name">
                                                {clinic.name}
                                                {clinic.branch_code ? ` (${clinic.branch_code})` : ''}
                                            </h1>
                                            {clinic.address && <p className="bp-clinic-sub">{clinic.address}</p>}
                                            {(clinic.contact_phone || clinic.contact_email) && (
                                                <p className="bp-clinic-sub">
                                                    {clinic.contact_phone ? `Ph: ${clinic.contact_phone}` : ''}
                                                    {clinic.contact_phone && clinic.contact_email ? '  |  ' : ''}
                                                    {clinic.contact_email ? `Email: ${clinic.contact_email}` : ''}
                                                </p>
                                            )}
                                            <div className="bp-stamp bp-stamp-void" style={{ marginTop: '8px', borderColor: '#0f172a', background: '#ffffff', color: '#0f172a' }}>
                                                {isRefund ? 'REFUND RECEIPT' : 'PAYMENT RECEIPT'}
                                            </div>
                                        </div>

                                        <table className="bp-meta-box">
                                            <tbody>
                                                <tr>
                                                    <td>
                                                        <table className="bp-kv">
                                                            <tbody>
                                                                <tr>
                                                                    <td className="bp-k">Receipt No.</td>
                                                                    <td className="bp-colon">:</td>
                                                                    <td className="bp-v bp-code">{payment.receipt_number || '—'}</td>
                                                                </tr>
                                                                <tr>
                                                                    <td className="bp-k">Bill No.</td>
                                                                    <td className="bp-colon">:</td>
                                                                    <td className="bp-v bp-code">{bill.invoice_number || '—'}</td>
                                                                </tr>
                                                            </tbody>
                                                        </table>
                                                    </td>
                                                    <td>
                                                        <table className="bp-kv">
                                                            <tbody>
                                                                <tr>
                                                                    <td className="bp-k">Receipt Date</td>
                                                                    <td className="bp-colon">:</td>
                                                                    <td className="bp-v bp-num">{formatDateIst(payment.paid_date)}</td>
                                                                </tr>
                                                                <tr>
                                                                    <td className="bp-k">Bill Date</td>
                                                                    <td className="bp-colon">:</td>
                                                                    <td className="bp-v bp-num">{formatDateIst(bill.bill_date)}</td>
                                                                </tr>
                                                            </tbody>
                                                        </table>
                                                    </td>
                                                </tr>
                                            </tbody>
                                        </table>

                                        <table className="bp-kv" style={{ marginBottom: '10px' }}>
                                            <tbody>
                                                <tr>
                                                    <td className="bp-k" style={{ width: '120px' }}>Patient Name</td>
                                                    <td className="bp-colon">:</td>
                                                    <td className="bp-v"><strong>{bill.patient_name || '—'}</strong></td>
                                                </tr>
                                                <tr>
                                                    <td className="bp-k" style={{ width: '120px' }}>Service / Item</td>
                                                    <td className="bp-colon">:</td>
                                                    <td className="bp-v">{bill.service_name || '—'}</td>
                                                </tr>
                                            </tbody>
                                        </table>

                                        <div className="bp-receipt-amount-box">
                                            <div className="bp-receipt-line">
                                                <span>Payment Mode</span>
                                                <strong>{formatModeLabel(payment.payment_mode)}</strong>
                                            </div>
                                            {payment.reference_no && (
                                                <div className="bp-receipt-line">
                                                    <span>UTR / Ref No.</span>
                                                    <span className="bp-code">{payment.reference_no}</span>
                                                </div>
                                            )}
                                            <div className="bp-receipt-total">
                                                <span>{isRefund ? 'Amount Refunded' : 'Amount Received'}</span>
                                                <span className="bp-num">{formatInr(payment.amount)}</span>
                                            </div>
                                        </div>

                                        <div className="bp-words">
                                            <strong>Amount in Words:</strong> {numberToIndianWords(payment.amount)}
                                        </div>

                                        <div className="bp-receipt-summary">
                                            <div className="bp-receipt-line">
                                                <span>Bill Total</span>
                                                <span className="bp-num">{formatInr(bill.line_total)}</span>
                                            </div>
                                            <div className="bp-receipt-line">
                                                <span>{balanceIsHistorical ? 'Total Paid (upto this receipt)' : 'Current Total Paid (Net)'}</span>
                                                <span className="bp-num">{formatInr(netPaid)}</span>
                                            </div>
                                            <div className="bp-receipt-line bp-receipt-summary-due">
                                                <span>{balanceIsHistorical ? 'Balance After this Receipt' : 'Current Balance Due'}</span>
                                                <span className="bp-num">{formatInr(dueAfter)}</span>
                                            </div>
                                            {payment.notes && (
                                                <div style={{ marginTop: '6px', color: '#334155', fontSize: '10.5px' }}>
                                                    <strong>Note:</strong> {payment.notes}
                                                </div>
                                            )}
                                        </div>

                                        <div className="bp-signatures" style={{ marginTop: '34px' }}>
                                            <div className="bp-sig-item">
                                                {isRefund ? 'Issued by' : 'Received by'}: {payment.collected_by_name || storedUser?.name || 'Staff'}
                                            </div>
                                            <div className="bp-sig-item bp-sig-item-bold">Authorised Signatory</div>
                                        </div>
                                        <p className="bp-footer-note">
                                            Printed on {formatDateTimeIst()} · Computer-generated receipt.
                                        </p>
                                    </div>
                                );
                            })()
                        )}
                    </div>,
                    document.body,
                )}
        </>
    );
};

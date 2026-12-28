import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    AlertTriangle,
    Check,
    Download,
    Receipt,
    Terminal,
    Plus,
    RotateCcw,
    Save,
    Sparkles,
    Trash2,
    Upload,
    X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import toast from 'react-hot-toast';
import { billingApi, BillingDoctor, BillingGridMutation, BillingPayment, BillingRow, CatalogItem } from '../services/billingApi';
import { api } from '../services/api';
import { OrgCatalogModal } from './OrgCatalogModal';
import { ImportPreviewModal } from './ImportPreviewModal';
import { BillPaymentsModal } from './BillPaymentsModal';
import { BillingRevenuePanel } from './BillingRevenuePanel';

const EMPTY_ROW = (): BillingRow => ({
    tempId: `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    patient_name: '',
    service_name: '',
    category: 'General',
    quantity: 1,
    unit_price: 0,
    discount_pct: 0,
    tax_pct: 0,
    status: 'unpaid',
    payment_mode: '',
});

function computeTotal(row: BillingRow): number {
    const qty = Number(row.quantity || 0);
    const price = Number(row.unit_price || 0);
    const disc = Number(row.discount_pct || 0);
    const tax = Number(row.tax_pct || 0);
    return Math.round(qty * price * (1 - disc / 100) * (1 + tax / 100) * 100) / 100;
}

function computeEffectivePaid(row: BillingRow): number {
    if (row.status === 'void') return 0;
    const total = computeTotal(row);
    const rawPaid = Number(row.paid_amount || 0);
    if (rawPaid > 0) return Math.min(total > 0 ? total : rawPaid, Math.round(rawPaid * 100) / 100);
    if (row.status === 'paid' && total > 0) return total;
    return 0;
}

function computeBalanceDue(row: BillingRow): number {
    if (row.status === 'void') return 0;
    return Math.max(0, Math.round((computeTotal(row) - computeEffectivePaid(row)) * 100) / 100);
}

function getStatusBadgeClass(status: string): string {
    if (status === 'paid') return 'bg-emerald-50 text-emerald-700';
    if (status === 'partial') return 'bg-amber-50 text-amber-800';
    if (status === 'void') return 'bg-slate-100 text-slate-500';
    return 'bg-rose-50 text-rose-700';
}

export const BillingLedgerView: React.FC = () => {
    const [isLedgerModalOpen, setIsLedgerModalOpen] = useState(false);
    const [isOrgCatalogOpen, setIsOrgCatalogOpen] = useState(false);
    const [isNewSheetOnly, setIsNewSheetOnly] = useState(false);
    const [activeView, setActiveView] = useState<'ledger' | 'revenue'>('ledger');
    const [doctors, setDoctors] = useState<BillingDoctor[]>([]);
    const [doctorFilter, setDoctorFilter] = useState<string>('all');
    const [paymentModalBill, setPaymentModalBill] = useState<BillingRow | null>(null);
    const [modalPayments, setModalPayments] = useState<Array<BillingPayment & { invoice_number?: string; service_name?: string }>>([]);
    const [modalPaymentsLoading, setModalPaymentsLoading] = useState<boolean>(false);
    const [modalPaymentsRefreshKey, setModalPaymentsRefreshKey] = useState<number>(0);

    const { isOrgAdmin, canRefund } = (() => {
        try {
            const u = JSON.parse(localStorage.getItem('user') || 'null');
            const orgAdmin = Boolean(u?.is_org_admin);
            const refundAllowed =
                orgAdmin ||
                Boolean(u?.is_clinic_admin) ||
                Boolean(u?.is_super_admin) ||
                String(u?.role || '').toLowerCase() === 'admin';
            return { isOrgAdmin: orgAdmin, canRefund: refundAllowed };
        } catch {
            return { isOrgAdmin: false, canRefund: false };
        }
    })();
    const [focusedPatientName, setFocusedPatientName] = useState<string | null>(null);
    const [rows, setRows] = useState<BillingRow[]>([EMPTY_ROW()]);
    const [undoStack, setUndoStack] = useState<BillingRow[][]>([]);
    const [deletedIds, setDeletedIds] = useState<string[]>([]);
    const [pendingDeleteIndex, setPendingDeleteIndex] = useState<number | null>(null);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [statusFilter, setStatusFilter] = useState<string>('all');
    const [modeFilter, setModeFilter] = useState<string>('all');
    const [categoryFilter, setCategoryFilter] = useState<string>('all');
    const [selectedMonth, setSelectedMonth] = useState<string>('all');
    const [currentPage, setCurrentPage] = useState<number>(1);
    const pageSize = 20;
    const [selectedPatientId, setSelectedPatientId] = useState<string>('all');
    const [patientSearch, setPatientSearch] = useState<string>('');
    const [debouncedSearch, setDebouncedSearch] = useState<string>('');
    const [billingPreview, setBillingPreview] = useState<{
        isOpen: boolean;
        fileName: string;
        greenRows: any[];
        yellowRows: any[];
        redRows: any[];
        originalHeaderAoA: any[][];
        originalColCount: number;
        originalMerges?: XLSX.Range[];
    } | null>(null);
    const [isBillingPreviewCommitting, setIsBillingPreviewCommitting] = useState(false);
    const [isParsingBillingImport, setIsParsingBillingImport] = useState(false);
    const [billingProgress, setBillingProgress] = useState<{ done: number; total: number } | null>(null);

    useEffect(() => {
        const cleaned = patientSearch
            .trim()
            .replace(/\s*\[[^\]]*\]\s*$/, '')
            .replace(/\s*\([^)]*\)\s*$/, '')
            .trim();
        const t = setTimeout(() => setDebouncedSearch(cleaned), 250);
        return () => clearTimeout(t);
    }, [patientSearch]);

    useEffect(() => {
        setCurrentPage(1);
    }, [patientSearch, selectedPatientId, statusFilter, modeFilter, categoryFilter, doctorFilter, selectedMonth]);
    const [showPatientDropdown, setShowPatientDropdown] = useState<boolean>(false);
    const [catalog, setCatalog] = useState<CatalogItem[]>([]);
    const [opPatients, setOpPatients] = useState<{ id: string; name: string; uhid?: string; branch_code?: string; mobile?: string; email?: string; gender?: string; age?: string | number; area?: string; city?: string }[]>([]);
    const [modalPatientSearch, setModalPatientSearch] = useState<string>('');
    const [activeModalPatientRow, setActiveModalPatientRow] = useState<number | null>(null);
    const [focusedPatientInfo, setFocusedPatientInfo] = useState<{ id?: string; name: string; uhid?: string; branch_code?: string; mobile?: string; email?: string; gender?: string; age?: string | number; area?: string; city?: string } | null>(null);
    const [isSaving, setIsSaving] = useState(false);

    // Chat command pop-out state
    const [isChatOpen, setIsChatOpen] = useState(false);
    const [chatPos, setChatPos] = useState<{ x: number; y: number } | null>(null);
    const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number; moved: boolean } | null>(null);
    const widgetRef = useRef<HTMLDivElement>(null);
    const [command, setCommand] = useState('');
    const [chatMessages, setChatMessages] = useState<{ role: 'user' | 'bot'; text: string }[]>([
        { role: 'bot', text: 'Hi! Tell me what to bill, e.g. "Bill Manju IVF Consultation paid via upi" or "show unpaid".' },
    ]);
    const [pendingMutations, setPendingMutations] = useState<BillingGridMutation[] | null>(null);
    const [isParsing, setIsParsing] = useState(false);
    const chatInputRef = useRef<HTMLInputElement>(null);
    const importInputRef = useRef<HTMLInputElement>(null);

    const loadLedger = useCallback(async (status = statusFilter, month = selectedMonth, search = debouncedSearch, doctor = doctorFilter) => {
        try {
            const res = await billingApi.getLedger({
                status,
                scope: isOrgAdmin ? 'org' : 'branch',
                month,
                search: search || undefined,
                doctor_id: doctor !== 'all' ? doctor : undefined,
            });
            if (res.success && res.data.length > 0) {
                setRows(res.data);
            } else {
                setRows([]);
            }
        } catch {
            setRows([]);
        }
    }, [statusFilter, selectedMonth, debouncedSearch, doctorFilter, isOrgAdmin]);

    useEffect(() => {
        loadLedger();
        billingApi.getCatalog().then((res) => {
            if (res.success) setCatalog(res.data);
        }).catch(() => { });
        billingApi.getDoctors(isOrgAdmin ? 'org' : 'branch').then((res) => {
            if (res.success && Array.isArray(res.data)) setDoctors(res.data);
        }).catch(() => { });
    }, [loadLedger, isOrgAdmin]);

    useEffect(() => {
        const activeQuery = (modalPatientSearch || patientSearch || '').replace(/\s*\[[^\]]+\]\s*$/, '').replace(/\s*\([^)]+\)\s*$/, '').trim();
        const timer = setTimeout(() => {
            api.getPatients({ page: 1, limit: 200, q: activeQuery, scope: 'org' }).then((res: any) => {
                const items = Array.isArray(res)
                    ? res
                    : Array.isArray(res?.data)
                        ? res.data
                        : res?.data?.items || res?.items || [];
                setOpPatients(items.map((p: any) => ({
                    id: p.id,
                    name: p.full_name || p.name || 'Unknown',
                    uhid: p.uhid || p.patient_uid || p.clinic_patient_id,
                    branch_code: p.branch_code || p.clinic?.branch_code || undefined,
                    mobile: p.mobile || p.phone || '',
                    email: p.email || '',
                    gender: p.gender || '',
                    age: p.age || '',
                    area: p.area || '',
                    city: p.city || '',
                })));
            }).catch(() => { });
        }, 250);
        return () => clearTimeout(timer);
    }, [patientSearch, modalPatientSearch]);

    useEffect(() => {
        if (!isLedgerModalOpen || !focusedPatientName) {
            if (!focusedPatientName) setFocusedPatientInfo(null);
            return;
        }
        const localMatch = opPatients.find((p) => p.name.trim().toLowerCase() === focusedPatientName.trim().toLowerCase());
        if (localMatch) {
            setFocusedPatientInfo(localMatch);
            return;
        }
        api.getPatients({ page: 1, limit: 5, q: focusedPatientName, scope: 'org' }).then((res: any) => {
            const items = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : res?.data?.items || res?.items || [];
            const match = items.find((p: any) => (p.full_name || p.name || '').trim().toLowerCase() === focusedPatientName.trim().toLowerCase()) || items[0];
            if (match) {
                setFocusedPatientInfo({
                    id: match.id,
                    name: match.full_name || match.name || focusedPatientName,
                    uhid: match.uhid || match.patient_uid || match.clinic_patient_id,
                    branch_code: match.branch_code || match.clinic?.branch_code || undefined,
                    mobile: match.mobile || match.phone || '',
                    email: match.email || '',
                    gender: match.gender || '',
                    age: match.age || '',
                    area: match.area || '',
                    city: match.city || '',
                });
            }
        }).catch(() => { });
    }, [isLedgerModalOpen, focusedPatientName, opPatients]);

    // Auto-load patient's undergone treatments into billing grid when a patient is selected
    useEffect(() => {
        if (selectedPatientId === 'all') return;
        const activePatient = opPatients.find((p) => p.id === selectedPatientId);
        if (!activePatient) return;

        api.getPatientTreatments(selectedPatientId).then((res: any) => {
            const treatments = Array.isArray(res)
                ? res
                : Array.isArray(res?.data)
                    ? res.data
                    : res?.data?.items || res?.items || [];
            if (!treatments.length) return;

            setRows((prev) => {
                const existingServices = new Set(
                    prev
                        .filter((r) => r.patient_id === selectedPatientId || r.patient_name.toLowerCase() === activePatient.name.toLowerCase())
                        .map((r) => r.service_name.toLowerCase())
                );
                const newRows: BillingRow[] = [];
                for (const t of treatments) {
                    const serviceName = t.treatment_name || t.procedure_name || t.name || t.title || 'Treatment';
                    if (existingServices.has(serviceName.toLowerCase())) continue;
                    const matchedCatalog = catalog.find((c) => c.name.toLowerCase() === serviceName.toLowerCase());
                    const unitPrice = Number(t.cost ?? t.price ?? t.amount ?? matchedCatalog?.default_price ?? 0);
                    const taxPct = Number(matchedCatalog?.tax_pct ?? 0);
                    const row: BillingRow = {
                        ...EMPTY_ROW(),
                        patient_id: activePatient.id,
                        patient_name: activePatient.name,
                        service_name: serviceName,
                        category: t.category || matchedCatalog?.category || 'Treatment',
                        quantity: 1,
                        unit_price: unitPrice,
                        discount_pct: 0,
                        tax_pct: taxPct,
                        status: 'unpaid',
                        notes: t.notes || t.status || '',
                    };
                    row.line_total = computeTotal(row);
                    newRows.push(row);
                }
                if (newRows.length === 0) return prev;
                toast.success(`Loaded ${newRows.length} treatment(s) for ${activePatient.name}`);
                return [...prev.filter((r) => r.patient_name || r.service_name), ...newRows];
            });
        }).catch(() => { });
    }, [selectedPatientId, opPatients, catalog]);

    // Global shortcuts: Ctrl+K or / focuses chat bar; Ctrl+Z undoes grid edit
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                setIsChatOpen(true);
                setTimeout(() => chatInputRef.current?.focus(), 50);
            } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && document.activeElement?.tagName !== 'INPUT') {
                if (undoStack.length > 0) {
                    e.preventDefault();
                    const prev = undoStack[undoStack.length - 1];
                    setUndoStack((s) => s.slice(0, -1));
                    setRows(prev);
                    toast.success('Undid last grid change');
                }
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [undoStack]);

    const startDrag = (e: React.MouseEvent) => {
        if (!widgetRef.current) return;
        const rect = widgetRef.current.getBoundingClientRect();
        dragRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            origX: rect.left,
            origY: rect.top,
            moved: false,
        };
        const onMouseMove = (ev: MouseEvent) => {
            if (!dragRef.current) return;
            const dx = ev.clientX - dragRef.current.startX;
            const dy = ev.clientY - dragRef.current.startY;
            if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
                dragRef.current.moved = true;
            }
            setChatPos({
                x: Math.max(8, Math.min(window.innerWidth - 120, dragRef.current.origX + dx)),
                y: Math.max(8, Math.min(window.innerHeight - 60, dragRef.current.origY + dy)),
            });
        };
        const onMouseUp = () => {
            dragRef.current = null;
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('mouseup', onMouseUp);
        };
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
    };

    const pushUndo = (snapshot: BillingRow[]) => {
        setUndoStack((prev) => [...prev.slice(-19), snapshot]);
    };

    const updateCell = (index: number, field: keyof BillingRow, value: any) => {
        let safeValue = value;
        if (field === 'discount_pct') {
            const num = Number(value || 0);
            if (num > 15) {
                toast.error('Maximum allowed discount is 15%');
                safeValue = 15;
            } else if (num < 0) {
                safeValue = 0;
            }
        }
        pushUndo(rows);
        setRows((prev) => {
            const next = [...prev];
            const updated = { ...next[index], [field]: safeValue };
            if (field === 'patient_name') {
                const rawVal = String(value || '');
                const cleanedName = rawVal.replace(/\s*\[[^\]]+\]\s*$/, '').replace(/\s*\([^)]+\)\s*$/, '').trim().toLowerCase();
                const matchedPatient = opPatients.find(
                    (p) =>
                        p.name.toLowerCase() === rawVal.toLowerCase() ||
                        p.name.toLowerCase() === cleanedName ||
                        (p.uhid && rawVal.includes(p.uhid))
                );
                if (matchedPatient) {
                    updated.patient_id = matchedPatient.id;
                    updated.patient_name = matchedPatient.name;
                } else {
                    updated.patient_id = undefined;
                }
            }
            if (field === 'service_name') {
                const match = catalog.find((c) => c.name.toLowerCase() === String(value).toLowerCase());
                if (match) {
                    updated.unit_price = match.default_price;
                    updated.tax_pct = match.tax_pct;
                    updated.category = match.category;
                }
            }
            if (field === 'doctor_id') {
                const doc = doctors.find((d) => d.id === String(value));
                updated.doctor_name = doc?.name || null;
            }
            const total = computeTotal(updated);
            updated.line_total = total;
            if (field === 'status') {
                if (safeValue === 'paid') updated.paid_amount = total;
                else if (safeValue === 'unpaid' || safeValue === 'void') updated.paid_amount = 0;
            }
            if (field === 'paid_amount') {
                const p = Math.max(0, Math.min(total, Number(safeValue || 0)));
                updated.paid_amount = p;
                if (updated.status !== 'void') {
                    updated.status = p >= total && total > 0 ? 'paid' : p > 0 ? 'partial' : 'unpaid';
                }
            }
            updated.balance_due = computeBalanceDue(updated);
            next[index] = updated;
            return next;
        });
    };

    const addRow = () => {
        pushUndo(rows);
        const activePatient = selectedPatientId !== 'all'
            ? opPatients.find((p) => p.id === selectedPatientId)
            : undefined;
        const firstDraft = rows.find((r) => !r.id && r.patient_name);
        const newRow = EMPTY_ROW();
        if (focusedPatientName) {
            newRow.patient_name = focusedPatientName;
        } else if (activePatient) {
            newRow.patient_id = activePatient.id;
            newRow.patient_name = activePatient.name;
        } else if (firstDraft) {
            newRow.patient_id = firstDraft.patient_id;
            newRow.patient_name = firstDraft.patient_name;
        }
        setRows((prev) => [...prev, newRow]);
    };

    const deleteRow = (index: number) => {
        pushUndo(rows);
        const target = rows[index];
        if (target?.id) {
            setDeletedIds((prev) => [...prev, target.id!]);
        }
        setRows((prev) => {
            const next = prev.filter((_, i) => i !== index);
            return next.length > 0 ? next : [EMPTY_ROW()];
        });
    };

    const confirmDeleteRow = () => {
        if (pendingDeleteIndex === null) return;
        deleteRow(pendingDeleteIndex);
        setPendingDeleteIndex(null);
    };

    const handlePasteFromExcel = (e: React.ClipboardEvent<HTMLTableElement>) => {
        const text = e.clipboardData.getData('text/plain');
        if (!text || !text.includes('\t')) return;
        e.preventDefault();
        pushUndo(rows);
        const pastedRows: BillingRow[] = text
            .trim()
            .split(/\r?\n/)
            .map((line) => {
                const [patient_name = '', service_name = '', qty = '1', price = '0', disc = '0', tax = '0'] = line.split('\t');
                const row: BillingRow = {
                    ...EMPTY_ROW(),
                    patient_name: patient_name.trim(),
                    service_name: service_name.trim(),
                    quantity: Number(qty) || 1,
                    unit_price: Number(price) || 0,
                    discount_pct: Number(disc) || 0,
                    tax_pct: Number(tax) || 0,
                };
                row.line_total = computeTotal(row);
                return row;
            });
        setRows((prev) => [...prev.filter((r) => r.patient_name || r.service_name), ...pastedRows]);
        toast.success(`Pasted ${pastedRows.length} row(s) from clipboard`);
    };

    const handleSaveAll = async () => {
        const validRows = rows.filter((r) => r.patient_name.trim() && r.service_name.trim());
        if (validRows.length === 0 && deletedIds.length === 0) {
            toast.error('Add at least one row with Patient and Service');
            return;
        }
        setIsSaving(true);
        try {
            const res = await billingApi.batchUpsert(validRows, deletedIds);
            if (res.success) {
                toast.success('Billing ledger saved');
                setDeletedIds([]);
                if (res.data?.length) setRows(res.data);
                setIsLedgerModalOpen(false);
                loadLedger();
            } else {
                toast.error(res.error || 'Failed to save ledger');
            }
        } catch (err: any) {
            toast.error(err?.message || 'Save failed');
        } finally {
            setIsSaving(false);
        }
    };

    const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setIsParsingBillingImport(true);
        await new Promise((r) => setTimeout(r, 30));
        try {
            const buf = await file.arrayBuffer();
            const wb = XLSX.read(buf, { type: 'array' });
            const matrixSheetName = wb.SheetNames.find((n) => {
                const s = wb.Sheets[n];
                const rows2: any[][] = XLSX.utils.sheet_to_json(s, { header: 1, defval: '' });
                const sub = (rows2[1] || []).map((v) => String(v || '').trim().toLowerCase());
                return sub.includes('cash') && sub.includes('upi');
            });
            const targetSheetName =
                matrixSheetName ||
                wb.SheetNames.find((n) => n.toLowerCase().includes('rejected') || (n.toLowerCase().includes('billing') && !n.toLowerCase().includes('billing data'))) ||
                wb.SheetNames[0];
            const ws = wb.Sheets[targetSheetName];
            const aoa: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
            const row0 = (aoa[0] || []).map((v) => String(v || '').trim());
            const row1 = (aoa[1] || []).map((v) => String(v || '').trim());

            const isMatrixFormat = row1.some((c) => c.toLowerCase() === 'cash') && row1.some((c) => c.toLowerCase() === 'upi');
            if (isMatrixFormat) {
                const rejectionColIdx = row0.findIndex((h) => h.toLowerCase() === 'rejection reason');
                const uhidColIdx = row0.findIndex((h) => ['uhid', 'op desk uhid', 'opdesk uhid', 'op desk id'].includes(h.toLowerCase()));
                const originalColCount = rejectionColIdx >= 0 ? rejectionColIdx : Math.max(row0.length, row1.length);

                // Resolve category name for each column from row0 (carry forward merged header)
                const colCategory: string[] = [];
                let activeCat = '';
                for (let c = 0; c < originalColCount; c++) {
                    if (row0[c]) activeCat = row0[c];
                    colCategory[c] = activeCat;
                }

                const parseExcelSerialToIso = (val: any): string => {
                    if (typeof val === 'number' && val > 20000 && val < 90000) {
                        const d = XLSX.SSF.parse_date_code(val);
                        if (d) return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
                    }
                    const s = String(val || '').trim();
                    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
                    if (/^\d+(\.\d+)?$/.test(s)) {
                        const d = XLSX.SSF.parse_date_code(Number(s));
                        if (d) return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
                    }
                    return '';
                };

                const parsedRows: any[] = [];
                for (let r = 2; r < aoa.length; r++) {
                    const rawArr = aoa[r] || [];
                    const trimmed = rawArr.slice(0, originalColCount);
                    const patientId = String(trimmed[0] ?? '').trim();
                    const name = String(trimmed[1] ?? '').trim();
                    const appDateRaw = trimmed[2];
                    const companyName = String(trimmed[3] ?? '').trim();
                    const uhid = uhidColIdx >= 0 ? String(trimmed[uhidColIdx] ?? '').trim() : '';
                    // Skip totals row where both Patient Id and Name are blank
                    if (!patientId && !name) continue;

                    const items: { category: string; payment_mode: string; amount: number }[] = [];
                    const remarkParts: string[] = [];
                    for (let c = 4; c < originalColCount; c++) {
                        if (c === uhidColIdx) continue;
                        const modeLabel = row1[c];
                        const cellVal = trimmed[c];
                        if (['cash', 'card', 'bank', 'upi'].includes(modeLabel.toLowerCase())) {
                            const amt = Number(cellVal || 0);
                            if (!isNaN(amt) && amt > 0) {
                                items.push({ category: colCategory[c] || 'General', payment_mode: modeLabel, amount: amt });
                            }
                        } else if (String(cellVal || '').trim()) {
                            remarkParts.push(String(cellVal).trim());
                        }
                    }

                    parsedRows.push({
                        rowIndex: r + 1,
                        patientId,
                        ...(uhid ? { uhid } : {}),
                        name,
                        appDate: parseExcelSerialToIso(appDateRaw),
                        companyName,
                        remarks: remarkParts.join(' | '),
                        items,
                        rawAoA: trimmed,
                        rawRow: { patientId, name, appDate: appDateRaw, companyName },
                    });
                }

                const previewRes = await billingApi.previewBillingImport({
                    rows: parsedRows,
                    branchMode: 'patient_home_branch',
                });
                if (!previewRes.success || !previewRes.data) {
                    toast.error(previewRes.error || 'Billing preview failed');
                    return;
                }
                const rawAoAByRow = new Map<number, any[]>(parsedRows.map((p) => [p.rowIndex, p.rawAoA]));
                const attachRawAoA = (list: any[]) => (list || []).map((item) => ({ ...item, rawAoA: item.rawAoA || rawAoAByRow.get(item.rowIndex) || [] }));
                setBillingPreview({
                    isOpen: true,
                    fileName: file.name,
                    greenRows: attachRawAoA(previewRes.data.green),
                    yellowRows: attachRawAoA(previewRes.data.yellow),
                    redRows: attachRawAoA(previewRes.data.red),
                    originalHeaderAoA: [row0.slice(0, originalColCount), row1.slice(0, originalColCount)],
                    originalColCount,
                    originalMerges: ws['!merges'],
                });
                return;
            }

            // Standard flat billing sheet fallback
            const data = XLSX.utils.sheet_to_json<any>(ws);
            if (!data.length) {
                toast.error('No rows found in file');
                return;
            }
            const imported: BillingRow[] = data.map((r: any) => {
                const row: BillingRow = {
                    ...EMPTY_ROW(),
                    invoice_number: String(r['BILL ID'] || r.Invoice || r.invoice_number || '').replace(/^#/, '').trim() || undefined,
                    patient_name: String(r['PATIENT NAME'] || r.Patient || r.patient_name || '').trim(),
                    service_name: String(r['SERVICE / TREATMENT'] || r.Service || r.service_name || r['Service / Item'] || 'OP Billing').trim(),
                    category: String(r.CATEGORY || r.Category || r.category || 'General').trim(),
                    quantity: Number(r.Qty || r.quantity || 1),
                    unit_price: Number(r['TOTAL AMOUNT'] || r['Unit Price'] || r.Price || r.unit_price || 0),
                    discount_pct: Number(r['Discount %'] || r['Disc %'] || r.discount_pct || 0),
                    tax_pct: Number(r['Tax %'] || r.tax_pct || 0),
                    status: (String(r.STATUS || r.Status || r.status || 'paid').toLowerCase() as any) || 'paid',
                    payment_mode: (String(r['PAYMENT MODE'] || r.Mode || r.payment_mode || '').toLowerCase() as any) || '',
                };
                row.line_total = computeTotal(row);
                return row;
            });
            pushUndo(rows);
            setRows((prev) => [...prev, ...imported]);
            setIsNewSheetOnly(true);
            setIsLedgerModalOpen(true);
            toast.success(`Imported ${imported.length} row(s)`);
        } catch (err: any) {
            toast.error(err?.message || 'Failed to parse Excel/CSV file');
        } finally {
            setIsParsingBillingImport(false);
            e.target.value = '';
        }
    };

    const handleExportXlsx = () => {
        const exportData = rows.map((r) => ({
            Invoice: r.invoice_number || 'DRAFT',
            Date: r.bill_date || '',
            Patient: r.patient_name,
            Doctor: r.doctor_name || 'Unassigned',
            Service: r.service_name,
            Category: r.category || 'General',
            Qty: r.quantity,
            'Unit Price': r.unit_price,
            'Discount %': r.discount_pct,
            'Tax %': r.tax_pct,
            Total: computeTotal(r),
            Paid: computeEffectivePaid(r),
            Due: computeBalanceDue(r),
            Status: r.status,
            Mode: r.payment_mode || '',
        }));
        const ws = XLSX.utils.json_to_sheet(exportData);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Billing Ledger');
        XLSX.writeFile(wb, `billing-ledger-${new Date().toISOString().slice(0, 10)}.xlsx`);
    };

    const handleChatSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const userText = command.trim();
        if (!userText) return;
        setChatMessages((prev) => [...prev, { role: 'user', text: userText }]);
        setCommand('');
        setIsParsing(true);
        try {
            const res = await billingApi.parseChatCommand(userText, selectedIds);
            if (res.success && res.mutations.length > 0) {
                let nextRows = [...rows.filter((r) => r.patient_name || r.service_name)];
                let hasRowChange = false;

                for (const mut of res.mutations) {
                    if (mut.action === 'filter' && mut.filter?.status) {
                        setStatusFilter(mut.filter.status);
                        loadLedger(mut.filter.status);
                    } else if (mut.action === 'add_row' && mut.row) {
                        const newRow: BillingRow = {
                            ...EMPTY_ROW(),
                            ...mut.row,
                            quantity: mut.row.quantity ?? 1,
                            unit_price: mut.row.unit_price ?? 0,
                            discount_pct: mut.row.discount_pct ?? 0,
                            tax_pct: mut.row.tax_pct ?? 0,
                            status: mut.row.status || 'unpaid',
                        };
                        newRow.line_total = computeTotal(newRow);
                        nextRows.push(newRow);
                        hasRowChange = true;
                    } else if (mut.action === 'mark_paid' && mut.target_id) {
                        nextRows = nextRows.map((r) =>
                            (r.id || r.tempId) === mut.target_id
                                ? { ...r, status: 'paid', payment_mode: mut.row?.payment_mode || r.payment_mode }
                                : r
                        );
                        hasRowChange = true;
                    }
                }

                if (hasRowChange) {
                    const saveRes = await billingApi.batchUpsert(nextRows, deletedIds);
                    if (saveRes.success && saveRes.data?.length) {
                        setRows(saveRes.data);
                        setDeletedIds([]);
                    } else {
                        setRows(nextRows);
                    }
                }

                const summary = res.mutations.map((m) => m.summary).join(' | ');
                setChatMessages((prev) => [
                    ...prev,
                    { role: 'bot', text: hasRowChange ? `Added & saved: ${summary}` : summary },
                ]);
                toast.success(hasRowChange ? 'Added & saved to ledger' : 'Filter applied');
            } else {
                setChatMessages((prev) => [...prev, { role: 'bot', text: 'Sorry, I could not understand that billing command.' }]);
            }
        } catch {
            setChatMessages((prev) => [...prev, { role: 'bot', text: 'Chat parser unavailable right now.' }]);
        } finally {
            setIsParsing(false);
        }
    };

    const applyPendingMutations = () => {
        if (!pendingMutations) return;
        pushUndo(rows);
        let nextRows = [...rows.filter((r) => r.patient_name || r.service_name)];

        for (const mut of pendingMutations) {
            if (mut.action === 'filter' && mut.filter?.status) {
                setStatusFilter(mut.filter.status);
                loadLedger(mut.filter.status);
            } else if (mut.action === 'add_row' && mut.row) {
                const newRow: BillingRow = {
                    ...EMPTY_ROW(),
                    ...mut.row,
                    quantity: mut.row.quantity ?? 1,
                    unit_price: mut.row.unit_price ?? 0,
                    discount_pct: mut.row.discount_pct ?? 0,
                    tax_pct: mut.row.tax_pct ?? 0,
                    status: mut.row.status || 'unpaid',
                };
                newRow.line_total = computeTotal(newRow);
                nextRows.push(newRow);
            } else if (mut.action === 'mark_paid' && mut.target_id) {
                nextRows = nextRows.map((r) =>
                    (r.id || r.tempId) === mut.target_id
                        ? { ...r, status: 'paid', payment_mode: mut.row?.payment_mode || r.payment_mode }
                        : r
                );
            }
        }

        if (nextRows.length === 0) nextRows = [EMPTY_ROW()];
        setRows(nextRows);
        setPendingMutations(null);
        setCommand('');
        toast.success('Applied chat command to ledger');
    };

    const visibleRows = useMemo(() => {
        const activePatient = selectedPatientId !== 'all' ? opPatients.find((p) => p.id === selectedPatientId) : undefined;
        const q = patientSearch.trim().toLowerCase().replace(/\s*\([^)]*\)\s*$/, '').trim();
        const activeName = (activePatient?.name || '').trim().toLowerCase();
        return rows.filter((r) => {
            if (!r.patient_name && !r.service_name) return true;
            const rName = (r.patient_name || '').trim().toLowerCase();
            if (activePatient) {
                const matchesPatient =
                    r.patient_id === selectedPatientId ||
                    rName === activeName ||
                    (activeName && rName.includes(activeName));
                if (!matchesPatient) return false;
            } else if (q) {
                const matchesText =
                    rName.includes(q) ||
                    (r.invoice_number || '').toLowerCase().includes(q) ||
                    (r.service_name || '').toLowerCase().includes(q) ||
                    (r.category || '').toLowerCase().includes(q) ||
                    (r.bill_date || '').toLowerCase().includes(q);
                if (!matchesText) return false;
            }
            if (statusFilter === 'pending') {
                if (r.status !== 'unpaid' && r.status !== 'partial') return false;
            } else if (statusFilter !== 'all' && r.status !== statusFilter) {
                return false;
            }
            if (doctorFilter === 'unassigned') {
                if (r.doctor_id) return false;
            } else if (doctorFilter !== 'all' && r.doctor_id !== doctorFilter) {
                return false;
            }
            if (modeFilter !== 'all' && (r.payment_mode || '').toLowerCase() !== modeFilter.toLowerCase()) return false;
            if (categoryFilter !== 'all' && (r.category || 'General').toLowerCase() !== categoryFilter.toLowerCase()) return false;
            return true;
        });
    }, [rows, selectedPatientId, patientSearch, opPatients, statusFilter, doctorFilter, modeFilter, categoryFilter]);

    const totals = useMemo(() => {
        return visibleRows.reduce(
            (acc, r) => {
                if (r.status === 'void') return acc;
                const t = computeTotal(r);
                const p = computeEffectivePaid(r);
                acc.grand = Math.round((acc.grand + t) * 100) / 100;
                acc.paid = Math.round((acc.paid + p) * 100) / 100;
                acc.due = Math.round((acc.due + Math.max(0, t - p)) * 100) / 100;
                return acc;
            },
            { grand: 0, paid: 0, due: 0 }
        );
    }, [visibleRows]);

    const modalRows = useMemo(() => {
        if (isNewSheetOnly) {
            return visibleRows.filter((r) => !r.id && !r.tempId?.startsWith('trial-'));
        }
        if (focusedPatientName) {
            const target = focusedPatientName.trim().toLowerCase();
            return visibleRows.filter((r) => (r.patient_name || '').trim().toLowerCase() === target);
        }
        return visibleRows;
    }, [visibleRows, isNewSheetOnly, focusedPatientName]);

    const savedModalBills = useMemo(
        () => modalRows.filter((r) => Boolean(r.id)),
        [modalRows],
    );

    const savedModalBillIdsKey = useMemo(
        () => savedModalBills.map((r) => r.id).sort().join(','),
        [savedModalBills],
    );

    useEffect(() => {
        if (!isLedgerModalOpen || isNewSheetOnly || !savedModalBillIdsKey) {
            setModalPayments([]);
            return;
        }
        let cancelled = false;
        setModalPaymentsLoading(true);
        Promise.all(
            savedModalBills.map(async (bill) => {
                try {
                    const res = await billingApi.getBillPayments(bill.id!);
                    if (!res.success || !Array.isArray(res.data)) return [];
                    return res.data.map((p) => ({
                        ...p,
                        invoice_number: bill.invoice_number,
                        service_name: bill.service_name,
                    }));
                } catch {
                    return [];
                }
            }),
        )
            .then((lists) => {
                if (cancelled) return;
                const merged = lists.flat().sort((a, b) => {
                    const dateDiff = String(b.paid_date || '').localeCompare(String(a.paid_date || ''));
                    if (dateDiff !== 0) return dateDiff;
                    return String(b.created_at || '').localeCompare(String(a.created_at || ''));
                });
                setModalPayments(merged);
            })
            .finally(() => {
                if (!cancelled) setModalPaymentsLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [isLedgerModalOpen, isNewSheetOnly, savedModalBillIdsKey, modalPaymentsRefreshKey]);

    const modalTotals = useMemo(() => {
        return modalRows.reduce(
            (acc, r) => {
                if (r.status === 'void') return acc;
                const t = computeTotal(r);
                const p = computeEffectivePaid(r);
                acc.grand = Math.round((acc.grand + t) * 100) / 100;
                acc.paid = Math.round((acc.paid + p) * 100) / 100;
                acc.due = Math.round((acc.due + Math.max(0, t - p)) * 100) / 100;
                return acc;
            },
            { grand: 0, paid: 0, due: 0 }
        );
    }, [modalRows]);

    const groupedPatients = useMemo(() => {
        const map = new Map<string, {
            key: string;
            representative: BillingRow;
            count: number;
            totalAmount: number;
            totalPaid: number;
            totalDue: number;
            paidCount: number;
            partialCount: number;
            unpaidCount: number;
            voidCount: number;
            status: 'paid' | 'partial' | 'unpaid' | 'void';
        }>();

        visibleRows
            .filter((r) => r.patient_name || r.service_name)
            .forEach((r) => {
                const key = (r.patient_name || r.service_name || 'unknown').trim().toLowerCase();
                const isVoid = r.status === 'void';
                const amt = isVoid ? 0 : computeTotal(r);
                const paid = isVoid ? 0 : computeEffectivePaid(r);
                const due = isVoid ? 0 : Math.max(0, Math.round((amt - paid) * 100) / 100);
                const existing = map.get(key);
                if (!existing) {
                    map.set(key, {
                        key,
                        representative: r,
                        count: 1,
                        totalAmount: amt,
                        totalPaid: paid,
                        totalDue: due,
                        paidCount: r.status === 'paid' ? 1 : 0,
                        partialCount: r.status === 'partial' ? 1 : 0,
                        unpaidCount: r.status === 'unpaid' ? 1 : 0,
                        voidCount: isVoid ? 1 : 0,
                        status: r.status,
                    });
                } else {
                    existing.count += 1;
                    existing.totalAmount = Math.round((existing.totalAmount + amt) * 100) / 100;
                    existing.totalPaid = Math.round((existing.totalPaid + paid) * 100) / 100;
                    existing.totalDue = Math.round((existing.totalDue + due) * 100) / 100;
                    if (r.status === 'paid') existing.paidCount += 1;
                    if (r.status === 'partial') existing.partialCount += 1;
                    if (r.status === 'unpaid') existing.unpaidCount += 1;
                    if (isVoid) existing.voidCount += 1;
                    const nonVoidCount = existing.count - existing.voidCount;
                    if (nonVoidCount === 0) {
                        existing.status = 'void';
                    } else if (existing.totalDue <= 0.001 && existing.paidCount === nonVoidCount) {
                        existing.status = 'paid';
                    } else if (existing.totalPaid > 0 || existing.partialCount > 0 || existing.paidCount > 0) {
                        existing.status = 'partial';
                    } else {
                        existing.status = 'unpaid';
                    }
                    // Keep the most recent bill_date as the representative row
                    const prevTime = existing.representative.bill_date ? new Date(existing.representative.bill_date).getTime() : 0;
                    const currTime = r.bill_date ? new Date(r.bill_date).getTime() : 0;
                    if (currTime > prevTime) {
                        existing.representative = r;
                    }
                }
            });

        return Array.from(map.values());
    }, [visibleRows]);

    return (
        <div className="flex flex-col min-h-full md:h-full w-full max-w-full overflow-x-hidden bg-[#F4F5F7] text-[#0D0E10] p-3 sm:p-5 gap-3 sm:gap-4">
            {/* Top KPI Strip (Mint Bento SaaS) */}
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 sm:gap-4 pb-1 w-full">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4 flex-1 w-full">
                    <div className="relative rounded-3xl bg-gradient-to-br from-[#6BF5A3]/85 via-[#8EF8B9]/75 to-[#D4FDE5]/65 backdrop-blur-xl border border-white/60 shadow-[0_12px_32px_rgba(94,242,154,0.18)] p-4 sm:p-5 flex flex-col justify-between gap-2 min-w-0">
                        <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-full bg-white/60 flex items-center justify-center text-[#0D0E10] font-semibold text-xs shrink-0">
                                ₹
                            </div>
                            <p className="text-xs sm:text-sm font-semibold text-[#0D0E10] truncate">
                                {selectedMonth === 'all'
                                    ? 'Revenue — All Months'
                                    : `Revenue — ${new Date(`${selectedMonth}-01T00:00:00`).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}`}
                            </p>
                        </div>
                        <div className="flex flex-wrap items-baseline gap-2">
                            <span className="font-display text-2xl sm:text-3xl font-bold text-[#0D0E10]">₹{totals.grand.toLocaleString()}</span>
                            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#0D0E10] text-white">+{visibleRows.length} bills</span>
                        </div>
                    </div>
                    <div className="bg-white rounded-3xl border border-[rgba(13,14,16,0.04)] p-4 sm:p-5 flex flex-col justify-between gap-2 min-w-0">
                        <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-full bg-[#F4F5F7] flex items-center justify-center text-[#0D0E10] font-semibold text-xs shrink-0">
                                %
                            </div>
                            <p className="text-xs sm:text-sm font-medium text-[#8B929A]">Payments received</p>
                        </div>
                        <div className="flex flex-wrap items-baseline gap-2">
                            <span className="font-display text-2xl sm:text-3xl font-bold text-[#0D0E10]">₹{totals.paid.toLocaleString()}</span>
                            <span className="text-xs font-medium text-[#8B929A]">Due: ₹{totals.due.toLocaleString()}</span>
                        </div>
                        <div className="flex items-center gap-[3px] w-full overflow-hidden pt-1">
                            {(() => {
                                const filled = totals.grand > 0 ? Math.round((totals.paid / totals.grand) * 36) : 0;
                                return Array.from({ length: 36 }).map((_, idx) => (
                                    <span key={idx} className={`flex-1 max-w-[3px] min-w-[2px] rounded-full ${idx === filled - 1 && filled > 0 ? 'h-5 bg-[#5EF29A]' : idx < filled ? 'h-3.5 bg-[#5EF29A]' : 'h-3.5 bg-[#E5E7EB]'}`} />
                                ));
                            })()}
                        </div>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
                    <input
                        ref={importInputRef}
                        type="file"
                        accept=".xlsx,.xls,.csv"
                        onChange={handleImportFile}
                        className="hidden"
                    />
                    {isOrgAdmin && (
                        <button
                            type="button"
                            onClick={() => setIsOrgCatalogOpen(true)}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-full border border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100 cursor-pointer"
                        >
                            Org Catalog
                        </button>
                    )}
                    {isOrgAdmin && (
                        <>
                            <button
                                type="button"
                                onClick={() => {
                                    const row0 = [
                                        'Patient Id', 'Name', 'App Date', 'Company Name', 'OP Desk UHID',
                                        'OP', '', '', '',
                                        'Scan', '', '', '',
                                        'Lab', '', '', '',
                                    ];
                                    const row1 = [
                                        '', '', '', '', '',
                                        'Cash', 'Card', 'Bank', 'UPI',
                                        'Cash', 'Card', 'Bank', 'UPI',
                                        'Cash', 'Card', 'Bank', 'UPI',
                                    ];
                                    const ws = XLSX.utils.aoa_to_sheet([row0, row1]);
                                    ws['!merges'] = [
                                        { s: { r: 0, c: 5 }, e: { r: 0, c: 8 } },
                                        { s: { r: 0, c: 9 }, e: { r: 0, c: 12 } },
                                        { s: { r: 0, c: 13 }, e: { r: 0, c: 16 } },
                                    ];
                                    const wb = XLSX.utils.book_new();
                                    XLSX.utils.book_append_sheet(wb, ws, 'Billing Data');
                                    XLSX.writeFile(wb, 'Billing_Import_Format.xlsx');
                                }}
                                title="Download Empty Billing Import Format (.xlsx)"
                                className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-full border border-slate-200 bg-white hover:bg-slate-50"
                            >
                                <Download className="w-3.5 h-3.5" /> Format
                            </button>
                            <button
                                type="button"
                                onClick={() => importInputRef.current?.click()}
                                className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-full border border-slate-200 bg-white hover:bg-slate-50"
                            >
                                <Upload className="w-3.5 h-3.5" /> Import
                            </button>
                        </>
                    )}
                    <button
                        type="button"
                        onClick={handleExportXlsx}
                        className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-full border border-slate-200 bg-white hover:bg-slate-50"
                    >
                        <Download className="w-3.5 h-3.5" /> Export
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setIsNewSheetOnly(true);
                            setFocusedPatientName(null);
                            setRows((prev) => [...prev.filter((r) => r.id || r.tempId?.startsWith('trial-')), EMPTY_ROW()]);
                            setIsLedgerModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded-full bg-neutral-950 text-white hover:bg-neutral-800 shadow-xs"
                    >
                        <Plus className="w-3.5 h-3.5" /> Add New Log Sheet
                    </button>
                </div>
            </div>

            {/* Underline Tabs: Bill | Pending / Due | Payment Received | Revenue */}
            <div className="flex flex-wrap items-center gap-5 sm:gap-6 border-b border-slate-200 text-xs font-semibold">
                {[
                    { label: 'Bill', view: 'ledger' as const, value: 'all' },
                    { label: 'Pending / Due', view: 'ledger' as const, value: 'pending' },
                    { label: 'Payment Received', view: 'ledger' as const, value: 'paid' },
                    { label: 'Revenue (Daily & Doctor)', view: 'revenue' as const, value: 'revenue' },
                ].map((tab) => {
                    const active = tab.view === 'revenue'
                        ? activeView === 'revenue'
                        : activeView === 'ledger' && statusFilter === tab.value;
                    return (
                        <button
                            key={tab.value}
                            type="button"
                            onClick={() => {
                                if (tab.view === 'revenue') {
                                    setActiveView('revenue');
                                } else {
                                    setActiveView('ledger');
                                    setStatusFilter(tab.value);
                                    loadLedger(tab.value);
                                }
                            }}
                            className={`pb-2.5 border-b-2 transition-colors whitespace-nowrap cursor-pointer ${active
                                ? 'border-neutral-950 text-neutral-950'
                                : 'border-transparent text-slate-400 hover:text-slate-700'
                                }`}
                        >
                            {tab.label}
                        </button>
                    );
                })}
            </div>

            {activeView === 'revenue' ? (
                <BillingRevenuePanel
                    scope={isOrgAdmin ? 'org' : 'branch'}
                    month={selectedMonth}
                    onMonthChange={setSelectedMonth}
                    doctorId={doctorFilter}
                    onDoctorChange={setDoctorFilter}
                    doctors={doctors}
                />
            ) : (
                <>

            {/* Search & Filter Row */}
            <div className="flex flex-col md:flex-row md:flex-wrap md:items-center md:justify-between gap-3 w-full">
                <div className="relative w-full md:w-auto">
                    <input
                        type="text"
                        value={patientSearch}
                        onFocus={() => setShowPatientDropdown(true)}
                        onBlur={() => setTimeout(() => setShowPatientDropdown(false), 180)}
                        onChange={(e) => {
                            setPatientSearch(e.target.value);
                            setCurrentPage(1);
                            setShowPatientDropdown(true);
                            if (!e.target.value) setSelectedPatientId('all');
                        }}
                        placeholder="Search patient name or invoice ID..."
                        className="text-sm border border-slate-200 rounded-full px-4 py-2 bg-slate-50/70 w-full md:w-72 focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500"
                    />
                    {showPatientDropdown && (
                        <div className="absolute left-0 top-full mt-1 w-full md:w-72 max-h-60 overflow-auto bg-white border border-slate-200 rounded-xl shadow-lg z-30 text-sm">
                            <button
                                type="button"
                                onMouseDown={() => {
                                    setSelectedPatientId('all');
                                    setPatientSearch('');
                                    setShowPatientDropdown(false);
                                }}
                                className={`w-full text-left px-3 py-2 hover:bg-slate-100 font-medium ${selectedPatientId === 'all' ? 'bg-blue-50 text-blue-700' : ''}`}
                            >
                                All Patients (Unified)
                            </button>
                            {opPatients.map((p) => (
                                <button
                                    key={p.id}
                                    type="button"
                                    onMouseDown={() => {
                                        setSelectedPatientId(p.id);
                                        setPatientSearch(p.uhid ? `${p.name} (${p.uhid})` : p.name);
                                        setShowPatientDropdown(false);
                                    }}
                                    className={`w-full text-left px-3 py-1.5 hover:bg-slate-100 border-t border-slate-100 ${selectedPatientId === p.id ? 'bg-blue-50 text-blue-700' : ''}`}
                                >
                                    <div className="font-medium text-slate-900">{p.name}</div>
                                    {p.uhid && <div className="text-[11px] text-slate-500">{p.uhid}</div>}
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap items-center gap-2 w-full md:w-auto">
                    <select
                        value={categoryFilter}
                        onChange={(e) => setCategoryFilter(e.target.value)}
                        className="text-sm border border-slate-200 rounded-lg px-3 py-1.5 bg-white text-slate-600"
                    >
                        <option value="all">All Categories</option>
                        <option value="AdvancePayment">Advance Payment</option>
                        <option value="OP">OP</option>
                        <option value="Scan">Scan</option>
                        <option value="IVF">IVF</option>
                        <option value="Gynaecology">Gynaecology</option>
                        <option value="Lab">Lab</option>
                        <option value="Andrology">Andrology</option>
                        <option value="Imaging">Imaging</option>
                    </select>
                    <select
                        value={modeFilter}
                        onChange={(e) => setModeFilter(e.target.value)}
                        className="text-sm border border-slate-200 rounded-lg px-3 py-1.5 bg-white text-slate-600"
                    >
                        <option value="all">All Modes</option>
                        <option value="upi">UPI</option>
                        <option value="card">Card</option>
                        <option value="cash">Cash</option>
                        <option value="insurance">Insurance</option>
                        <option value="bank_transfer">Bank Transfer</option>
                    </select>
                    <div className="flex items-center gap-1.5">
                        <input
                            type="month"
                            value={selectedMonth === 'all' ? '' : selectedMonth}
                            onChange={(e) => setSelectedMonth(e.target.value || 'all')}
                            title="Filter by Bill Date Month"
                            className="text-sm border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-700"
                        />
                        <button
                            type="button"
                            onClick={() => setSelectedMonth(selectedMonth === 'all' ? new Date().toISOString().slice(0, 7) : 'all')}
                            className={`text-xs font-medium px-2.5 py-1.5 rounded-lg border ${selectedMonth === 'all'
                                ? 'bg-neutral-900 text-white border-neutral-900'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                }`}
                        >
                            All Months
                        </button>
                    </div>
                    <select
                        value={doctorFilter}
                        onChange={(e) => {
                            setDoctorFilter(e.target.value);
                            loadLedger(statusFilter, selectedMonth, debouncedSearch, e.target.value);
                        }}
                        className="text-sm border border-slate-200 rounded-lg px-3 py-1.5 bg-white text-slate-600"
                    >
                        <option value="all">All Doctors</option>
                        <option value="unassigned">Unassigned / General</option>
                        {doctors.map((d) => (
                            <option key={d.id} value={d.id}>{d.name}</option>
                        ))}
                    </select>
                    <select
                        value={statusFilter}
                        onChange={(e) => {
                            setStatusFilter(e.target.value);
                            loadLedger(e.target.value);
                        }}
                        className="text-sm border border-slate-200 rounded-lg px-3 py-1.5 bg-white text-slate-600"
                    >
                        <option value="all">All Statuses</option>
                        <option value="pending">Pending (Unpaid + Partial)</option>
                        <option value="unpaid">Unpaid</option>
                        <option value="partial">Partial</option>
                        <option value="paid">Paid</option>
                        <option value="void">Void</option>
                    </select>
                </div>
            </div>

            {/* Clean Billing Log: Stacked Cards on Mobile (zero horizontal scroll), Table on Tablet/Desktop */}
            {(() => {
                const isSearching = Boolean(patientSearch.trim()) || selectedPatientId !== 'all';
                const displayList = isSearching
                    ? visibleRows
                        .filter((r) => r.patient_name || r.service_name)
                        .map((r, i) => ({
                            key: r.id || r.tempId || `row-${i}`,
                            representative: r,
                            count: 1,
                            totalAmount: r.status === 'void' ? 0 : computeTotal(r),
                            totalPaid: r.status === 'void' ? 0 : computeEffectivePaid(r),
                            totalDue: r.status === 'void' ? 0 : computeBalanceDue(r),
                            status: r.status,
                        }))
                    : groupedPatients;
                const pageItems = displayList.slice((currentPage - 1) * pageSize, currentPage * pageSize);

                if (displayList.length === 0) {
                    return (
                        <div className="bg-white rounded-2xl border border-[rgba(13,14,16,0.04)] p-8 text-center text-sm text-slate-400">
                            No billing logs found. Click &quot;+ Add New Log Sheet&quot; to create one.
                        </div>
                    );
                }

                return (
                    <>
                        {/* Mobile Stacked Cards (Zero sideways scroll) */}
                        <div className="md:hidden flex flex-col gap-2.5 w-full">
                            {pageItems.map((group) => {
                                const row = group.representative;
                                return (
                                    <button
                                        key={group.key}
                                        type="button"
                                        onClick={() => {
                                            setIsNewSheetOnly(false);
                                            setFocusedPatientName(row.patient_name || null);
                                            setIsLedgerModalOpen(true);
                                        }}
                                        className="w-full text-left bg-white rounded-2xl border border-[rgba(13,14,16,0.06)] p-3.5 flex flex-col gap-2 active:bg-slate-50"
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="flex items-center gap-2.5 min-w-0">
                                                <div className="w-8 h-8 rounded-full bg-[#F4F5F7] flex items-center justify-center text-xs font-bold text-[#0D0E10] shrink-0">
                                                    {(row.patient_name || 'P').charAt(0).toUpperCase()}
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="text-sm font-semibold text-blue-600 truncate">{row.patient_name}</p>
                                                    <p className="text-xs font-mono text-[#8B929A] truncate">#{row.invoice_number || 'DRAFT'}</p>
                                                </div>
                                            </div>
                                            <span className="font-display text-sm font-bold text-[#0D0E10] shrink-0">
                                                ₹{group.totalAmount.toFixed(2)}
                                            </span>
                                        </div>
                                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-slate-600 pt-1.5 border-t border-slate-100">
                                            <span className="truncate">{row.service_name}</span>
                                            <span className="text-[#8B929A] whitespace-nowrap">
                                                {row.bill_date ? new Date(row.bill_date).toLocaleDateString('en-IN') : '--'}
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between text-[11px] text-slate-600">
                                            <span>Paid: <strong className="text-emerald-700">₹{group.totalPaid.toFixed(2)}</strong></span>
                                            <span>Due: <strong className={group.totalDue > 0 ? 'text-amber-700' : 'text-slate-500'}>₹{group.totalDue.toFixed(2)}</strong></span>
                                        </div>
                                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <span className="px-2 py-0.5 rounded-full bg-[#F4F5F7] text-[#0D0E10] font-medium">
                                                    {row.category || 'General'}
                                                </span>
                                                <span className={`px-2 py-0.5 rounded-full font-medium capitalize ${getStatusBadgeClass(group.status)}`}>
                                                    {group.status}
                                                </span>
                                                {row.doctor_name && (
                                                    <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 font-medium">
                                                        {row.doctor_name}
                                                    </span>
                                                )}
                                                {row.payment_mode && (
                                                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium uppercase">
                                                        {row.payment_mode}
                                                    </span>
                                                )}
                                            </div>
                                            {group.count === 1 && row.id && (
                                                <span
                                                    onClick={(ev) => {
                                                        ev.stopPropagation();
                                                        setPaymentModalBill(row);
                                                    }}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0D0E10] text-white font-semibold"
                                                >
                                                    <Receipt className="w-3 h-3" /> Pay / Receipts
                                                </span>
                                            )}
                                        </div>
                                    </button>
                                );
                            })}
                        </div>

                        {/* Tablet & Desktop Table */}
                        <div className="hidden md:block flex-1 min-h-[300px] overflow-x-auto overflow-y-auto bg-white rounded-2xl border border-[rgba(13,14,16,0.04)]">
                            <table className="w-full border-collapse text-sm">
                                <thead className="bg-slate-50 sticky top-0 z-20 border-b border-slate-200 text-slate-400 uppercase text-xs whitespace-nowrap">
                                    <tr>
                                        <th className="p-3 text-left font-medium">Bill ID</th>
                                        <th className="p-3 text-left font-medium">Date</th>
                                        <th className="p-3 text-left font-medium">Patient Name</th>
                                        <th className="p-3 text-left font-medium">Doctor</th>
                                        <th className="p-3 text-left font-medium">Service / Treatment</th>
                                        <th className="p-3 text-left font-medium">Category</th>
                                        <th className="p-3 text-left font-medium">Status</th>
                                        <th className="p-3 text-left font-medium">Mode</th>
                                        <th className="p-3 text-right font-medium">Total</th>
                                        <th className="p-3 text-right font-medium">Paid</th>
                                        <th className="p-3 text-right font-medium">Due</th>
                                        <th className="p-3 text-center font-medium">Action</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {pageItems.map((group) => {
                                        const row = group.representative;
                                        return (
                                            <tr
                                                key={group.key}
                                                onClick={() => {
                                                    setIsNewSheetOnly(false);
                                                    setFocusedPatientName(row.patient_name || null);
                                                    setIsLedgerModalOpen(true);
                                                }}
                                                className="hover:bg-slate-50/80 cursor-pointer"
                                            >
                                                <td className="p-3 font-mono text-slate-600 whitespace-nowrap">
                                                    #{row.invoice_number || 'DRAFT'}
                                                    {group.status === 'unpaid' && (
                                                        <span className="ml-2 px-1.5 py-0.5 rounded bg-sky-50 text-sky-600 text-[10px] font-sans font-semibold">
                                                            NEW
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="p-3 text-slate-500 whitespace-nowrap">
                                                    {row.bill_date ? new Date(row.bill_date).toLocaleDateString('en-IN') : '--'}
                                                </td>
                                                <td className="p-3">
                                                    <div className="flex items-center gap-2.5">
                                                        <div className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center text-[11px] font-bold text-slate-600 shrink-0">
                                                            {(row.patient_name || 'P').charAt(0).toUpperCase()}
                                                        </div>
                                                        <span className="font-medium text-blue-600">{row.patient_name}</span>
                                                        {group.count > 1 && (
                                                            <span className="px-2 py-0.5 rounded-full bg-[#F4F5F7] text-[#8B929A] text-xs font-medium">
                                                                {group.count} bills
                                                            </span>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="p-3 text-slate-600 whitespace-nowrap">
                                                    {row.doctor_name || (group.count > 1 ? 'Multiple / View' : 'Unassigned')}
                                                </td>
                                                <td className="p-3 text-slate-700">{row.service_name}</td>
                                                <td className="p-3 text-slate-600">{row.category || 'General'}</td>
                                                <td className="p-3 whitespace-nowrap">
                                                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium capitalize ${getStatusBadgeClass(group.status)}`}>
                                                        {group.status}
                                                    </span>
                                                </td>
                                                <td className="p-3 uppercase text-slate-500">{row.payment_mode || '--'}</td>
                                                <td className="p-3 text-right font-semibold text-slate-900 whitespace-nowrap">₹{group.totalAmount.toFixed(2)}</td>
                                                <td className="p-3 text-right font-medium text-emerald-700 whitespace-nowrap">₹{group.totalPaid.toFixed(2)}</td>
                                                <td className={`p-3 text-right font-semibold whitespace-nowrap ${group.totalDue > 0 ? 'text-amber-700' : 'text-slate-400'}`}>
                                                    ₹{group.totalDue.toFixed(2)}
                                                </td>
                                                <td className="p-3 text-center whitespace-nowrap">
                                                    {group.count === 1 && row.id ? (
                                                        <button
                                                            type="button"
                                                            onClick={(ev) => {
                                                                ev.stopPropagation();
                                                                setPaymentModalBill(row);
                                                            }}
                                                            className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#0D0E10] text-white hover:bg-neutral-800 cursor-pointer"
                                                        >
                                                            <Receipt className="w-3 h-3" /> Pay / Receipts
                                                        </button>
                                                    ) : (
                                                        <span className="text-[11px] font-medium text-blue-600">View Bills</span>
                                                    )}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </>
                );
            })()}

            {/* Pagination Footer */}
            {(() => {
                const isSearching = Boolean(patientSearch.trim()) || selectedPatientId !== 'all';
                const totalFiltered = isSearching
                    ? visibleRows.filter((r) => r.patient_name || r.service_name).length
                    : groupedPatients.length;
                const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
                const startIdx = totalFiltered === 0 ? 0 : (currentPage - 1) * pageSize + 1;
                const endIdx = Math.min(totalFiltered, currentPage * pageSize);
                return (
                    <div className="flex flex-wrap items-center justify-center sm:justify-between gap-2 text-xs text-slate-500 pt-2 pb-16 sm:pb-0 border-t border-slate-100">
                        <span>Showing {startIdx} to {endIdx} of {totalFiltered} results</span>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                                disabled={currentPage <= 1}
                                className="px-3 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40"
                            >
                                Previous
                            </button>
                            <span className="font-medium text-slate-700">Page {currentPage} of {totalPages}</span>
                            <button
                                type="button"
                                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                                disabled={currentPage >= totalPages}
                                className="px-3 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40"
                            >
                                Next
                            </button>
                        </div>
                    </div>
                );
            })()}
                </>
            )}

            {/* Pop-Out New Billing Modal */}
            {isLedgerModalOpen && (
                <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
                    <div className="bg-white rounded-2xl sm:rounded-3xl border border-[rgba(13,14,16,0.06)] shadow-2xl w-full sm:w-[95vw] max-w-7xl h-[92vh] sm:h-[85vh] flex flex-col p-3 sm:p-6 gap-3 sm:gap-4 overflow-hidden">
                        {/* Modal Header */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[rgba(13,14,16,0.06)] shrink-0">
                            <div className="flex flex-col gap-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-2 min-w-0">
                                    <h2 className="font-display text-base font-bold text-[#0D0E10] truncate">
                                        {focusedPatientName ? `New Billing — ${focusedPatientName}` : 'New Billing'}
                                    </h2>
                                    {!focusedPatientName && (
                                        <div className="relative w-64 sm:w-80">
                                            <input
                                                type="text"
                                                value={modalPatientSearch}
                                                onFocus={() => setActiveModalPatientRow(-1)}
                                                onBlur={() => setTimeout(() => setActiveModalPatientRow((cur) => (cur === -1 ? null : cur)), 180)}
                                                onChange={(e) => {
                                                    setActiveModalPatientRow(-1);
                                                    setModalPatientSearch(e.target.value);
                                                }}
                                                placeholder="Search patient (name, phone, UHID, area)..."
                                                className="w-full bg-[#F4F5F7] border border-slate-200 rounded-full px-3.5 py-1.5 text-xs text-[#0D0E10] placeholder:text-[#8B929A] focus:outline-none focus:bg-white focus:ring-1 focus:ring-[#0D0E10]/20"
                                            />
                                            {activeModalPatientRow === -1 && opPatients.length > 0 && (
                                                <div className="absolute left-0 right-0 top-full mt-1 max-h-60 overflow-auto bg-white border border-slate-200 rounded-xl shadow-xl z-50 divide-y divide-slate-100">
                                                    {opPatients.slice(0, 25).map((p) => (
                                                        <button
                                                            key={p.id}
                                                            type="button"
                                                            onMouseDown={() => {
                                                                setFocusedPatientName(p.name);
                                                                setFocusedPatientInfo(p);
                                                                setRows((prev) => prev.map((r) => (!r.id ? { ...r, patient_id: p.id, patient_name: p.name } : r)));
                                                                setActiveModalPatientRow(null);
                                                                setModalPatientSearch('');
                                                            }}
                                                            className="w-full text-left px-3 py-2 hover:bg-blue-50/70 transition-colors"
                                                        >
                                                            <div className="font-semibold text-slate-900 flex items-center justify-between gap-2 text-xs">
                                                                <span className="truncate">{p.name}</span>
                                                                {p.branch_code && (
                                                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                                                                        {p.branch_code}
                                                                    </span>
                                                                )}
                                                            </div>
                                                            <div className="text-[11px] text-slate-500 truncate mt-0.5">
                                                                {[p.mobile, p.uhid, p.gender && p.age ? `${p.gender}/${p.age}` : (p.gender || p.age), p.area || p.city, p.email].filter(Boolean).join(' • ')}
                                                            </div>
                                                        </button>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                    {focusedPatientName && isNewSheetOnly && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setFocusedPatientName(null);
                                                setFocusedPatientInfo(null);
                                                setModalPatientSearch('');
                                                setRows((prev) => prev.map((r) => (!r.id ? { ...r, patient_id: undefined, patient_name: '' } : r)));
                                            }}
                                            className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-[#F4F5F7] text-[#8B929A] hover:text-[#0D0E10]"
                                        >
                                            Change Patient
                                        </button>
                                    )}
                                </div>
                                {focusedPatientName && focusedPatientInfo && (
                                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#8B929A]">
                                        {focusedPatientInfo.uhid && (
                                            <span className="px-2 py-0.5 rounded-full bg-[#F4F5F7] text-[#0D0E10] font-mono font-medium">
                                                {focusedPatientInfo.uhid}
                                            </span>
                                        )}
                                        {focusedPatientInfo.mobile && (
                                            <span className="px-2 py-0.5 rounded-full bg-[#F4F5F7] text-[#0D0E10]">
                                                {focusedPatientInfo.mobile}
                                            </span>
                                        )}
                                        {(focusedPatientInfo.gender || focusedPatientInfo.age) && (
                                            <span className="px-2 py-0.5 rounded-full bg-[#F4F5F7] text-[#0D0E10]">
                                                {[focusedPatientInfo.gender, focusedPatientInfo.age ? `${focusedPatientInfo.age}y` : ''].filter(Boolean).join(' • ')}
                                            </span>
                                        )}
                                        {(focusedPatientInfo.area || focusedPatientInfo.city) && (
                                            <span className="px-2 py-0.5 rounded-full bg-[#F4F5F7] text-[#0D0E10]">
                                                {[focusedPatientInfo.area, focusedPatientInfo.city].filter(Boolean).join(', ')}
                                            </span>
                                        )}
                                        {focusedPatientInfo.branch_code && (
                                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold">
                                                {focusedPatientInfo.branch_code}
                                            </span>
                                        )}
                                        {focusedPatientInfo.email && (
                                            <span className="px-2 py-0.5 rounded-full bg-[#F4F5F7] text-[#0D0E10]">
                                                {focusedPatientInfo.email}
                                            </span>
                                        )}
                                    </div>
                                )}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                                <button
                                    onClick={addRow}
                                    className="inline-flex items-center gap-1 text-xs font-medium px-3 py-1.5 rounded-full border border-[rgba(13,14,16,0.08)] bg-white hover:bg-[#F4F5F7] text-[#0D0E10]"
                                >
                                    <Plus className="w-3.5 h-3.5" /> Row
                                </button>
                                <button
                                    onClick={() => {
                                        if (undoStack.length > 0) {
                                            setRows(undoStack[undoStack.length - 1]);
                                            setUndoStack((s) => s.slice(0, -1));
                                        }
                                    }}
                                    disabled={undoStack.length === 0}
                                    className="inline-flex items-center gap-1 text-xs font-medium px-3 py-1.5 rounded-full border border-[rgba(13,14,16,0.08)] bg-white hover:bg-[#F4F5F7] text-[#0D0E10] disabled:opacity-40"
                                >
                                    <RotateCcw className="w-3.5 h-3.5" /> Undo
                                </button>
                                <button
                                    onClick={handleSaveAll}
                                    disabled={isSaving}
                                    className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-1.5 rounded-full bg-[#0D0E10] text-white hover:bg-neutral-800 disabled:opacity-50"
                                >
                                    <Save className="w-3.5 h-3.5" /> {isSaving ? 'Saving...' : 'Save'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setIsLedgerModalOpen(false)}
                                    className="w-8 h-8 rounded-full flex items-center justify-center bg-red-500 text-white hover:bg-red-600 transition-colors shrink-0"
                                    title="Close"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>
                        </div>

                        {/* Mobile Modal Cards (Zero sideways scroll) */}
                        <div className="md:hidden flex-1 overflow-y-auto space-y-2.5 pr-0.5">
                            {modalRows.map((row) => {
                                const idx = rows.indexOf(row);
                                const rowKey = row.id || row.tempId || String(idx);
                                const isReadOnly = Boolean(row.id);
                                return (
                                    <div key={rowKey} className="bg-[#F4F5F7]/60 rounded-2xl border border-[rgba(13,14,16,0.06)] p-3 space-y-2">
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                {!focusedPatientName && (
                                                    <p className="text-xs font-semibold text-[#0D0E10] truncate">{row.patient_name || 'New Patient'}</p>
                                                )}
                                                <p className="text-[11px] text-[#8B929A]">
                                                    {row.bill_date ? new Date(row.bill_date).toLocaleDateString('en-IN') : new Date().toLocaleDateString('en-IN')}
                                                </p>
                                            </div>
                                            <div className="flex items-center gap-2 shrink-0">
                                                <span className="font-display text-sm font-bold text-[#0D0E10]">
                                                    ₹{computeTotal(row).toFixed(2)}
                                                </span>
                                                <button onClick={() => setPendingDeleteIndex(idx)} className="text-red-500 hover:text-red-700 p-1" title="Delete row">
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                            </div>
                                        </div>
                                        <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <span className="px-2 py-0.5 rounded-full bg-white text-[#0D0E10] font-medium">
                                                    {row.service_name || 'OP Billing'}
                                                </span>
                                                <span className="px-2 py-0.5 rounded-full bg-white text-slate-600 font-medium">
                                                    {row.category || 'OP'}
                                                </span>
                                                <span className={`px-2 py-0.5 rounded-full font-medium capitalize ${getStatusBadgeClass(row.status)}`}>
                                                    {row.status}
                                                </span>
                                                {row.doctor_name && (
                                                    <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 font-medium">
                                                        {row.doctor_name}
                                                    </span>
                                                )}
                                                {row.payment_mode && (
                                                    <span className="px-2 py-0.5 rounded-full bg-white text-slate-600 font-medium uppercase">
                                                        {row.payment_mode}
                                                    </span>
                                                )}
                                            </div>
                                            {isReadOnly && (
                                                <button
                                                    type="button"
                                                    onClick={() => setPaymentModalBill(row)}
                                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#0D0E10] text-white font-semibold"
                                                >
                                                    <Receipt className="w-3 h-3" /> Pay / Receipts
                                                </button>
                                            )}
                                        </div>
                                        {isReadOnly && (
                                            <div className="flex items-center justify-between text-[11px] text-slate-600 pt-1 border-t border-slate-200/70">
                                                <span>Paid: <strong className="text-emerald-700">₹{computeEffectivePaid(row).toFixed(2)}</strong></span>
                                                <span>Due: <strong className={computeBalanceDue(row) > 0 ? 'text-amber-700' : 'text-slate-500'}>₹{computeBalanceDue(row).toFixed(2)}</strong></span>
                                            </div>
                                        )}
                                        {!isReadOnly && (
                                            <div className="grid grid-cols-2 gap-2 pt-1">
                                                {!focusedPatientName && (
                                                <div className="col-span-2 relative">
                                                    <input
                                                        value={row.patient_name}
                                                        onFocus={() => {
                                                            setActiveModalPatientRow(idx);
                                                            setModalPatientSearch(row.patient_name || '');
                                                        }}
                                                        onBlur={() => setTimeout(() => setActiveModalPatientRow((cur) => (cur === idx ? null : cur)), 180)}
                                                        onChange={(e) => {
                                                            setActiveModalPatientRow(idx);
                                                            setModalPatientSearch(e.target.value);
                                                            updateCell(idx, 'patient_name', e.target.value);
                                                        }}
                                                        placeholder="Search name, phone, UHID, area..."
                                                        className="w-full bg-white rounded-xl px-3 py-2 text-xs border border-slate-200"
                                                    />
                                                    {activeModalPatientRow === idx && opPatients.length > 0 && (
                                                        <div className="absolute left-0 right-0 top-full mt-1 max-h-48 overflow-auto bg-white border border-slate-200 rounded-xl shadow-xl z-40 divide-y divide-slate-100">
                                                            {opPatients.slice(0, 20).map((p) => (
                                                                <button
                                                                    key={p.id}
                                                                    type="button"
                                                                    onMouseDown={() => {
                                                                        setFocusedPatientName(p.name);
                                                                        setFocusedPatientInfo(p);
                                                                        setRows((prev) => prev.map((r, i) => (i === idx || !r.id) ? { ...r, patient_id: p.id, patient_name: p.name } : r));
                                                                        setActiveModalPatientRow(null);
                                                                        setModalPatientSearch('');
                                                                    }}
                                                                    className="w-full text-left px-3 py-2 hover:bg-slate-50 text-xs"
                                                                >
                                                                    <div className="font-semibold text-slate-900 flex items-center justify-between gap-2">
                                                                        <span className="truncate">{p.name}</span>
                                                                        {p.branch_code && <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{p.branch_code}</span>}
                                                                    </div>
                                                                    <div className="text-[11px] text-slate-500 truncate">
                                                                        {[p.mobile, p.uhid, p.gender && p.age ? `${p.gender}/${p.age}` : (p.gender || p.age), p.area || p.city].filter(Boolean).join(' • ')}
                                                                    </div>
                                                                </button>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>
                                                )}
                                                <input
                                                    list="billing-service-catalog"
                                                    value={row.service_name}
                                                    onChange={(e) => updateCell(idx, 'service_name', e.target.value)}
                                                    placeholder="Select or type service..."
                                                    className="col-span-2 w-full bg-white rounded-xl px-3 py-2 text-xs border border-slate-200 focus:outline-none focus:ring-1 focus:ring-[#0D0E10]/20"
                                                />
                                                <select
                                                    value={row.doctor_id || ''}
                                                    onChange={(e) => updateCell(idx, 'doctor_id', e.target.value || null)}
                                                    className="col-span-2 bg-white rounded-xl px-3 py-2 text-xs border border-slate-200"
                                                >
                                                    <option value="">Doctor (Optional)...</option>
                                                    {doctors.map((d) => (
                                                        <option key={d.id} value={d.id}>{d.name}</option>
                                                    ))}
                                                </select>
                                                <input
                                                    type="number"
                                                    min={0}
                                                    value={row.unit_price}
                                                    onChange={(e) => updateCell(idx, 'unit_price', Number(e.target.value))}
                                                    placeholder="Price"
                                                    className="bg-white rounded-xl px-3 py-2 text-xs border border-slate-200"
                                                />
                                                <select
                                                    value={row.payment_mode || ''}
                                                    onChange={(e) => updateCell(idx, 'payment_mode', e.target.value)}
                                                    className="bg-white rounded-xl px-3 py-2 text-xs border border-slate-200"
                                                >
                                                    <option value="">Mode...</option>
                                                    <option value="cash">Cash</option>
                                                    <option value="upi">UPI</option>
                                                    <option value="card">Card</option>
                                                    <option value="insurance">Insurance</option>
                                                    <option value="bank_transfer">Bank</option>
                                                </select>
                                                <input
                                                    type="number"
                                                    min={0}
                                                    value={row.paid_amount ?? 0}
                                                    onChange={(e) => updateCell(idx, 'paid_amount', Number(e.target.value))}
                                                    placeholder="Initial Paid"
                                                    className="bg-white rounded-xl px-3 py-2 text-xs border border-slate-200"
                                                />
                                                <select
                                                    value={row.status}
                                                    onChange={(e) => updateCell(idx, 'status', e.target.value)}
                                                    className="bg-white rounded-xl px-3 py-2 text-xs border border-slate-200"
                                                >
                                                    <option value="unpaid">Unpaid</option>
                                                    <option value="partial">Partial</option>
                                                    <option value="paid">Paid</option>
                                                    <option value="void">Void</option>
                                                </select>
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>

                        {/* Excel-Style Editable Grid (Tablet/Desktop) */}
                        <div className="hidden md:block flex-1 overflow-auto bg-white border border-slate-200 rounded-lg shadow-sm">
                            <datalist id="billing-op-patients">
                                {opPatients.map((p) => {
                                    const label = `${p.name}${p.uhid ? ` (${p.uhid})` : ''}${p.branch_code ? ` [${p.branch_code}]` : ''}`;
                                    return <option key={p.id} value={label} />;
                                })}
                            </datalist>
                            <datalist id="billing-service-catalog">
                                {catalog.map((c) => (
                                    <option key={c.id} value={c.name} />
                                ))}
                            </datalist>
                            <table className="w-full border-collapse text-xs" onPaste={handlePasteFromExcel}>
                                <thead className="bg-slate-100 sticky top-0 z-20 border-b border-slate-200 text-slate-600">
                                    <tr>
                                        <th className="w-8 p-2 border-r border-slate-200 text-center">#</th>
                                        <th className="p-2 border-r border-slate-200 text-left w-24">Date</th>
                                        <th className="p-2 border-r border-slate-200 text-left min-w-[160px]">Service / Item</th>
                                        <th className="p-2 border-r border-slate-200 text-left w-44">Doctor</th>
                                        <th className="p-2 border-r border-slate-200 text-left w-36">Category</th>
                                        <th className="p-2 border-r border-slate-200 text-right w-24 min-w-[92px]">Price</th>
                                        <th className="p-2 border-r border-slate-200 text-right w-16">Disc %</th>
                                        <th className="p-2 border-r border-slate-200 text-right w-16">Tax %</th>
                                        <th className="p-2 border-r border-slate-200 text-right w-24">Total</th>
                                        <th className="p-2 border-r border-slate-200 text-right w-24">Paid</th>
                                        <th className="p-2 border-r border-slate-200 text-right w-24">Due</th>
                                        <th className="p-2 border-r border-slate-200 text-left w-24">Status</th>
                                        <th className="p-2 border-r border-slate-200 text-left w-24">Mode</th>
                                        <th className="w-24 p-2 text-center">Pay / Del</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {modalRows.map((row) => {
                                        const idx = rows.indexOf(row);
                                        const rowKey = row.id || row.tempId || String(idx);
                                        const isSelected = selectedIds.includes(rowKey);
                                        const isReadOnly = Boolean(row.id);
                                        return (
                                            <tr key={rowKey} className={`border-b border-slate-100 hover:bg-blue-50/40 ${isSelected ? 'bg-blue-50' : ''}`}>
                                                <td className="p-1.5 border-r border-slate-200 text-center text-slate-400">
                                                    <input
                                                        type="checkbox"
                                                        checked={isSelected}
                                                        onChange={(e) => {
                                                            setSelectedIds((prev) =>
                                                                e.target.checked ? [...prev, rowKey] : prev.filter((id) => id !== rowKey)
                                                            );
                                                        }}
                                                    />
                                                </td>
                                                <td className="px-2 py-1.5 border-r border-slate-200 text-slate-500 whitespace-nowrap">
                                                    {row.bill_date ? new Date(row.bill_date).toLocaleDateString('en-IN') : new Date().toLocaleDateString('en-IN')}
                                                </td>
                                                <td className="p-0 border-r border-slate-200">
                                                    <select
                                                        disabled={isReadOnly}
                                                        value={row.service_name}
                                                        onChange={(e) => updateCell(idx, 'service_name', e.target.value)}
                                                        className="w-full px-2 py-1.5 bg-transparent focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500 disabled:text-slate-600 disabled:cursor-not-allowed"
                                                    >
                                                        <option value="">Select Service / Treatment...</option>
                                                        {row.service_name && !catalog.some((c) => c.name === row.service_name) && (
                                                            <option value={row.service_name}>{row.service_name}</option>
                                                        )}
                                                        {catalog.map((c) => (
                                                            <option key={c.id} value={c.name}>
                                                                {c.name} ({c.default_price})
                                                            </option>
                                                        ))}
                                                    </select>
                                                </td>
                                                <td className="p-0 border-r border-slate-200">
                                                    <select
                                                        disabled={isReadOnly}
                                                        value={row.doctor_id || ''}
                                                        onChange={(e) => updateCell(idx, 'doctor_id', e.target.value || null)}
                                                        className="w-full px-2 py-1.5 bg-transparent focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500 disabled:text-slate-600 disabled:cursor-not-allowed"
                                                    >
                                                        <option value="">Unassigned</option>
                                                        {row.doctor_id && !doctors.some((d) => d.id === row.doctor_id) && (
                                                            <option value={row.doctor_id}>{row.doctor_name || 'Assigned Doctor'}</option>
                                                        )}
                                                        {doctors.map((d) => (
                                                            <option key={d.id} value={d.id}>{d.name}</option>
                                                        ))}
                                                    </select>
                                                </td>
                                                <td className="p-0 border-r border-slate-200">
                                                    <select
                                                        disabled={isReadOnly}
                                                        value={row.category || 'OP'}
                                                        onChange={(e) => updateCell(idx, 'category', e.target.value)}
                                                        className="w-full px-2 py-1.5 bg-transparent focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500 disabled:text-slate-600 disabled:cursor-not-allowed"
                                                    >
                                                        {row.category && !['AdvancePayment', 'OP', 'Scan', 'IVF', 'Gynaecology', 'Lab', 'Andrology', 'Imaging', 'General'].includes(row.category) && (
                                                            <option value={row.category}>{row.category}</option>
                                                        )}
                                                        <option value="OP">OP</option>
                                                        <option value="AdvancePayment">AdvancePayment</option>
                                                        <option value="Scan">Scan</option>
                                                        <option value="IVF">IVF</option>
                                                        <option value="Gynaecology">Gynaecology</option>
                                                        <option value="Lab">Lab</option>
                                                        <option value="Andrology">Andrology</option>
                                                        <option value="Imaging">Imaging</option>
                                                        <option value="General">General</option>
                                                    </select>
                                                </td>
                                                <td className="p-0 border-r border-slate-200">
                                                    <input
                                                        disabled={isReadOnly}
                                                        type="number"
                                                        min={0}
                                                        value={row.unit_price}
                                                        onChange={(e) => updateCell(idx, 'unit_price', Number(e.target.value))}
                                                        className="w-full px-2 py-1.5 text-right bg-transparent focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500 disabled:text-slate-600 disabled:cursor-not-allowed"
                                                    />
                                                </td>
                                                <td className="p-0 border-r border-slate-200">
                                                    <input
                                                        disabled={isReadOnly}
                                                        type="number"
                                                        min={0}
                                                        max={15}
                                                        value={row.discount_pct}
                                                        onChange={(e) => updateCell(idx, 'discount_pct', Number(e.target.value))}
                                                        className="w-full px-2 py-1.5 text-right bg-transparent focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500 disabled:text-slate-600 disabled:cursor-not-allowed"
                                                    />
                                                </td>
                                                <td className="p-0 border-r border-slate-200">
                                                    <input
                                                        disabled={isReadOnly}
                                                        type="number"
                                                        min={0}
                                                        max={100}
                                                        value={row.tax_pct}
                                                        onChange={(e) => updateCell(idx, 'tax_pct', Number(e.target.value))}
                                                        className="w-full px-2 py-1.5 text-right bg-transparent focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500 disabled:text-slate-600 disabled:cursor-not-allowed"
                                                    />
                                                </td>
                                                <td className="px-2 py-1.5 border-r border-slate-200 text-right font-semibold text-slate-800 bg-slate-50/60">
                                                    {computeTotal(row).toFixed(2)}
                                                </td>
                                                <td className="p-0 border-r border-slate-200 bg-emerald-50/30">
                                                    {isReadOnly ? (
                                                        <div className="px-2 py-1.5 text-right font-medium text-emerald-700">
                                                            {computeEffectivePaid(row).toFixed(2)}
                                                        </div>
                                                    ) : (
                                                        <input
                                                            type="number"
                                                            min={0}
                                                            max={computeTotal(row)}
                                                            value={row.paid_amount ?? 0}
                                                            onChange={(e) => updateCell(idx, 'paid_amount', Number(e.target.value))}
                                                            className="w-full px-2 py-1.5 text-right bg-transparent text-emerald-800 focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500"
                                                        />
                                                    )}
                                                </td>
                                                <td className={`px-2 py-1.5 border-r border-slate-200 text-right font-semibold bg-slate-50/60 ${computeBalanceDue(row) > 0 ? 'text-amber-700' : 'text-slate-400'}`}>
                                                    {computeBalanceDue(row).toFixed(2)}
                                                </td>
                                                <td className="p-0 border-r border-slate-200">
                                                    <select
                                                        disabled={isReadOnly}
                                                        value={row.status}
                                                        onChange={(e) => updateCell(idx, 'status', e.target.value)}
                                                        className="w-full px-1.5 py-1.5 bg-transparent focus:outline-none disabled:text-slate-600 disabled:cursor-not-allowed"
                                                    >
                                                        <option value="unpaid">Unpaid</option>
                                                        <option value="partial">Partial</option>
                                                        <option value="paid">Paid</option>
                                                        <option value="void">Void</option>
                                                    </select>
                                                </td>
                                                <td className="p-0 border-r border-slate-200">
                                                    <select
                                                        disabled={isReadOnly}
                                                        value={row.payment_mode || ''}
                                                        onChange={(e) => updateCell(idx, 'payment_mode', e.target.value)}
                                                        className="w-full px-1.5 py-1.5 bg-transparent focus:outline-none disabled:text-slate-600 disabled:cursor-not-allowed"
                                                    >
                                                        <option value="">--</option>
                                                        <option value="cash">Cash</option>
                                                        <option value="upi">UPI</option>
                                                        <option value="card">Card</option>
                                                        <option value="insurance">Insurance</option>
                                                        <option value="bank_transfer">Bank</option>
                                                    </select>
                                                </td>
                                                <td className="p-1 text-center whitespace-nowrap">
                                                    <div className="inline-flex items-center gap-1">
                                                        {isReadOnly && (
                                                            <button
                                                                type="button"
                                                                onClick={() => setPaymentModalBill(row)}
                                                                className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-[#0D0E10] text-white text-[10px] font-semibold hover:bg-neutral-800 cursor-pointer"
                                                                title="Record payment, refund, or view receipts"
                                                            >
                                                                <Receipt className="w-3 h-3" /> Pay
                                                            </button>
                                                        )}
                                                        <button onClick={() => setPendingDeleteIndex(idx)} className="text-slate-400 hover:text-red-600 p-1" title="Delete row">
                                                            <Trash2 className="w-3.5 h-3.5" />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>

                        {!isNewSheetOnly && savedModalBills.length > 0 && (
                            <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-3 space-y-2 max-h-56 overflow-y-auto shrink-0">
                                <div className="flex items-center justify-between gap-2">
                                    <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                                        <Receipt className="w-3.5 h-3.5" />
                                        Payment &amp; Receipt History ({modalPayments.length})
                                    </h3>
                                    {modalPaymentsLoading && (
                                        <span className="text-[11px] text-slate-400">Loading...</span>
                                    )}
                                </div>
                                {!modalPaymentsLoading && modalPayments.length === 0 ? (
                                    <p className="text-xs text-slate-400 py-2">
                                        No payment receipts recorded yet. Click <strong>Pay</strong> on a bill row to record a payment or view receipts.
                                    </p>
                                ) : (
                                    <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
                                        <table className="w-full text-xs border-collapse">
                                            <thead className="bg-slate-100 text-slate-500 border-b border-slate-200 whitespace-nowrap">
                                                <tr>
                                                    <th className="px-2.5 py-1.5 text-left font-semibold">Receipt #</th>
                                                    <th className="px-2.5 py-1.5 text-left font-semibold">Bill #</th>
                                                    <th className="px-2.5 py-1.5 text-left font-semibold">Date</th>
                                                    <th className="px-2.5 py-1.5 text-left font-semibold">Type</th>
                                                    <th className="px-2.5 py-1.5 text-left font-semibold">Mode</th>
                                                    <th className="px-2.5 py-1.5 text-left font-semibold">Ref / Notes</th>
                                                    <th className="px-2.5 py-1.5 text-left font-semibold">Collected By</th>
                                                    <th className="px-2.5 py-1.5 text-right font-semibold">Amount</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100">
                                                {modalPayments.map((p) => {
                                                    const isRefund = p.entry_type === 'refund';
                                                    return (
                                                        <tr key={p.id} className="hover:bg-slate-50">
                                                            <td className="px-2.5 py-1.5 font-mono font-semibold text-slate-800 whitespace-nowrap">
                                                                {p.receipt_number || 'LEGACY-PAID'}
                                                            </td>
                                                            <td className="px-2.5 py-1.5 font-mono text-slate-500 whitespace-nowrap">
                                                                #{p.invoice_number || '--'}
                                                            </td>
                                                            <td className="px-2.5 py-1.5 text-slate-600 whitespace-nowrap">
                                                                {p.paid_date ? new Date(p.paid_date).toLocaleDateString('en-IN') : '--'}
                                                            </td>
                                                            <td className="px-2.5 py-1.5 whitespace-nowrap">
                                                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                                                                    isRefund ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'
                                                                }`}>
                                                                    {p.entry_type}
                                                                </span>
                                                            </td>
                                                            <td className="px-2.5 py-1.5 uppercase text-slate-600 whitespace-nowrap">
                                                                {p.payment_mode || '--'}
                                                            </td>
                                                            <td className="px-2.5 py-1.5 text-slate-500 max-w-[220px] truncate">
                                                                {[p.reference_no ? `Ref: ${p.reference_no}` : '', p.notes || ''].filter(Boolean).join(' • ') || '--'}
                                                            </td>
                                                            <td className="px-2.5 py-1.5 text-slate-600 whitespace-nowrap">
                                                                {p.collected_by_name || '--'}
                                                            </td>
                                                            <td className={`px-2.5 py-1.5 text-right font-bold whitespace-nowrap ${
                                                                isRefund ? 'text-rose-600' : 'text-emerald-700'
                                                            }`}>
                                                                {isRefund ? '-' : '+'}₹{Number(p.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-white border border-slate-200 rounded-lg px-3 sm:px-4 py-2 shrink-0">
                            <span className="text-slate-500">{modalRows.length} row(s) <span className="hidden sm:inline">| Tip: Paste tab-separated rows directly from Excel</span></span>
                            <div className="flex flex-wrap items-center gap-3 sm:gap-6 font-medium">
                                <span>Total: <strong className="text-slate-900">{modalTotals.grand.toFixed(2)}</strong></span>
                                <span>Paid: <strong className="text-emerald-700">{modalTotals.paid.toFixed(2)}</strong></span>
                                <span>Due: <strong className="text-amber-700">{modalTotals.due.toFixed(2)}</strong></span>
                            </div>
                        </div>
                    </div>
                </div>
            )}
            {pendingDeleteIndex !== null && rows[pendingDeleteIndex] && (() => {
                const targetRow = rows[pendingDeleteIndex];
                const itemLabel = targetRow.service_name?.trim() || 'this billing row';
                const totalAmount = computeTotal(targetRow).toFixed(2);
                return (
                    <div className="fixed inset-0 z-[60] bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
                        <div className="bg-white rounded-3xl border border-[rgba(13,14,16,0.06)] max-w-md w-full p-6 space-y-4">
                            <div className="flex items-start gap-3">
                                <div className="w-10 h-10 rounded-full bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                                    <AlertTriangle className="w-5 h-5" />
                                </div>
                                <div className="space-y-1">
                                    <h3 className="text-base font-semibold text-[#0D0E10]">Confirm Deletion</h3>
                                    <p className="text-sm text-[#8B929A]">
                                        Are you sure you want to delete <span className="font-medium text-[#0D0E10]">{itemLabel}</span> (₹{totalAmount})?
                                        {targetRow.id ? ' This saved item will be removed when you save changes.' : ''}
                                    </p>
                                </div>
                            </div>
                            <div className="flex items-center justify-end gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setPendingDeleteIndex(null)}
                                    className="px-4 py-2 rounded-full text-sm font-medium text-[#0D0E10] bg-[#F4F5F7] hover:bg-slate-200 transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={confirmDeleteRow}
                                    className="px-4 py-2 rounded-full text-sm font-medium text-white bg-red-600 hover:bg-red-700 transition-colors"
                                >
                                    Delete
                                </button>
                            </div>
                        </div>
                    </div>
                );
            })()}
            <OrgCatalogModal
                isOpen={isOrgCatalogOpen}
                onClose={() => setIsOrgCatalogOpen(false)}
                onUpdated={() => {
                    billingApi.getCatalog().then((res) => {
                        if (res.success) setCatalog(res.data);
                    });
                }}
            />
            {isParsingBillingImport && (
                <div className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 px-8 py-6 max-w-sm w-full text-center space-y-3">
                        <div className="w-10 h-10 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto" />
                        <h4 className="text-base font-bold text-slate-900">Processing Billing Excel...</h4>
                        <p className="text-xs text-slate-600">
                            Reading rows, matching patient UHIDs, and validating dates. Please wait...
                        </p>
                    </div>
                </div>
            )}
            {billingPreview && (
                <ImportPreviewModal
                    isOpen={billingPreview.isOpen}
                    mode="billing"
                    fileName={billingPreview.fileName}
                    greenRows={billingPreview.greenRows}
                    yellowRows={billingPreview.yellowRows}
                    redRows={billingPreview.redRows}
                    originalHeaderAoA={billingPreview.originalHeaderAoA}
                    originalColCount={billingPreview.originalColCount}
                    originalMerges={billingPreview.originalMerges}
                    isCommitting={isBillingPreviewCommitting}
                    commitProgress={billingProgress}
                    onClose={() => setBillingPreview(null)}
                    onImportAllGreen={async () => {
                        if (!billingPreview.greenRows.length) return;
                        setIsBillingPreviewCommitting(true);
                        const total = billingPreview.greenRows.length;
                        let insertedBills = 0;
                        let createdOps = 0;
                        try {
                            for (let i = 0; i < total; i += 250) {
                                const chunk = billingPreview.greenRows.slice(i, i + 250);
                                setBillingProgress({ done: i, total });
                                const res = await billingApi.commitBillingImport({
                                    rows: chunk,
                                    branchMode: 'patient_home_branch',
                                });
                                if (res.success && res.data) {
                                    insertedBills += res.data.insertedBills || 0;
                                    createdOps += res.data.createdOps || 0;
                                }
                            }
                            setBillingProgress({ done: total, total });
                            toast.success(`Imported ${insertedBills} bills & ${createdOps} OP visits`);
                            setBillingPreview((prev) => (prev ? { ...prev, greenRows: [] } : null));
                            loadLedger();
                        } catch (err: any) {
                            toast.error(err?.message || 'Billing import failed');
                        } finally {
                            setIsBillingPreviewCommitting(false);
                            setBillingProgress(null);
                        }
                    }}
                    onRecheckResolved={async (editedRows) => {
                        setIsBillingPreviewCommitting(true);
                        try {
                            const previewRes = await billingApi.previewBillingImport({
                                rows: editedRows,
                                branchMode: 'patient_home_branch',
                            });
                            if (!previewRes.success || !previewRes.data) {
                                toast.error('Re-check failed');
                                return;
                            }
                            const nowGreen = previewRes.data.green || [];
                            const stillYellow = previewRes.data.yellow || [];
                            const stillRed = previewRes.data.red || [];
                            toast.success(`Re-checked: ${nowGreen.length} moved to Green, ${stillYellow.length + stillRed.length} still need review`);
                            setBillingPreview((prev) =>
                                prev
                                    ? {
                                        ...prev,
                                        greenRows: [...prev.greenRows, ...nowGreen],
                                        yellowRows: stillYellow,
                                        redRows: stillRed,
                                    }
                                    : null,
                            );
                        } catch (err: any) {
                            toast.error(err?.message || 'Re-check failed');
                        } finally {
                            setIsBillingPreviewCommitting(false);
                        }
                    }}
                />
            )}
            <BillPaymentsModal
                isOpen={Boolean(paymentModalBill)}
                bill={paymentModalBill}
                doctors={doctors}
                canRefund={canRefund}
                onClose={() => setPaymentModalBill(null)}
                onUpdated={(updatedBill) => {
                    setRows((prev) => prev.map((r) => (r.id === updatedBill.id ? { ...r, ...updatedBill } : r)));
                    setPaymentModalBill(updatedBill);
                    setModalPaymentsRefreshKey((k) => k + 1);
                    loadLedger();
                }}
            />
        </div >
    );
};

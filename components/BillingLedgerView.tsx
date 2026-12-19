import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Check,
    Download,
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
import { billingApi, BillingGridMutation, BillingRow, CatalogItem } from '../services/billingApi';
import { api } from '../services/api';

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

export const BillingLedgerView: React.FC = () => {
    const [isLedgerModalOpen, setIsLedgerModalOpen] = useState(false);
    const [isNewSheetOnly, setIsNewSheetOnly] = useState(false);
    const [focusedPatientName, setFocusedPatientName] = useState<string | null>(null);
    const [rows, setRows] = useState<BillingRow[]>([EMPTY_ROW()]);
    const [undoStack, setUndoStack] = useState<BillingRow[][]>([]);
    const [deletedIds, setDeletedIds] = useState<string[]>([]);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [statusFilter, setStatusFilter] = useState<string>('all');
    const [modeFilter, setModeFilter] = useState<string>('all');
    const [categoryFilter, setCategoryFilter] = useState<string>('all');
    const [currentPage, setCurrentPage] = useState<number>(1);
    const pageSize = 20;
    const [selectedPatientId, setSelectedPatientId] = useState<string>('all');
    const [patientSearch, setPatientSearch] = useState<string>('');

    useEffect(() => {
        setCurrentPage(1);
    }, [patientSearch, selectedPatientId, statusFilter, modeFilter, categoryFilter]);
    const [showPatientDropdown, setShowPatientDropdown] = useState<boolean>(false);
    const [catalog, setCatalog] = useState<CatalogItem[]>([]);
    const [opPatients, setOpPatients] = useState<{ id: string; name: string; uhid?: string }[]>([]);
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

    const loadLedger = useCallback(async (status = statusFilter) => {
        try {
            const res = await billingApi.getLedger({ status });
            if (res.success && res.data.length > 0) {
                setRows(res.data);
            } else {
                setRows([]);
            }
        } catch {
            setRows([]);
        }
    }, [statusFilter]);

    useEffect(() => {
        loadLedger();
        billingApi.getCatalog().then((res) => {
            if (res.success) setCatalog(res.data);
        }).catch(() => {});
    }, [loadLedger]);

    useEffect(() => {
        const timer = setTimeout(() => {
            api.getPatients({ page: 1, limit: 500, q: patientSearch }).then((res: any) => {
                const items = Array.isArray(res)
                    ? res
                    : Array.isArray(res?.data)
                    ? res.data
                    : res?.data?.items || res?.items || [];
                setOpPatients(items.map((p: any) => ({
                    id: p.id,
                    name: p.full_name || p.name || 'Unknown',
                    uhid: p.uhid || p.patient_uid || p.clinic_patient_id,
                })));
            }).catch(() => {});
        }, 250);
        return () => clearTimeout(timer);
    }, [patientSearch]);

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
        }).catch(() => {});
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
        pushUndo(rows);
        setRows((prev) => {
            const next = [...prev];
            const updated = { ...next[index], [field]: value };
            if (field === 'patient_name') {
                const matchedPatient = opPatients.find(
                    (p) => p.name.toLowerCase() === String(value).toLowerCase() ||
                           (p.uhid && String(value).includes(p.uhid))
                );
                if (matchedPatient) {
                    updated.patient_id = matchedPatient.id;
                    updated.patient_name = matchedPatient.name;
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
            updated.line_total = computeTotal(updated);
            next[index] = updated;
            return next;
        });
    };

    const addRow = () => {
        pushUndo(rows);
        const activePatient = selectedPatientId !== 'all'
            ? opPatients.find((p) => p.id === selectedPatientId)
            : undefined;
        const newRow = EMPTY_ROW();
        if (activePatient) {
            newRow.patient_id = activePatient.id;
            newRow.patient_name = activePatient.name;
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

    const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (evt) => {
            try {
                const wb = XLSX.read(evt.target?.result, { type: 'array' });
                const ws = wb.Sheets[wb.SheetNames[0]];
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
            } catch {
                toast.error('Failed to parse Excel/CSV file');
            }
        };
        reader.readAsArrayBuffer(file);
        e.target.value = '';
    };

    const handleExportXlsx = () => {
        const exportData = rows.map((r) => ({
            Invoice: r.invoice_number || 'DRAFT',
            Patient: r.patient_name,
            Service: r.service_name,
            Qty: r.quantity,
            'Unit Price': r.unit_price,
            'Discount %': r.discount_pct,
            'Tax %': r.tax_pct,
            Total: computeTotal(r),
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
        return rows.filter((r) => {
            if (!r.patient_name && !r.service_name) return true;
            if (activePatient) {
                const matchesPatient =
                    r.patient_id === selectedPatientId ||
                    r.patient_name.toLowerCase() === activePatient.name.toLowerCase();
                if (!matchesPatient) return false;
            } else if (q) {
                const matchesText =
                    r.patient_name.toLowerCase().includes(q) ||
                    (r.invoice_number || '').toLowerCase().includes(q) ||
                    r.service_name.toLowerCase().includes(q);
                if (!matchesText) return false;
            }
            if (statusFilter !== 'all' && r.status !== statusFilter) return false;
            if (modeFilter !== 'all' && (r.payment_mode || '').toLowerCase() !== modeFilter.toLowerCase()) return false;
            if (categoryFilter !== 'all' && (r.category || 'General').toLowerCase() !== categoryFilter.toLowerCase()) return false;
            return true;
        });
    }, [rows, selectedPatientId, patientSearch, opPatients, statusFilter, modeFilter, categoryFilter]);

    const totals = useMemo(() => {
        return visibleRows.reduce(
            (acc, r) => {
                const t = computeTotal(r);
                acc.grand += t;
                if (r.status === 'paid') acc.paid += t;
                else if (r.status !== 'void') acc.due += t;
                return acc;
            },
            { grand: 0, paid: 0, due: 0 }
        );
    }, [visibleRows]);

    return (
        <div className="flex flex-col h-full bg-white text-slate-900 p-5 gap-4">
            {/* Top KPI Strip (Base Design) */}
            <div className="flex flex-wrap items-center justify-between gap-4 pb-2">
                <div className="flex flex-wrap items-center gap-8">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 font-semibold text-sm">
                            ₹
                        </div>
                        <div>
                            <p className="text-xs text-slate-500">Revenue this month</p>
                            <div className="flex items-baseline gap-2">
                                <span className="text-2xl font-bold text-slate-900">₹{totals.grand.toLocaleString()}</span>
                                <span className="text-xs font-semibold text-emerald-600">+{visibleRows.length} bills</span>
                            </div>
                        </div>
                    </div>
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-600 font-semibold text-sm">
                            %
                        </div>
                        <div>
                            <p className="text-xs text-slate-500">Payments received</p>
                            <div className="flex items-baseline gap-2">
                                <span className="text-2xl font-bold text-slate-900">₹{totals.paid.toLocaleString()}</span>
                                <span className="text-xs font-semibold text-amber-600">Due: ₹{totals.due.toLocaleString()}</span>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <input
                        ref={importInputRef}
                        type="file"
                        accept=".xlsx,.xls,.csv"
                        onChange={handleImportFile}
                        className="hidden"
                    />
                    <button
                        type="button"
                        onClick={() => importInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-full border border-slate-200 bg-white hover:bg-slate-50"
                    >
                        <Upload className="w-3.5 h-3.5" /> Import
                    </button>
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
                        className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-2 rounded-full bg-blue-600 text-white hover:bg-blue-700 shadow-xs"
                    >
                        <Plus className="w-3.5 h-3.5" /> Add New Log Sheet
                    </button>
                </div>
            </div>

            {/* Underline Tabs: Bill | Payment Received */}
            <div className="flex items-center gap-6 border-b border-slate-200 text-xs font-semibold">
                {[
                    { label: 'Bill', value: 'all' },
                    { label: 'Payment Received', value: 'paid' },
                ].map((tab) => {
                    const active = statusFilter === tab.value;
                    return (
                        <button
                            key={tab.value}
                            type="button"
                            onClick={() => {
                                setStatusFilter(tab.value);
                                loadLedger(tab.value);
                            }}
                            className={`pb-2.5 border-b-2 transition-colors ${
                                active
                                    ? 'border-blue-600 text-slate-900'
                                    : 'border-transparent text-slate-400 hover:text-slate-700'
                            }`}
                        >
                            {tab.label}
                        </button>
                    );
                })}
            </div>

            {/* Search & Filter Row */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative">
                    <input
                        type="text"
                        value={patientSearch}
                        onFocus={() => setShowPatientDropdown(true)}
                        onBlur={() => setTimeout(() => setShowPatientDropdown(false), 180)}
                        onChange={(e) => {
                            setPatientSearch(e.target.value);
                            setShowPatientDropdown(true);
                            if (!e.target.value) setSelectedPatientId('all');
                        }}
                        placeholder="Search patient name or invoice ID..."
                        className="text-xs border border-slate-200 rounded-full px-4 py-2 bg-slate-50/70 w-72 focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500"
                    />
                    {showPatientDropdown && (
                        <div className="absolute left-0 top-full mt-1 w-64 max-h-60 overflow-auto bg-white border border-slate-200 rounded-xl shadow-lg z-30 text-xs">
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

                <div className="flex flex-wrap items-center gap-2">
                    <select
                        value={categoryFilter}
                        onChange={(e) => setCategoryFilter(e.target.value)}
                        className="text-xs border border-slate-200 rounded-lg px-3 py-1.5 bg-white text-slate-600"
                    >
                        <option value="all">All Categories</option>
                        <option value="IVF">IVF</option>
                        <option value="Gynaecology">Gynaecology</option>
                        <option value="Lab">Lab</option>
                        <option value="Andrology">Andrology</option>
                        <option value="Imaging">Imaging</option>
                    </select>
                    <select
                        value={modeFilter}
                        onChange={(e) => setModeFilter(e.target.value)}
                        className="text-xs border border-slate-200 rounded-lg px-3 py-1.5 bg-white text-slate-600"
                    >
                        <option value="all">All Modes</option>
                        <option value="upi">UPI</option>
                        <option value="card">Card</option>
                        <option value="cash">Cash</option>
                        <option value="insurance">Insurance</option>
                        <option value="bank_transfer">Bank Transfer</option>
                    </select>
                    <select
                        value={statusFilter}
                        onChange={(e) => {
                            setStatusFilter(e.target.value);
                            loadLedger(e.target.value);
                        }}
                        className="text-xs border border-slate-200 rounded-lg px-3 py-1.5 bg-white text-slate-600"
                    >
                        <option value="all">All Statuses</option>
                        <option value="unpaid">Unpaid</option>
                        <option value="partial">Partial</option>
                        <option value="paid">Paid</option>
                    </select>
                </div>
            </div>

            {/* Clean Billing Log Table (Base Design) */}
            <div className="flex-1 overflow-auto border-t border-slate-100">
                <table className="w-full border-collapse text-xs">
                    <thead className="bg-slate-50/70 sticky top-0 z-10 border-b border-slate-200 text-slate-400 uppercase text-[11px]">
                        <tr>
                            <th className="p-3 text-left font-medium">Bill ID</th>
                            <th className="p-3 text-left font-medium">Patient Name</th>
                            <th className="p-3 text-left font-medium">Service / Treatment</th>
                            <th className="p-3 text-left font-medium">Category</th>
                            <th className="p-3 text-left font-medium">Status</th>
                            <th className="p-3 text-left font-medium">Payment Mode</th>
                            <th className="p-3 text-right font-medium">Total Amount</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {visibleRows.filter((r) => r.patient_name || r.service_name).length === 0 ? (
                            <tr>
                                <td colSpan={5} className="p-8 text-center text-slate-400">
                                    No billing logs found. Click &quot;+ Add New Log Sheet&quot; to create one.
                                </td>
                            </tr>
                        ) : (
                            visibleRows
                                .filter((r) => r.patient_name || r.service_name)
                                .slice((currentPage - 1) * pageSize, currentPage * pageSize)
                                .map((row, i) => (
                                    <tr
                                        key={row.id || row.tempId || i}
                                        onClick={() => {
                                            setIsNewSheetOnly(false);
                                            setFocusedPatientName(row.patient_name || null);
                                            setIsLedgerModalOpen(true);
                                        }}
                                        className="hover:bg-slate-50/80 cursor-pointer"
                                    >
                                        <td className="p-3 font-mono text-slate-600">
                                            #{row.invoice_number || 'DRAFT'}
                                            {row.status === 'unpaid' && (
                                                <span className="ml-2 px-1.5 py-0.5 rounded bg-sky-50 text-sky-600 text-[10px] font-sans font-semibold">
                                                    NEW
                                                </span>
                                            )}
                                        </td>
                                        <td className="p-3">
                                            <div className="flex items-center gap-2.5">
                                                <div className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center text-[11px] font-bold text-slate-600 shrink-0">
                                                    {(row.patient_name || 'P').charAt(0).toUpperCase()}
                                                </div>
                                                <span className="font-medium text-blue-600">{row.patient_name}</span>
                                            </div>
                                        </td>
                                        <td className="p-3 text-slate-700">{row.service_name}</td>
                                        <td className="p-3 text-slate-600">{row.category || 'General'}</td>
                                        <td className="p-3 capitalize text-slate-600">{row.status}</td>
                                        <td className="p-3 uppercase text-slate-500">{row.payment_mode || '--'}</td>
                                        <td className="p-3 text-right font-semibold text-slate-900">₹{computeTotal(row).toFixed(2)}</td>
                                    </tr>
                                ))
                        )}
                    </tbody>
                </table>
            </div>

            {/* Pagination Footer */}
            {(() => {
                const totalFiltered = visibleRows.filter((r) => r.patient_name || r.service_name).length;
                const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
                const startIdx = totalFiltered === 0 ? 0 : (currentPage - 1) * pageSize + 1;
                const endIdx = Math.min(totalFiltered, currentPage * pageSize);
                return (
                    <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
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

            {/* Inline Expandable Billing Ledger (expands on Add New Log Sheet, compresses on Save) */}
            {isLedgerModalOpen && (
                <div className="bg-slate-50 rounded-2xl border border-slate-200 shadow-sm w-full flex flex-col p-4 gap-3">
                        {/* Modal Header */}
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-4 py-2 shadow-sm">
                            <h2 className="text-sm font-semibold text-slate-900">New Billing</h2>
                            <div className="flex items-center gap-2">
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={addRow}
                                    className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50"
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
                                    className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40"
                                >
                                    <RotateCcw className="w-3.5 h-3.5" /> Undo
                                </button>
                                <button
                                    onClick={handleSaveAll}
                                    disabled={isSaving}
                                    className="inline-flex items-center gap-1 text-xs font-medium px-3 py-1.5 rounded-md bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50"
                                >
                                    <Save className="w-3.5 h-3.5" /> {isSaving ? 'Saving...' : 'Save Ledger'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setIsLedgerModalOpen(false)}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </div>
                        </div>
                        </div>

            {/* Excel-Style Editable Grid */}
            <div className="flex-1 overflow-auto bg-white border border-slate-200 rounded-lg shadow-sm">
                <datalist id="billing-op-patients">
                    {opPatients.map((p) => (
                        <option key={p.id} value={p.uhid ? `${p.name} (${p.uhid})` : p.name} />
                    ))}
                </datalist>
                <datalist id="billing-service-catalog">
                    {catalog.map((c) => (
                        <option key={c.id} value={c.name} />
                    ))}
                </datalist>
                <table className="w-full border-collapse text-xs" onPaste={handlePasteFromExcel}>
                    <thead className="bg-slate-100 sticky top-0 z-10 border-b border-slate-200 text-slate-600">
                        <tr>
                            <th className="w-8 p-2 border-r border-slate-200 text-center">#</th>
                            <th className="p-2 border-r border-slate-200 text-left min-w-[160px]">Patient</th>
                            <th className="p-2 border-r border-slate-200 text-left min-w-[190px]">Service / Item</th>
                            <th className="p-2 border-r border-slate-200 text-right w-24">Price</th>
                            <th className="p-2 border-r border-slate-200 text-right w-20">Disc %</th>
                            <th className="p-2 border-r border-slate-200 text-right w-20">Tax %</th>
                            <th className="p-2 border-r border-slate-200 text-right w-24">Total</th>
                            <th className="p-2 border-r border-slate-200 text-left w-24">Status</th>
                            <th className="p-2 border-r border-slate-200 text-left w-28">Mode</th>
                            <th className="w-10 p-2 text-center">Del</th>
                        </tr>
                    </thead>
                    <tbody>
                        {(isNewSheetOnly
                            ? visibleRows.filter((r) => !r.id && !r.tempId?.startsWith('trial-'))
                            : focusedPatientName
                            ? visibleRows.filter((r) => r.patient_name.toLowerCase() === focusedPatientName.toLowerCase())
                            : visibleRows
                        ).map((row) => {
                            const idx = rows.indexOf(row);
                            const rowKey = row.id || row.tempId || String(idx);
                            const isSelected = selectedIds.includes(rowKey);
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
                                    <td className="p-0 border-r border-slate-200">
                                        <select
                                            value={row.patient_name}
                                            onChange={(e) => updateCell(idx, 'patient_name', e.target.value)}
                                            className="w-full px-2 py-1.5 bg-transparent focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500"
                                        >
                                            <option value="">Select OP Patient...</option>
                                            {row.patient_name && !opPatients.some((p) => p.name === row.patient_name) && (
                                                <option value={row.patient_name}>{row.patient_name}</option>
                                            )}
                                            {opPatients.map((p) => (
                                                <option key={p.id} value={p.name}>
                                                    {p.uhid ? `${p.name} (${p.uhid})` : p.name}
                                                </option>
                                            ))}
                                        </select>
                                    </td>
                                    <td className="p-0 border-r border-slate-200">
                                        <select
                                            value={row.service_name}
                                            onChange={(e) => updateCell(idx, 'service_name', e.target.value)}
                                            className="w-full px-2 py-1.5 bg-transparent focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500"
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
                                        <input
                                            type="number"
                                            min={0}
                                            value={row.unit_price}
                                            onChange={(e) => updateCell(idx, 'unit_price', Number(e.target.value))}
                                            className="w-full px-2 py-1.5 text-right bg-transparent focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500"
                                        />
                                    </td>
                                    <td className="p-0 border-r border-slate-200">
                                        <input
                                            type="number"
                                            min={0}
                                            max={100}
                                            value={row.discount_pct}
                                            onChange={(e) => updateCell(idx, 'discount_pct', Number(e.target.value))}
                                            className="w-full px-2 py-1.5 text-right bg-transparent focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500"
                                        />
                                    </td>
                                    <td className="p-0 border-r border-slate-200">
                                        <input
                                            type="number"
                                            min={0}
                                            max={100}
                                            value={row.tax_pct}
                                            onChange={(e) => updateCell(idx, 'tax_pct', Number(e.target.value))}
                                            className="w-full px-2 py-1.5 text-right bg-transparent focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500"
                                        />
                                    </td>
                                    <td className="px-2 py-1.5 border-r border-slate-200 text-right font-semibold text-slate-800 bg-slate-50/60">
                                        {computeTotal(row).toFixed(2)}
                                    </td>
                                    <td className="p-0 border-r border-slate-200">
                                        <select
                                            value={row.status}
                                            onChange={(e) => updateCell(idx, 'status', e.target.value)}
                                            className="w-full px-1.5 py-1.5 bg-transparent focus:outline-none"
                                        >
                                            <option value="unpaid">Unpaid</option>
                                            <option value="partial">Partial</option>
                                            <option value="paid">Paid</option>
                                            <option value="void">Void</option>
                                        </select>
                                    </td>
                                    <td className="p-0 border-r border-slate-200">
                                        <select
                                            value={row.payment_mode || ''}
                                            onChange={(e) => updateCell(idx, 'payment_mode', e.target.value)}
                                            className="w-full px-1.5 py-1.5 bg-transparent focus:outline-none"
                                        >
                                            <option value="">--</option>
                                            <option value="cash">Cash</option>
                                            <option value="upi">UPI</option>
                                            <option value="card">Card</option>
                                            <option value="insurance">Insurance</option>
                                            <option value="bank_transfer">Bank</option>
                                        </select>
                                    </td>
                                    <td className="p-1 text-center">
                                        <button onClick={() => deleteRow(idx)} className="text-slate-400 hover:text-red-600 p-1">
                                            <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>

            {/* Pagination Footer */}
            {(() => {
                const totalFiltered = visibleRows.filter((r) => r.patient_name || r.service_name).length;
                const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
                const startIdx = totalFiltered === 0 ? 0 : (currentPage - 1) * pageSize + 1;
                const endIdx = Math.min(totalFiltered, currentPage * pageSize);
                return (
                    <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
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

            {/* Summary Strip */}
            <div className="flex items-center justify-between text-xs bg-white border border-slate-200 rounded-lg px-4 py-2">
                <span className="text-slate-500">{rows.length} row(s) | Tip: Paste tab-separated rows directly from Excel</span>
                <div className="flex items-center gap-6 font-medium">
                    <span>Total: <strong className="text-slate-900">{totals.grand.toFixed(2)}</strong></span>
                    <span>Paid: <strong className="text-emerald-700">{totals.paid.toFixed(2)}</strong></span>
                    <span>Balance Due: <strong className="text-amber-700">{totals.due.toFixed(2)}</strong></span>
                </div>
            </div>
                </div>
            )}

            {/* Pop-out Billing Chat (Movable) */}
            <div
                ref={widgetRef}
                style={chatPos ? { left: chatPos.x, top: chatPos.y } : undefined}
                className={`fixed z-40 flex flex-col items-end gap-2 ${chatPos ? '' : 'bottom-6 right-6'}`}
            >
                {isChatOpen && (
                    <div className="w-96 bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden flex flex-col">
                        <div
                            onMouseDown={startDrag}
                            title="Drag to move"
                            className="flex items-center justify-between px-4 py-2.5 bg-slate-900 text-white text-xs font-medium cursor-move select-none"
                        >
                            <div className="flex items-center gap-2">
                                <Terminal className="w-4 h-4" />
                                <span>Billing Assistant (Ctrl+K)</span>
                            </div>
                            <button
                                type="button"
                                onClick={() => setIsChatOpen(false)}
                                className="text-slate-300 hover:text-white"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <div className="p-3 space-y-2.5 text-xs">
                            <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                                {chatMessages.map((msg, i) => (
                                    <div
                                        key={i}
                                        className={`px-3 py-2 rounded-lg max-w-[85%] ${
                                            msg.role === 'user'
                                                ? 'ml-auto bg-slate-900 text-white'
                                                : 'mr-auto bg-slate-100 text-slate-800'
                                        }`}
                                    >
                                        {msg.text}
                                    </div>
                                ))}
                            </div>

                            {pendingMutations && (
                                <div className="bg-amber-50 border border-amber-200 rounded-lg p-2.5 space-y-2">
                                    <div className="flex items-start gap-1.5 text-amber-900 font-medium">
                                        <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                                        <span>{pendingMutations.map((m) => m.summary).join(' | ')}</span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={applyPendingMutations}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white hover:bg-emerald-700"
                                        >
                                            <Check className="w-3.5 h-3.5" /> Apply
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setPendingMutations(null)}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50"
                                        >
                                            <X className="w-3.5 h-3.5" /> Discard
                                        </button>
                                    </div>
                                </div>
                            )}

                            <form onSubmit={handleChatSubmit} className="flex items-center gap-2 border border-slate-300 rounded-lg px-2.5 py-1.5 focus-within:ring-1 focus-within:ring-slate-900">
                                <input
                                    ref={chatInputRef}
                                    value={command}
                                    onChange={(e) => setCommand(e.target.value)}
                                    placeholder="Type a billing command..."
                                    className="flex-1 text-xs bg-transparent focus:outline-none"
                                />
                                <button
                                    type="submit"
                                    disabled={isParsing || !command.trim()}
                                    className="px-2.5 py-1 text-xs font-medium rounded bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-40"
                                >
                                    {isParsing ? '...' : 'Run'}
                                </button>
                            </form>
                        </div>
                    </div>
                )}

                <button
                    type="button"
                    onMouseDown={startDrag}
                    onClick={() => {
                        if (dragRef.current?.moved) return;
                        setIsChatOpen((o) => !o);
                        setTimeout(() => chatInputRef.current?.focus(), 50);
                    }}
                    title="Click to open or drag to move"
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-slate-900 text-white text-xs font-medium shadow-lg hover:bg-slate-800 cursor-move select-none"
                >
                    <Terminal className="w-4 h-4" />
                    <span>{isChatOpen ? 'Close Chat' : 'Billing Chat'}</span>
                </button>
            </div>
        </div>
    );
};

import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { CheckCircle2, AlertTriangle, XCircle, Download, RefreshCw, X } from 'lucide-react';

export interface ImportPreviewModalProps {
    isOpen: boolean;
    mode: 'patient' | 'billing';
    fileName: string;
    greenRows: any[];
    yellowRows: any[];
    redRows: any[];
    /** Exact original top header rows (2D array) from the uploaded Excel sheet */
    originalHeaderAoA: any[][];
    /** Original column count before any trailing Rejection Reason column */
    originalColCount: number;
    /** Sheet merges from the uploaded Excel (if any, e.g. April Billing 2-row merged categories) */
    originalMerges?: XLSX.Range[];
    isCommitting?: boolean;
    commitProgress?: { done: number; total: number } | null;
    onImportAllGreen: () => Promise<void>;
    onRecheckResolved: (editedYellowAndRedRows: any[]) => Promise<void>;
    onClose: () => void;
}

export const ImportPreviewModal: React.FC<ImportPreviewModalProps> = ({
    isOpen,
    mode,
    fileName,
    greenRows,
    yellowRows,
    redRows,
    originalHeaderAoA,
    originalColCount,
    originalMerges,
    isCommitting = false,
    commitProgress = null,
    onImportAllGreen,
    onRecheckResolved,
    onClose,
}) => {
    const [activeTab, setActiveTab] = useState<'review' | 'green'>('review');
    const [edits, setEdits] = useState<Record<number, { selectedPatientId?: string; confirmedYellow?: boolean; patientId?: string; name?: string; appDate?: string; phone?: string }>>({});

    const reviewRows = useMemo(() => {
        const sortedYellow = [...yellowRows].sort((a, b) => {
            const keyA = String(a.patientId || a.name || '').toUpperCase();
            const keyB = String(b.patientId || b.name || '').toUpperCase();
            if (keyA !== keyB) return keyA.localeCompare(keyB);
            return (a.rowIndex || 0) - (b.rowIndex || 0);
        });
        return [...sortedYellow, ...redRows];
    }, [yellowRows, redRows]);

    if (!isOpen) return null;

    const updateEdit = (rowIndex: number, patch: Partial<{ selectedPatientId?: string; confirmedYellow?: boolean; patientId?: string; name?: string; appDate?: string; phone?: string }>) => {
        setEdits((prev) => {
            const next = {
                ...prev,
                [rowIndex]: { ...(prev[rowIndex] || {}), ...patch },
            };
            // Auto-apply Confirm match / Pick matching patient to all other Yellow rows with the same ID + Name
            if (patch.confirmedYellow !== undefined || patch.selectedPatientId !== undefined) {
                const sourceRow = yellowRows.find((r) => r.rowIndex === rowIndex);
                if (sourceRow) {
                    const srcKey = `${String(sourceRow.matchedPatient?.uhid || sourceRow.uhid || sourceRow.patientId || '').trim().toUpperCase()}|${String(sourceRow.name || '').trim().toUpperCase()}`;
                    for (const r of yellowRows) {
                        if (r.rowIndex === rowIndex) continue;
                        const rKey = `${String(r.matchedPatient?.uhid || r.uhid || r.patientId || '').trim().toUpperCase()}|${String(r.name || '').trim().toUpperCase()}`;
                        if (rKey === srcKey) {
                            next[r.rowIndex] = {
                                ...(next[r.rowIndex] || {}),
                                ...(patch.confirmedYellow !== undefined ? { confirmedYellow: patch.confirmedYellow } : {}),
                                ...(patch.selectedPatientId !== undefined ? { selectedPatientId: patch.selectedPatientId } : {}),
                            };
                        }
                    }
                }
            }
            return next;
        });
    };

    const exportRowsAsXlsx = (rowsToExport: any[], statusLabel: string, filePrefix: string) => {
        if (!rowsToExport.length) return;
        const headerAoA = originalHeaderAoA.map((row, rIdx) => {
            const padded = [...row];
            while (padded.length < originalColCount) padded.push('');
            if (rIdx === 0) padded.push(statusLabel);
            else padded.push('');
            return padded;
        });

        const dataAoA = rowsToExport.map((r) => {
            const base = Array.isArray(r.rawAoA) ? [...r.rawAoA] : [];
            while (base.length < originalColCount) base.push('');
            const trimmed = base.slice(0, originalColCount);
            trimmed.push(r.reason || (r.status === 'green' ? 'Ready (Green)' : r.status === 'yellow' ? 'Needs review' : 'Rejected'));
            return trimmed;
        });

        const ws = XLSX.utils.aoa_to_sheet([...headerAoA, ...dataAoA]);
        if (originalMerges && originalMerges.length > 0) {
            ws['!merges'] = originalMerges;
        }
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, mode === 'billing' ? 'Billing Rows' : 'Patient Rows');
        const ts = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
        XLSX.writeFile(wb, `${filePrefix}_${ts}.xlsx`);
    };

    const handleDownloadRejected = () => {
        exportRowsAsXlsx(reviewRows, 'Rejection Reason', mode === 'billing' ? 'rejected_billing_rows' : 'rejected_patient_rows');
    };

    const handleDownloadGreen = () => {
        exportRowsAsXlsx(greenRows, 'Status', mode === 'billing' ? 'green_billing_rows' : 'green_patient_rows');
    };

    const handleRecheckClick = async () => {
        const payload = reviewRows.map((r) => {
            const e = edits[r.rowIndex] || {};
            return {
                ...r,
                ...(e.selectedPatientId !== undefined ? { selectedPatientId: e.selectedPatientId } : {}),
                ...(e.confirmedYellow !== undefined ? { confirmedYellow: e.confirmedYellow } : {}),
                ...(e.patientId !== undefined ? { patientId: e.patientId } : {}),
                ...(e.name !== undefined ? { name: e.name } : {}),
                ...(e.appDate !== undefined ? { appDate: e.appDate } : {}),
                ...(e.phone !== undefined ? { phone: e.phone } : {}),
                previousReason: r.reason,
            };
        });
        await onRecheckResolved(payload);
    };

    const displayedRows = activeTab === 'review' ? reviewRows : greenRows.slice(0, 200);

    return (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4">
            {isCommitting && (
                <div className="fixed inset-0 z-[110] bg-slate-900/55 backdrop-blur-[2px] flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 px-8 py-6 max-w-sm w-full text-center space-y-3">
                        <div className="w-10 h-10 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto" />
                        <h4 className="text-base font-bold text-slate-900">
                            {mode === 'billing' ? 'Importing Billing Rows...' : 'Importing Patient Rows...'}
                        </h4>
                        <p className="text-xs text-slate-600">
                            {commitProgress
                                ? `Processed ${commitProgress.done.toLocaleString()} of ${commitProgress.total.toLocaleString()} rows`
                                : 'Please wait while records are being saved to the database.'}
                        </p>
                        <p className="text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
                            Do not close this window or trigger other actions until import completes.
                        </p>
                    </div>
                </div>
            )}
            <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-6xl max-h-[90vh] flex flex-col overflow-hidden">
                {/* Header */}
                <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
                    <div>
                        <h3 className="text-base font-bold text-slate-900">
                            {mode === 'billing' ? 'Monthly Billing Import Preview' : 'Patient Master Import Preview'}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">{fileName} — Org Admin Only</p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isCommitting}
                        className="p-2 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                {/* Summary Bar + Primary Actions */}
                <div className="px-6 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5 text-xs font-semibold">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-100 text-emerald-800">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Green (Ready): {greenRows.length.toLocaleString()}
                        </span>
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-100 text-amber-800">
                            <AlertTriangle className="w-3.5 h-3.5" /> Yellow (Review): {yellowRows.length.toLocaleString()}
                        </span>
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-100 text-rose-800">
                            <XCircle className="w-3.5 h-3.5" /> Red (Error): {redRows.length.toLocaleString()}
                        </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {greenRows.length > 0 && (
                            <>
                                <button
                                    type="button"
                                    disabled={isCommitting}
                                    onClick={onImportAllGreen}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                                >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    {isCommitting && commitProgress
                                        ? `Importing (${commitProgress.done}/${commitProgress.total})...`
                                        : `Import All Green (${greenRows.length.toLocaleString()})`}
                                </button>
                                <button
                                    type="button"
                                    disabled={isCommitting}
                                    onClick={handleDownloadGreen}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
                                >
                                    <Download className="w-3.5 h-3.5" /> Download Green ({greenRows.length.toLocaleString()})
                                </button>
                            </>
                        )}
                        {reviewRows.length > 0 && (
                            <>
                                <button
                                    type="button"
                                    disabled={isCommitting}
                                    onClick={handleRecheckClick}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-neutral-900 text-white hover:bg-neutral-800 disabled:opacity-50"
                                >
                                    <RefreshCw className="w-3.5 h-3.5" /> Re-check Resolved
                                </button>
                                <button
                                    type="button"
                                    disabled={isCommitting}
                                    onClick={handleDownloadRejected}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                                >
                                    <Download className="w-3.5 h-3.5" /> Download Rejected ({reviewRows.length})
                                </button>
                            </>
                        )}
                    </div>
                </div>

                {/* Tabs: Needs Review (Default) vs Ready (Green) */}
                <div className="px-6 pt-2.5 border-b border-slate-200 flex items-center gap-6 text-xs font-semibold">
                    <button
                        type="button"
                        onClick={() => setActiveTab('review')}
                        className={`pb-2.5 border-b-2 ${
                            activeTab === 'review' ? 'border-neutral-950 text-neutral-950' : 'border-transparent text-slate-400 hover:text-slate-700'
                        }`}
                    >
                        Needs Review — Yellow & Red ({reviewRows.length.toLocaleString()})
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveTab('green')}
                        className={`pb-2.5 border-b-2 ${
                            activeTab === 'green' ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-slate-400 hover:text-slate-700'
                        }`}
                    >
                        Ready — Green ({greenRows.length.toLocaleString()})
                    </button>
                </div>

                {/* Table */}
                <div className="flex-1 overflow-auto p-6">
                    {displayedRows.length === 0 ? (
                        <div className="text-center py-12 text-sm text-slate-500">
                            {activeTab === 'review'
                                ? 'No Yellow or Red rows remaining! Everything is clean.'
                                : 'No Green rows in this view.'}
                        </div>
                    ) : (
                        <table className="w-full text-left text-xs border-collapse">
                            <thead>
                                <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                                    <th className="py-2 pr-3">Row</th>
                                    <th className="py-2 pr-3">Status</th>
                                    <th className="py-2 pr-3">Patient Id</th>
                                    {mode === 'billing' && <th className="py-2 pr-3">OP Desk UHID</th>}
                                    <th className="py-2 pr-3">Name</th>
                                    <th className="py-2 pr-3">{mode === 'billing' ? 'App. Date' : 'Phone / Reg.At'}</th>
                                    <th className="py-2 pr-3">Reason / Flag</th>
                                    {activeTab === 'review' && <th className="py-2">Action / Resolve</th>}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {displayedRows.map((r) => {
                                    const e = edits[r.rowIndex] || {};
                                    return (
                                        <tr key={r.rowIndex} className="hover:bg-slate-50/70">
                                            <td className="py-2.5 pr-3 text-slate-400 font-mono">#{r.rowIndex}</td>
                                            <td className="py-2.5 pr-3">
                                                <span
                                                    className={`px-2 py-0.5 rounded-full font-semibold ${
                                                        r.status === 'green'
                                                            ? 'bg-emerald-100 text-emerald-800'
                                                            : r.status === 'yellow'
                                                              ? 'bg-amber-100 text-amber-800'
                                                              : 'bg-rose-100 text-rose-800'
                                                    }`}
                                                >
                                                    {r.status.toUpperCase()}
                                                </span>
                                            </td>
                                            <td className="py-2.5 pr-3">
                                                {activeTab === 'review' ? (
                                                    <input
                                                        type="text"
                                                        value={e.patientId ?? (r.patientId || '')}
                                                        onChange={(ev) => updateEdit(r.rowIndex, { patientId: ev.target.value })}
                                                        className="border border-slate-200 rounded px-2 py-1 w-24 text-xs"
                                                    />
                                                ) : (
                                                    <span className="font-mono">{r.patientId || '—'}</span>
                                                )}
                                            </td>
                                            {mode === 'billing' && (
                                                <td className="py-2.5 pr-3 font-mono text-slate-700">
                                                    {r.matchedPatient?.uhid || r.uhid || '—'}
                                                </td>
                                            )}
                                            <td className="py-2.5 pr-3">
                                                {activeTab === 'review' ? (
                                                    <input
                                                        type="text"
                                                        value={e.name ?? (r.name || '')}
                                                        onChange={(ev) => updateEdit(r.rowIndex, { name: ev.target.value })}
                                                        className="border border-slate-200 rounded px-2 py-1 w-40 text-xs"
                                                    />
                                                ) : (
                                                    <span className="font-medium text-slate-800">{r.name}</span>
                                                )}
                                            </td>
                                            <td className="py-2.5 pr-3 text-slate-600">
                                                {mode === 'billing' ? r.appDate || '—' : `${r.phone || '—'} (${r.regDate || '—'})`}
                                            </td>
                                            <td className="py-2.5 pr-3 text-slate-600 max-w-xs">{r.reason || 'Ready to import'}</td>
                                            {activeTab === 'review' && (
                                                <td className="py-2.5">
                                                    {r.status === 'yellow' && mode === 'billing' && Array.isArray(r.candidates) && r.candidates.length > 0 ? (
                                                        <div className="flex flex-col gap-1">
                                                            <select
                                                                value={e.selectedPatientId || ''}
                                                                onChange={(ev) => updateEdit(r.rowIndex, { selectedPatientId: ev.target.value || undefined })}
                                                                className="border border-slate-200 rounded px-2 py-1 text-xs max-w-[220px]"
                                                            >
                                                                <option value="">-- Pick matching patient --</option>
                                                                {r.candidates.map((c: any) => (
                                                                    <option key={c.id} value={c.id}>
                                                                        {c.name} ({c.uhid})
                                                                    </option>
                                                                ))}
                                                            </select>
                                                            <label className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                                                                <input
                                                                    type="checkbox"
                                                                    checked={Boolean(e.confirmedYellow)}
                                                                    onChange={(ev) => updateEdit(r.rowIndex, { confirmedYellow: ev.target.checked })}
                                                                />
                                                                Confirm match
                                                            </label>
                                                        </div>
                                                    ) : r.status === 'yellow' ? (
                                                        <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700">
                                                            <input
                                                                type="checkbox"
                                                                checked={Boolean(e.confirmedYellow)}
                                                                onChange={(ev) => updateEdit(r.rowIndex, { confirmedYellow: ev.target.checked })}
                                                            />
                                                            Confirm override
                                                        </label>
                                                    ) : (
                                                        <span className="text-[11px] text-rose-600">Fix fields or export to Excel</span>
                                                    )}
                                                </td>
                                            )}
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    )}
                    {activeTab === 'green' && greenRows.length > 200 && (
                        <p className="text-[11px] text-slate-400 mt-3">Showing first 200 of {greenRows.length.toLocaleString()} Green rows.</p>
                    )}
                </div>
            </div>
        </div>
    );
};

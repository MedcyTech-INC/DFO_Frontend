import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, X, XCircle } from 'lucide-react';

export interface PreviewPatientRow {
    rowNumber: number;
    color: 'green' | 'yellow' | 'red';
    reason: string;
    existingId?: string | null;
    existingUhid?: string | null;
    normalized: Record<string, any>;
}

interface V2PatientImportModalProps {
    isOpen: boolean;
    summary: { total: number; green: number; yellow: number; red: number };
    rows: PreviewPatientRow[];
    onClose: () => void;
    onConfirm: (overwriteYellow: boolean) => Promise<void>;
}

export const V2PatientImportModal: React.FC<V2PatientImportModalProps> = ({
    isOpen,
    summary,
    rows,
    onClose,
    onConfirm,
}) => {
    const [overwriteYellow, setOverwriteYellow] = useState(false);
    const [filter, setFilter] = useState<'all' | 'green' | 'yellow' | 'red'>('all');
    const [isCommitting, setIsCommitting] = useState(false);

    if (!isOpen) return null;

    const visibleRows = filter === 'all' ? rows : rows.filter((r) => r.color === filter);
    const committableCount = summary.green + (overwriteYellow ? summary.yellow : 0);

    const handleCommit = async () => {
        try {
            setIsCommitting(true);
            await onConfirm(overwriteYellow);
        } finally {
            setIsCommitting(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-5xl w-full max-h-[85vh] flex flex-col overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                    <div>
                        <h2 className="text-base font-extrabold text-slate-900">Patient Excel Import Preview</h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                            Red rows are automatically blocked. Review Yellow duplicates before importing.
                        </p>
                    </div>
                    <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
                        <X size={18} />
                    </button>
                </div>

                {/* Summary Pills */}
                <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                        <button
                            type="button"
                            onClick={() => setFilter('all')}
                            className={`px-3 py-1.5 rounded-xl border ${filter === 'all' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'}`}
                        >
                            All ({summary.total})
                        </button>
                        <button
                            type="button"
                            onClick={() => setFilter('green')}
                            className={`px-3 py-1.5 rounded-xl border flex items-center gap-1.5 ${filter === 'green' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}`}
                        >
                            <CheckCircle2 size={13} /> Green Ready ({summary.green})
                        </button>
                        <button
                            type="button"
                            onClick={() => setFilter('yellow')}
                            className={`px-3 py-1.5 rounded-xl border flex items-center gap-1.5 ${filter === 'yellow' ? 'bg-amber-500 text-white border-amber-500' : 'bg-amber-50 text-amber-800 border-amber-200'}`}
                        >
                            <AlertTriangle size={13} /> Yellow Duplicate ({summary.yellow})
                        </button>
                        <button
                            type="button"
                            onClick={() => setFilter('red')}
                            className={`px-3 py-1.5 rounded-xl border flex items-center gap-1.5 ${filter === 'red' ? 'bg-rose-600 text-white border-rose-600' : 'bg-rose-50 text-rose-700 border-rose-200'}`}
                        >
                            <XCircle size={13} /> Red Rejected ({summary.red})
                        </button>
                    </div>

                    {summary.yellow > 0 && (
                        <label className="flex items-center gap-2 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-xl cursor-pointer">
                            <input
                                type="checkbox"
                                checked={overwriteYellow}
                                onChange={(e) => setOverwriteYellow(e.target.checked)}
                                className="rounded"
                            />
                            <span>Overwrite Yellow duplicate rows</span>
                        </label>
                    )}
                </div>

                {/* Preview Table */}
                <div className="flex-1 overflow-auto">
                    <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-slate-100 sticky top-0 border-b border-slate-200">
                            <tr>
                                <th className="px-3 py-2 font-bold text-slate-600">Row</th>
                                <th className="px-3 py-2 font-bold text-slate-600">Status</th>
                                <th className="px-3 py-2 font-bold text-slate-600">Name</th>
                                <th className="px-3 py-2 font-bold text-slate-600">Mobile</th>
                                <th className="px-3 py-2 font-bold text-slate-600">Aadhaar</th>
                                <th className="px-3 py-2 font-bold text-slate-600">UHID</th>
                                <th className="px-3 py-2 font-bold text-slate-600">Reason</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {visibleRows.map((r) => {
                                const rowBg =
                                    r.color === 'red'
                                        ? 'bg-rose-50/70'
                                        : r.color === 'yellow'
                                            ? 'bg-amber-50/70'
                                            : 'bg-emerald-50/30';
                                const badgeClass =
                                    r.color === 'red'
                                        ? 'bg-rose-100 text-rose-800 border-rose-200'
                                        : r.color === 'yellow'
                                            ? 'bg-amber-100 text-amber-800 border-amber-200'
                                            : 'bg-emerald-100 text-emerald-800 border-emerald-200';
                                return (
                                    <tr key={r.rowNumber} className={rowBg}>
                                        <td className="px-3 py-2 font-mono text-slate-500">#{r.rowNumber}</td>
                                        <td className="px-3 py-2">
                                            <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase ${badgeClass}`}>
                                                {r.color}
                                            </span>
                                        </td>
                                        <td className="px-3 py-2 font-semibold text-slate-800">{r.normalized.name || '--'}</td>
                                        <td className="px-3 py-2 font-mono text-slate-700">{r.normalized.mobile || '--'}</td>
                                        <td className="px-3 py-2 font-mono text-slate-700">{r.normalized.aadhar || '--'}</td>
                                        <td className="px-3 py-2 font-mono text-slate-700">{r.normalized.uhid || r.existingUhid || 'Auto'}</td>
                                        <td className="px-3 py-2 text-slate-700">{r.reason}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>

                {/* Footer */}
                <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
                    <span className="text-xs text-slate-500">
                        {committableCount} row(s) will be saved · {summary.red} Red row(s) blocked
                    </span>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            disabled={isCommitting || committableCount === 0}
                            onClick={handleCommit}
                            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-xs font-bold text-white"
                        >
                            {isCommitting ? 'Importing...' : `Import ${committableCount} Row(s)`}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

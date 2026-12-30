import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import toast from 'react-hot-toast';
import { Download, Upload } from 'lucide-react';
import { apiV2, V2Resource } from '../../lib/api-v2';
import { GridColumn } from '../components/ExcelGrid';
import { PreviewPatientRow, V2PatientImportModal } from '../components/V2PatientImportModal';
import { PATIENT_COLUMNS } from './V2PatientsPage';
import { BILLING_COLUMNS, normalizeBillingImportRow } from './V2BillingPage';
import { TREATMENT_COLUMNS } from './V2TreatmentsPage';
import { DOCTOR_COLUMNS } from './V2DoctorsPage';
import { CLINIC_COLUMNS } from './V2ClinicsPage';
import { OP_VISIT_COLUMNS } from './V2OpVisitsPage';
import { EXPENSE_COLUMNS } from './V2CashbookPage';

interface ModuleSpec {
    resource: V2Resource;
    label: string;
    columns: GridColumn[];
}

const MODULES: ModuleSpec[] = [
    { resource: 'patients', label: 'Patients Master', columns: PATIENT_COLUMNS },
    { resource: 'billing', label: 'Billing Ledger', columns: BILLING_COLUMNS },
    { resource: 'expenses', label: 'Cashbook / Expenses', columns: EXPENSE_COLUMNS },
    { resource: 'treatments', label: 'Treatments Catalog', columns: TREATMENT_COLUMNS },
    { resource: 'op-visits', label: 'OP Visits', columns: OP_VISIT_COLUMNS },
    { resource: 'doctors', label: 'Doctors & Schedules', columns: DOCTOR_COLUMNS },
    { resource: 'clinics', label: 'Clinics & Branches', columns: CLINIC_COLUMNS },
];

export const V2ImportExportPage: React.FC = () => {
    const [overwrite, setOverwrite] = useState(false);
    const [busyResource, setBusyResource] = useState<string | null>(null);
    const [patientRawRows, setPatientRawRows] = useState<Record<string, any>[]>([]);
    const [patientPreview, setPatientPreview] = useState<{
        isOpen: boolean;
        summary: { total: number; green: number; yellow: number; red: number };
        rows: PreviewPatientRow[];
    }>({ isOpen: false, summary: { total: 0, green: 0, yellow: 0, red: 0 }, rows: [] });

    const downloadTemplate = (mod: ModuleSpec) => {
        const emptyRow: Record<string, any> = {};
        for (const c of mod.columns) emptyRow[c.key] = '';
        const ws = XLSX.utils.json_to_sheet([emptyRow]);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Template');
        XLSX.writeFile(wb, `${mod.resource}-template.xlsx`);
        toast.success(`Downloaded ${mod.resource}-template.xlsx`);
    };

    const exportCurrent = async (mod: ModuleSpec) => {
        try {
            setBusyResource(`export-${mod.resource}`);
            const res = await apiV2.list(mod.resource, { limit: 2000 });
            const exportRows = (res.data || []).map((r: any) => {
                const obj: Record<string, any> = { id: r.id };
                for (const c of mod.columns) obj[c.key] = r[c.key] ?? '';
                return obj;
            });
            const ws = XLSX.utils.json_to_sheet(exportRows);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'Data');
            XLSX.writeFile(wb, `opdesk-v2-${mod.resource}.xlsx`);
            toast.success(`Exported ${exportRows.length} rows`);
        } catch (err: any) {
            toast.error(err?.message || 'Export failed');
        } finally {
            setBusyResource(null);
        }
    };

    const handleUpload = async (mod: ModuleSpec, file: File) => {
        try {
            setBusyResource(`import-${mod.resource}`);
            const buf = await file.arrayBuffer();
            const wb = XLSX.read(buf, { type: 'array' });
            const ws = wb.Sheets[wb.SheetNames[0]];
            const rows = XLSX.utils.sheet_to_json<Record<string, any>>(ws, { defval: '' });
            if (rows.length === 0) {
                toast.error('File is empty');
                return;
            }
            if (mod.resource === 'patients') {
                const prev = await apiV2.previewPatientImport(rows);
                setPatientRawRows(rows);
                setPatientPreview({ isOpen: true, summary: prev.summary, rows: prev.rows });
                return;
            }
            const normalizedRows = mod.resource === 'billing' ? rows.map(normalizeBillingImportRow) : rows;
            const res = await apiV2.importRows(mod.resource, normalizedRows, overwrite);
            toast.success(`${mod.label}: ${res.inserted} inserted, ${res.updated} updated, ${res.skipped} skipped`);
            if (res.errors?.length) {
                toast.error(`${res.errors.length} row(s) had errors`);
            }
        } catch (err: any) {
            toast.error(err?.message || 'Import failed');
        } finally {
            setBusyResource(null);
        }
    };

    return (
        <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-lg font-extrabold text-slate-900">Bulk Excel Import / Export Center (v2)</h1>
                    <p className="text-xs text-slate-500 mt-0.5">
                        Download `.xlsx` templates, export live tables, or bulk upload sheets directly to `/api/v2/*`.
                    </p>
                </div>

                <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                        type="checkbox"
                        checked={overwrite}
                        onChange={(e) => setOverwrite(e.target.checked)}
                        className="rounded"
                    />
                    <span>Overwrite existing matching rows (`overwrite: {overwrite ? 'true' : 'false'}`)</span>
                </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {MODULES.map((mod) => (
                    <div key={mod.resource} className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-4">
                        <div>
                            <h2 className="text-sm font-bold text-slate-900">{mod.label}</h2>
                            <p className="text-[11px] text-slate-400 mt-1">
                                Columns: {mod.columns.map((c) => c.key).join(', ')}
                            </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <button
                                type="button"
                                onClick={() => downloadTemplate(mod)}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700"
                            >
                                <Download size={13} /> Template
                            </button>

                            <button
                                type="button"
                                disabled={busyResource === `export-${mod.resource}`}
                                onClick={() => exportCurrent(mod)}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                            >
                                <Download size={13} /> Export
                            </button>

                            <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer">
                                <Upload size={13} />
                                {busyResource === `import-${mod.resource}` ? 'Uploading...' : 'Import'}
                                <input
                                    type="file"
                                    accept=".xlsx,.xls,.csv"
                                    className="hidden"
                                    onChange={(e) => {
                                        const f = e.target.files?.[0];
                                        if (f) handleUpload(mod, f);
                                        e.target.value = '';
                                    }}
                                />
                            </label>
                        </div>
                    </div>
                ))}
            </div>

            <V2PatientImportModal
                isOpen={patientPreview.isOpen}
                summary={patientPreview.summary}
                rows={patientPreview.rows}
                onClose={() => setPatientPreview((p) => ({ ...p, isOpen: false }))}
                onConfirm={async (overwriteYellow) => {
                    const res = await apiV2.importRows('patients', patientRawRows, overwriteYellow);
                    toast.success(`Patients: ${res.inserted} inserted, ${res.updated} updated, ${res.skipped} skipped`);
                    setPatientPreview({ isOpen: false, summary: { total: 0, green: 0, yellow: 0, red: 0 }, rows: [] });
                    setPatientRawRows([]);
                }}
            />
        </div>
    );
};

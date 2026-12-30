import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import toast from 'react-hot-toast';
import { apiV2 } from '../../lib/api-v2';
import { GridColumn } from '../components/ExcelGrid';
import { V2ResourceGridPage } from '../components/V2ResourceGridPage';
import { PreviewPatientRow, V2PatientImportModal } from '../components/V2PatientImportModal';

export const PATIENT_COLUMNS: GridColumn[] = [
    { key: 'uhid', label: 'UHID', width: '150px', readOnly: true, placeholder: 'Auto UHID' },
    { key: 'name', label: 'Patient Name', width: '180px', required: true },
    { key: 'mobile', label: 'Mobile', width: '130px', required: true, maxLength: 10, exactDigits: 10, placeholder: '10-digit Mobile *' },
    { key: 'aadhar', label: 'Aadhaar', width: '135px', required: true, maxLength: 12, exactDigits: 12, placeholder: '12-digit Aadhaar *' },
    { key: 'age', label: 'Age', type: 'number', min: 0, max: 120, width: '70px' },
    { key: 'dob', label: 'DOB', type: 'date', width: '125px' },
    { key: 'gender', label: 'Gender', type: 'select', options: ['', 'Female', 'Male', 'Other'], width: '100px' },
    { key: 'marital_status', label: 'Marital Status', type: 'select', options: ['', 'Married', 'Single', 'Other'], width: '120px' },
    { key: 'blood_group', label: 'Blood Group', type: 'select', options: ['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'], width: '105px' },
    { key: 'email', label: 'Email', width: '170px', isEmail: true, placeholder: 'name@example.com' },
    { key: 'street', label: 'Street', width: '180px' },
    { key: 'area', label: 'Area', width: '130px' },
    { key: 'emergency_contact_name', label: 'Kin Name', width: '150px' },
    { key: 'emergency_contact_phone', label: 'Kin Contact', width: '130px', maxLength: 10, exactDigits: 10, placeholder: '10-digit Kin Contact' },
    { key: 'referral_doctor', label: 'Referral Doctor', width: '150px' },
    { key: 'treatment_doctor', label: 'Treatment Doctor', width: '160px' },
    { key: 'external_patient_id', label: 'Legacy Patient ID', width: '150px' },
    { key: 'referred_type', label: 'Referred Type', width: '130px' },
    { key: 'referred_details', label: 'Referred Details', width: '160px' },
    { key: 'reason_of_visit', label: 'Reason Of Visit', width: '160px' },
    { key: 'reg_by', label: 'Reg By', width: '140px', readOnly: true },
    { key: 'marketing_person', label: 'Marketing Person', width: '150px' },
    { key: 'nationality', label: 'Nationality', width: '120px' },
    { key: 'education', label: 'Education', width: '120px' },
    { key: 'surrogate', label: 'Surrogate', width: '110px' },
    { key: 'created_at', label: 'Reg Date', type: 'date', width: '115px', readOnly: true },
];

export const V2PatientsPage: React.FC = () => {
    const [rawImportRows, setRawImportRows] = useState<Record<string, any>[]>([]);
    const [previewData, setPreviewData] = useState<{
        isOpen: boolean;
        summary: { total: number; green: number; yellow: number; red: number };
        rows: PreviewPatientRow[];
    }>({ isOpen: false, summary: { total: 0, green: 0, yellow: 0, red: 0 }, rows: [] });
    const [reloadSignal, setReloadSignal] = useState(0);
    const [leadConflict, setLeadConflict] = useState<{
        pendingRow: Record<string, any>;
        lead: { id: string; name: string; phone: string; status: string; source?: string; problem?: string };
    } | null>(null);
    const [resolvingLead, setResolvingLead] = useState(false);
    const currentUserName = (() => {
        try {
            const raw = localStorage.getItem('user');
            const u = raw ? JSON.parse(raw) : null;
            return String(u?.name || u?.email || '').trim();
        } catch {
            return '';
        }
    })();

    const handleDownloadFormat = () => {
        const sampleRow: Record<string, any> = {};
        for (const c of PATIENT_COLUMNS) sampleRow[c.key] = '';
        const ws = XLSX.utils.json_to_sheet([sampleRow]);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Patients_Format');
        XLSX.writeFile(wb, 'opdesk-v2-patients-format.xlsx');
        toast.success('Downloaded patient Excel format');
    };

    const handlePreviewImport = async (rows: Record<string, any>[]) => {
        const res = await apiV2.previewPatientImport(rows);
        setRawImportRows(rows);
        setPreviewData({
            isOpen: true,
            summary: res.summary,
            rows: res.rows,
        });
    };

    const handleConfirmImport = async (overwriteYellow: boolean) => {
        const res = await apiV2.importRows('patients', rawImportRows, overwriteYellow);
        toast.success(`Imported: ${res.inserted} added, ${res.updated} updated, ${res.skipped} skipped`);
        setPreviewData({ isOpen: false, summary: { total: 0, green: 0, yellow: 0, red: 0 }, rows: [] });
        setRawImportRows([]);
        setReloadSignal((n) => n + 1);
    };

    const handleCreatePatient = async (newRow: Record<string, any>) => {
        try {
            const res = await apiV2.create('patients', newRow);
            return res.data;
        } catch (err: any) {
            if (err?.data?.requiresLeadDecision && err?.data?.matchingLead) {
                setLeadConflict({ pendingRow: newRow, lead: err.data.matchingLead });
                throw new Error('Open lead found — please choose Convert or Reject.');
            }
            throw err;
        }
    };

    const handleLeadDecision = async (action: 'convert' | 'reject') => {
        if (!leadConflict) return;
        try {
            setResolvingLead(true);
            await apiV2.create('patients', { ...leadConflict.pendingRow, lead_action: action });
            toast.success(
                action === 'convert'
                    ? 'Patient created & existing lead marked Converted'
                    : 'Patient created & existing lead marked Rejected',
            );
            setLeadConflict(null);
            setReloadSignal((n) => n + 1);
        } catch (err: any) {
            toast.error(err?.message || 'Failed to create patient');
        } finally {
            setResolvingLead(false);
        }
    };

    return (
        <>
            <V2ResourceGridPage
                resource="patients"
                title="Patients Master (v2)"
                subtitle="Excel-style inline patient directory with Red/Yellow/Green import validation and atomic UHID"
                exportFileName="opdesk-v2-patients"
                columns={PATIENT_COLUMNS}
                reloadSignal={reloadSignal}
                defaultNewRow={{ reg_by: currentUserName }}
                onCreateRowOverride={handleCreatePatient}
                onDownloadFormat={handleDownloadFormat}
                onPreviewImportFile={handlePreviewImport}
            />
            <V2PatientImportModal
                isOpen={previewData.isOpen}
                summary={previewData.summary}
                rows={previewData.rows}
                onClose={() => setPreviewData((p) => ({ ...p, isOpen: false }))}
                onConfirm={handleConfirmImport}
            />

            {leadConflict && (
                <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-5 space-y-3">
                        <h3 className="text-sm font-extrabold text-slate-900">Existing Open Lead Found</h3>
                        <p className="text-xs text-slate-600">
                            A lead already exists for this phone number:
                        </p>
                        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs space-y-1">
                            <div className="font-bold text-slate-900">{leadConflict.lead.name} ({leadConflict.lead.phone})</div>
                            <div className="text-slate-600">
                                Status: <b>{leadConflict.lead.status}</b>
                                {leadConflict.lead.source ? ` · Source: ${leadConflict.lead.source}` : ''}
                            </div>
                            {leadConflict.lead.problem && (
                                <div className="text-slate-500">Notes: {leadConflict.lead.problem}</div>
                            )}
                        </div>
                        <p className="text-xs text-slate-600">What would you like to do?</p>
                        <div className="flex flex-wrap justify-end gap-2 pt-1">
                            <button
                                type="button"
                                disabled={resolvingLead}
                                onClick={() => setLeadConflict(null)}
                                className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                disabled={resolvingLead}
                                onClick={() => handleLeadDecision('reject')}
                                className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                            >
                                Reject Lead & Create Patient
                            </button>
                            <button
                                type="button"
                                disabled={resolvingLead}
                                onClick={() => handleLeadDecision('convert')}
                                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                            >
                                Mark Lead Converted & Create
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

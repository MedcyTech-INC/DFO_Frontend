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
        </>
    );
};

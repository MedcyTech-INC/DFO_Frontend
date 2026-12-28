import React from 'react';
import { GridColumn } from '../components/ExcelGrid';
import { V2ResourceGridPage } from '../components/V2ResourceGridPage';

export const PATIENT_COLUMNS: GridColumn[] = [
    { key: 'uhid', label: 'UHID', width: '150px', placeholder: 'Auto UHID' },
    { key: 'name', label: 'Patient Name', width: '180px' },
    { key: 'mobile', label: 'Mobile', width: '130px' },
    { key: 'age', label: 'Age', type: 'number', width: '70px' },
    { key: 'dob', label: 'DOB', type: 'date', width: '125px' },
    { key: 'gender', label: 'Gender', type: 'select', options: ['', 'Female', 'Male', 'Other'], width: '100px' },
    { key: 'aadhar', label: 'Aadhaar', width: '130px' },
    { key: 'email', label: 'Email', width: '170px' },
    { key: 'area', label: 'Area', width: '130px' },
    { key: 'referral_doctor', label: 'Referral Doctor', width: '150px' },
];

export const V2PatientsPage: React.FC = () => (
    <V2ResourceGridPage
        resource="patients"
        title="Patients Master (v2)"
        subtitle="Excel-style inline patient directory with atomic UHID generation and bulk .xlsx import/export"
        exportFileName="opdesk-v2-patients"
        columns={PATIENT_COLUMNS}
    />
);

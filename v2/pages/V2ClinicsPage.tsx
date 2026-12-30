import React from 'react';
import { GridColumn } from '../components/ExcelGrid';
import { V2ResourceGridPage } from '../components/V2ResourceGridPage';

export const CLINIC_COLUMNS: GridColumn[] = [
    { key: 'name', label: 'Clinic / Branch Name', width: '220px', required: true },
    { key: 'branch_code', label: 'Branch Code', width: '120px', required: true, maxLength: 12, placeholder: 'e.g. VSP *' },
    { key: 'contact_phone', label: 'Phone', width: '140px', maxLength: 10, exactDigits: 10 },
    { key: 'contact_email', label: 'Email', width: '200px', isEmail: true },
    { key: 'address', label: 'Address', width: '260px' },
    { key: 'is_active', label: 'Active', type: 'boolean', width: '80px' },
];

export const V2ClinicsPage: React.FC = () => (
    <V2ResourceGridPage
        resource="clinics"
        title="Clinics & Branches (v2)"
        subtitle="Organization clinics and branch codes (opdesk_clinics)"
        exportFileName="opdesk-v2-clinics"
        columns={CLINIC_COLUMNS}
        defaultNewRow={{ is_active: true }}
    />
);

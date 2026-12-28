import React from 'react';
import { GridColumn } from '../components/ExcelGrid';
import { V2ResourceGridPage } from '../components/V2ResourceGridPage';

export const OP_VISIT_COLUMNS: GridColumn[] = [
    { key: 'appointment_date', label: 'Visit Date', type: 'date', width: '125px' },
    { key: 'start_time', label: 'Time', width: '100px' },
    { key: 'patient_name', label: 'Patient Name', width: '180px' },
    { key: 'patient_phone', label: 'Phone', width: '130px' },
    { key: 'doctor_name', label: 'Doctor', width: '180px' },
    { key: 'type', label: 'Type', type: 'select', options: ['Consultation', 'Follow-up', 'Procedure', 'Scan', 'Emergency'], width: '130px' },
    { key: 'status', label: 'Status', type: 'select', options: ['Scheduled', 'Checked-In', 'In-Consultation', 'Completed', 'Canceled', 'No Show'], width: '140px' },
    { key: 'visit_reason', label: 'Reason', width: '200px' },
    { key: 'token_number', label: 'Token #', type: 'number', width: '85px' },
];

export const V2OpVisitsPage: React.FC = () => (
    <V2ResourceGridPage
        resource="op-visits"
        title="OP Visits (v2)"
        subtitle="OP appointments & visit log (opdesk_sakhi_clinic_appointments)"
        exportFileName="opdesk-v2-op-visits"
        columns={OP_VISIT_COLUMNS}
        defaultNewRow={{
            appointment_date: new Date().toISOString().slice(0, 10),
            start_time: '10:00:00',
            type: 'Consultation',
            status: 'Scheduled',
        }}
    />
);

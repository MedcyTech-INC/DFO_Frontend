import React from 'react';
import { GridColumn } from '../components/ExcelGrid';
import { V2ResourceGridPage } from '../components/V2ResourceGridPage';

export const DOCTOR_COLUMNS: GridColumn[] = [
    { key: 'doctor_name', label: 'Doctor Name', width: '200px' },
    { key: 'doctor_id', label: 'Doctor UUID', width: '240px' },
    { key: 'day_of_week', label: 'Day (0=Sun..6=Sat)', type: 'number', width: '140px' },
    { key: 'session_name', label: 'Session', width: '160px' },
    { key: 'start_time', label: 'Start Time', width: '110px' },
    { key: 'end_time', label: 'End Time', width: '110px' },
    { key: 'slot_duration_minutes', label: 'Slot (min)', type: 'number', width: '100px' },
    { key: 'room_number', label: 'Room', width: '100px' },
    { key: 'is_active', label: 'Active', type: 'boolean', width: '80px' },
];

export const V2DoctorsPage: React.FC = () => (
    <V2ResourceGridPage
        resource="doctors"
        title="Doctors & Schedules (v2)"
        subtitle="Weekly doctor shift templates (opdesk_sakhi_clinic_doctor_schedules)"
        exportFileName="opdesk-v2-doctor-schedules"
        columns={DOCTOR_COLUMNS}
        defaultNewRow={{
            day_of_week: 1,
            session_name: 'Morning Session',
            start_time: '09:30:00',
            end_time: '13:30:00',
            slot_duration_minutes: 15,
            is_active: true,
        }}
    />
);

import React, { useEffect, useMemo, useState } from 'react';
import { apiV2, V2DoctorLookup, V2PatientLookup } from '../../lib/api-v2';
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

export const V2OpVisitsPage: React.FC = () => {
    const [doctors, setDoctors] = useState<V2DoctorLookup[]>([]);

    useEffect(() => {
        let active = true;
        apiV2.getOpVisitDoctors()
            .then((res) => {
                if (active) setDoctors(res.data || []);
            })
            .catch(() => {});
        return () => {
            active = false;
        };
    }, []);

    const columns = useMemo<GridColumn[]>(
        () =>
            OP_VISIT_COLUMNS.map((col) => {
                if (col.key === 'patient_name') {
                    return {
                        ...col,
                        searchSelect: {
                            emptyText: 'No matching patients in DB',
                            fetchOptions: async (query: string) => {
                                const res = await apiV2.searchOpVisitPatients(query, 20);
                                return (res.data || []).map((p: V2PatientLookup) => ({
                                    id: p.id,
                                    value: p.name,
                                    label: p.name,
                                    badge: p.uhid || undefined,
                                    sublabel: [p.mobile, p.doctor_name].filter(Boolean).join(' · ') || undefined,
                                    meta: p,
                                }));
                            },
                            onSelect: (opt) => {
                                const p = opt.meta as V2PatientLookup;
                                return {
                                    patient_id: p.id,
                                    patient_name: p.name,
                                    patient_phone: p.mobile || '',
                                    doctor_id: p.doctor_id || null,
                                    doctor_name: p.doctor_name || '',
                                };
                            },
                            onChangeClear: { patient_id: null },
                        },
                    };
                }
                if (col.key === 'doctor_name') {
                    return {
                        ...col,
                        type: 'select',
                        emptyOptionLabel: 'Select Doctor',
                        selectOptions: doctors.map((d) => ({
                            value: d.name,
                            label: d.name,
                            meta: d,
                        })),
                        onSelectOption: (val, opt) => ({
                            doctor_id: (opt?.meta as V2DoctorLookup | undefined)?.id || null,
                            doctor_name: val,
                        }),
                    };
                }
                return col;
            }),
        [doctors],
    );

    return (
        <V2ResourceGridPage
            resource="op-visits"
            title="OP Visits (v2)"
            subtitle="OP appointments & visit log (opdesk_sakhi_clinic_appointments)"
            exportFileName="opdesk-v2-op-visits"
            columns={columns}
            defaultNewRow={{
                appointment_date: new Date().toISOString().slice(0, 10),
                start_time: '10:00:00',
                type: 'Consultation',
                status: 'Scheduled',
                doctor_name: '',
            }}
        />
    );
};

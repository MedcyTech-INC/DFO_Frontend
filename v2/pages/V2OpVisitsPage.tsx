import React, { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { AlertTriangle, CalendarClock, X } from 'lucide-react';
import { apiV2, V2DoctorLookup, V2PatientLookup } from '../../lib/api-v2';
import { GridColumn } from '../components/ExcelGrid';
import { SearchSelectInput } from '../components/SearchSelectInput';
import { V2ResourceGridPage } from '../components/V2ResourceGridPage';

export const OP_VISIT_COLUMNS: GridColumn[] = [
    { key: 'appointment_date', label: 'Visit Date', type: 'date', width: '125px' },
    { key: 'start_time', label: 'Time', width: '145px' },
    { key: 'patient_name', label: 'Patient Name', width: '180px' },
    { key: 'patient_phone', label: 'Phone', width: '130px' },
    { key: 'doctor_name', label: 'Doctor', width: '180px' },
    { key: 'type', label: 'Type', type: 'select', options: ['Consultation', 'Follow-up', 'Procedure', 'Scan', 'Emergency'], width: '130px' },
    { key: 'status', label: 'Status', type: 'select', options: ['Scheduled', 'Checked-In', 'In-Consultation', 'Completed', 'Canceled', 'No Show'], width: '140px' },
    { key: 'visit_reason', label: 'Reason', width: '220px' },
    { key: 'token_number', label: 'Token #', type: 'number', width: '85px' },
];

interface SlotModalState {
    mode: 'create' | 'reschedule';
    rowId?: string;
    oldDate?: string;
    oldTime?: string;
    patient_id: string | null;
    patient_name: string;
    patient_phone: string;
    doctor_id: string;
    doctor_name: string;
    date: string;
    type: string;
    visit_reason: string;
}

export const V2OpVisitsPage: React.FC = () => {
    const [doctors, setDoctors] = useState<V2DoctorLookup[]>([]);
    const [conflictsOnly, setConflictsOnly] = useState(false);
    const [conflictCount, setConflictCount] = useState(0);
    const [filterDoctorId, setFilterDoctorId] = useState('');
    const [filterType, setFilterType] = useState('');
    const [filterStatus, setFilterStatus] = useState('');
    const [filterFromDate, setFilterFromDate] = useState('');
    const [filterToDate, setFilterToDate] = useState('');
    const [reloadSignal, setReloadSignal] = useState(0);

    // Slot Picker Modal state
    const [modal, setModal] = useState<SlotModalState | null>(null);
    const [slotsLoading, setSlotsLoading] = useState(false);
    const [slotsData, setSlotsData] = useState<{
        on_leave: boolean;
        leave_reason: string;
        sessions: Array<{
            session_name: string;
            room_number: string | null;
            slots: Array<{ time: string; label: string; available: boolean; bookedCount: number; capacity: number }>;
        }>;
    } | null>(null);
    const [savingSlot, setSavingSlot] = useState(false);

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

    useEffect(() => {
        if (!modal?.doctor_id || !modal?.date) {
            setSlotsData(null);
            return;
        }
        let active = true;
        setSlotsLoading(true);
        apiV2.getOpVisitAvailableSlots(modal.doctor_id, modal.date)
            .then((res) => {
                if (active) {
                    setSlotsData({
                        on_leave: res.on_leave,
                        leave_reason: res.leave_reason,
                        sessions: res.sessions || [],
                    });
                }
            })
            .catch((err: any) => {
                if (active) {
                    setSlotsData(null);
                    toast.error(err?.message || 'Failed to load slots');
                }
            })
            .finally(() => {
                if (active) setSlotsLoading(false);
            });
        return () => {
            active = false;
        };
    }, [modal?.doctor_id, modal?.date]);

    const openCreateSlotModal = (prefill?: Record<string, any>) => {
        const matchedDoc = prefill
            ? doctors.find((d) => d.id === prefill.doctor_id || d.name === prefill.doctor_name)
            : undefined;
        const defaultDoc = matchedDoc || doctors[0];
        setModal({
            mode: 'create',
            patient_id: prefill?.patient_id || null,
            patient_name: prefill?.patient_name || '',
            patient_phone: prefill?.patient_phone || '',
            doctor_id: defaultDoc?.id || '',
            doctor_name: defaultDoc?.name || '',
            date: String(prefill?.appointment_date || new Date().toISOString().slice(0, 10)).slice(0, 10),
            type: prefill?.type || 'Consultation',
            visit_reason: prefill?.visit_reason || prefill?.type || 'Consultation',
        });
    };

    const openRescheduleModal = (row: Record<string, any>) => {
        const matchedDoc = doctors.find((d) => d.id === row.doctor_id || d.name === row.doctor_name);
        setModal({
            mode: 'reschedule',
            rowId: row.id,
            oldDate: String(row.appointment_date || '').slice(0, 10),
            oldTime: String(row.start_time || '').slice(0, 5),
            patient_id: row.patient_id || null,
            patient_name: row.patient_name || '',
            patient_phone: row.patient_phone || '',
            doctor_id: matchedDoc?.id || row.doctor_id || doctors[0]?.id || '',
            doctor_name: matchedDoc?.name || row.doctor_name || doctors[0]?.name || '',
            date: String(row.appointment_date || new Date().toISOString().slice(0, 10)).slice(0, 10),
            type: row.type || 'Consultation',
            visit_reason: row.visit_reason || 'Consultation',
        });
    };

    const handlePickSlot = async (slotTime: string) => {
        if (!modal) return;
        if (!modal.patient_name.trim()) {
            toast.error('Please select or enter a patient first');
            return;
        }
        if (!modal.doctor_id) {
            toast.error('Please select a doctor');
            return;
        }

        try {
            setSavingSlot(true);
            if (modal.mode === 'create') {
                await apiV2.create('op-visits', {
                    appointment_date: modal.date,
                    start_time: slotTime,
                    patient_id: modal.patient_id,
                    patient_name: modal.patient_name.trim(),
                    patient_phone: modal.patient_phone,
                    doctor_id: modal.doctor_id,
                    doctor_name: modal.doctor_name,
                    type: modal.type || 'Consultation',
                    status: 'Scheduled',
                    visit_reason: modal.visit_reason.trim() || modal.type || 'Consultation',
                });
                toast.success(`Booked ${modal.patient_name} at ${slotTime.slice(0, 5)}`);
            } else if (modal.rowId) {
                const cleanBaseReason = String(modal.visit_reason || '')
                    .replace(/^\[Rescheduled from [^\]]+\]\s*/i, '')
                    .trim();
                const trail = modal.oldDate && modal.oldTime ? `[Rescheduled from ${modal.oldDate} ${modal.oldTime}] ` : '';
                await apiV2.update('op-visits', modal.rowId, {
                    appointment_date: modal.date,
                    start_time: slotTime,
                    doctor_id: modal.doctor_id,
                    doctor_name: modal.doctor_name,
                    status: 'Scheduled',
                    visit_reason: `${trail}${cleanBaseReason || modal.type || 'Consultation'}`,
                });
                toast.success(`Rescheduled ${modal.patient_name} to ${modal.date} ${slotTime.slice(0, 5)}`);
            }
            setModal(null);
            setReloadSignal((s) => s + 1);
        } catch (err: any) {
            toast.error(err?.message || 'Failed to save appointment');
        } finally {
            setSavingSlot(false);
        }
    };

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
        <>
            <V2ResourceGridPage
                resource="op-visits"
                title="OP Visits (v2)"
                subtitle="OP appointments & visit log (opdesk_sakhi_clinic_appointments)"
                exportFileName="opdesk-v2-op-visits"
                columns={columns}
                reloadSignal={reloadSignal}
                extraListParams={{
                    conflictsOnly,
                    doctor_id: filterDoctorId || undefined,
                    type: filterType || undefined,
                    status: filterStatus || undefined,
                    from_date: filterFromDate || undefined,
                    to_date: filterToDate || undefined,
                }}
                onListResponse={(res) => setConflictCount(Number(res?.conflictCount) || 0)}
                getRowClassName={(row) =>
                    row.schedule_conflict ? 'bg-rose-50 hover:bg-rose-100/70' : ''
                }
                renderNewRowCell={(col, newRow, updateNewRow) => {
                    if (col.key !== 'start_time') return undefined;
                    return (
                        <div className="flex items-center gap-1">
                            <input
                                type="text"
                                placeholder="Time"
                                value={newRow.start_time ?? ''}
                                onChange={(e) => updateNewRow({ start_time: e.target.value })}
                                className="w-full px-1.5 py-1 border border-slate-200 rounded bg-white text-xs outline-none focus:border-emerald-500"
                            />
                            <button
                                type="button"
                                onClick={() => openCreateSlotModal(newRow)}
                                title="Pick available slot for selected Doctor & Date"
                                className="shrink-0 px-1.5 py-1 rounded bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-bold"
                            >
                                Slots
                            </button>
                        </div>
                    );
                }}
                renderCell={(col, row, displayVal) => {
                    if (col.key === 'start_time') {
                        return (
                            <div className="flex items-center gap-1.5">
                                <span className="font-mono text-xs">{displayVal ? displayVal.slice(0, 5) : ''}</span>
                                {row.schedule_conflict && (
                                    <button
                                        type="button"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            openRescheduleModal(row);
                                        }}
                                        title={row.conflict_reason || 'Shift changed — reschedule'}
                                        className="px-1.5 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold"
                                    >
                                        Reschedule
                                    </button>
                                )}
                            </div>
                        );
                    }
                    return (
                        <span className="block min-h-[18px] truncate max-w-[240px]">
                            {displayVal}
                        </span>
                    );
                }}
                renderExtraHeader={() => {
                    const today = new Date().toISOString().slice(0, 10);
                    const hasFilters = Boolean(filterDoctorId || filterType || filterStatus || filterFromDate || filterToDate || conflictsOnly);
                    return (
                    <div className="bg-white rounded-2xl border border-slate-200 p-3 space-y-2.5 shadow-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => openCreateSlotModal()}
                                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                                >
                                    <CalendarClock size={13} />
                                    Book via Slot Picker
                                </button>

                                {(conflictCount > 0 || conflictsOnly) && (
                                    <button
                                        type="button"
                                        onClick={() => setConflictsOnly((v) => !v)}
                                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                                            conflictsOnly
                                                ? 'bg-rose-600 text-white border-rose-600'
                                                : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                                        }`}
                                    >
                                        <AlertTriangle size={13} />
                                        Needs Reschedule ({conflictCount})
                                    </button>
                                )}
                            </div>
                            <span className="text-[11px] text-slate-500">
                                Tip: Changing status to <b>Checked-In</b> auto-assigns the next Doctor Token #.
                            </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                            <select
                                value={filterDoctorId}
                                onChange={(e) => setFilterDoctorId(e.target.value)}
                                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                            >
                                <option value="">All Doctors</option>
                                {doctors.map((d) => (
                                    <option key={d.id} value={d.id}>{d.name}</option>
                                ))}
                            </select>

                            <select
                                value={filterType}
                                onChange={(e) => setFilterType(e.target.value)}
                                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                            >
                                <option value="">All Types</option>
                                {['Consultation', 'Follow-up', 'Procedure', 'Scan', 'Emergency'].map((t) => (
                                    <option key={t} value={t}>{t}</option>
                                ))}
                            </select>

                            <select
                                value={filterStatus}
                                onChange={(e) => setFilterStatus(e.target.value)}
                                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                            >
                                <option value="">All Statuses</option>
                                {['Scheduled', 'Checked-In', 'In-Consultation', 'Completed', 'Canceled', 'No Show'].map((s) => (
                                    <option key={s} value={s}>{s}</option>
                                ))}
                            </select>

                            <div className="flex items-center gap-1 text-xs text-slate-500">
                                <span>From</span>
                                <input
                                    type="date"
                                    value={filterFromDate}
                                    onChange={(e) => setFilterFromDate(e.target.value)}
                                    className="px-2 py-1 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                />
                                <span>To</span>
                                <input
                                    type="date"
                                    value={filterToDate}
                                    onChange={(e) => setFilterToDate(e.target.value)}
                                    className="px-2 py-1 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                />
                            </div>

                            <button
                                type="button"
                                onClick={() => {
                                    setFilterFromDate(today);
                                    setFilterToDate(today);
                                }}
                                className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                            >
                                Today
                            </button>

                            {hasFilters && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setFilterDoctorId('');
                                        setFilterType('');
                                        setFilterStatus('');
                                        setFilterFromDate('');
                                        setFilterToDate('');
                                        setConflictsOnly(false);
                                    }}
                                    className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
                                >
                                    Clear Filters
                                </button>
                            )}
                        </div>
                    </div>
                    );
                }}
                defaultNewRow={{
                    appointment_date: new Date().toISOString().slice(0, 10),
                    start_time: '10:00:00',
                    type: 'Consultation',
                    status: 'Scheduled',
                    doctor_name: '',
                }}
            />

            {modal && (
                <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-xl overflow-hidden">
                        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
                            <div>
                                <h2 className="text-sm font-extrabold text-slate-900">
                                    {modal.mode === 'reschedule' ? 'Reschedule OP Visit' : 'Book OP Visit via Slot Picker'}
                                </h2>
                                {modal.mode === 'reschedule' && modal.oldDate && (
                                    <p className="text-[11px] text-rose-600 font-medium mt-0.5">
                                        Previous slot: {modal.oldDate} at {modal.oldTime}
                                    </p>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={() => setModal(null)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                            >
                                <X size={16} />
                            </button>
                        </div>

                        <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                                        Patient *
                                    </label>
                                    {modal.mode === 'reschedule' ? (
                                        <div className="px-3 py-2 text-xs font-semibold bg-slate-100 rounded-xl text-slate-800">
                                            {modal.patient_name} {modal.patient_phone ? `(${modal.patient_phone})` : ''}
                                        </div>
                                    ) : (
                                        <SearchSelectInput
                                            autoFocus
                                            value={modal.patient_name}
                                            placeholder="Search patient name / phone / UHID..."
                                            emptyText="No matching patients"
                                            fetchOptions={async (query) => {
                                                const res = await apiV2.searchOpVisitPatients(query, 20);
                                                return (res.data || []).map((p) => ({
                                                    id: p.id,
                                                    value: p.name,
                                                    label: p.name,
                                                    badge: p.uhid || undefined,
                                                    sublabel: [p.mobile, p.doctor_name].filter(Boolean).join(' · ') || undefined,
                                                    meta: p,
                                                }));
                                            }}
                                            onChange={(val) => setModal((m) => (m ? { ...m, patient_name: val, patient_id: null } : m))}
                                            onSelect={(opt) => {
                                                const p = opt.meta as V2PatientLookup;
                                                setModal((m) =>
                                                    m
                                                        ? {
                                                              ...m,
                                                              patient_id: p.id,
                                                              patient_name: p.name,
                                                              patient_phone: p.mobile || '',
                                                              doctor_id: p.doctor_id || m.doctor_id,
                                                              doctor_name: p.doctor_name || m.doctor_name,
                                                          }
                                                        : m,
                                                );
                                            }}
                                            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                        />
                                    )}
                                </div>

                                <div>
                                    <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                                        Doctor *
                                    </label>
                                    <select
                                        value={modal.doctor_id}
                                        onChange={(e) => {
                                            const doc = doctors.find((d) => d.id === e.target.value);
                                            setModal((m) =>
                                                m
                                                    ? { ...m, doctor_id: e.target.value, doctor_name: doc?.name || '' }
                                                    : m,
                                            );
                                        }}
                                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                    >
                                        <option value="">Select Doctor...</option>
                                        {doctors.map((d) => (
                                            <option key={d.id} value={d.id}>{d.name}</option>
                                        ))}
                                    </select>
                                </div>

                                <div>
                                    <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                                        Visit Date *
                                    </label>
                                    <input
                                        type="date"
                                        value={modal.date}
                                        onChange={(e) => setModal((m) => (m ? { ...m, date: e.target.value } : m))}
                                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                    />
                                </div>

                                <div>
                                    <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                                        Type
                                    </label>
                                    <select
                                        value={modal.type}
                                        onChange={(e) => setModal((m) => (m ? { ...m, type: e.target.value } : m))}
                                        className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                    >
                                        {['Consultation', 'Follow-up', 'Procedure', 'Scan', 'Emergency'].map((t) => (
                                            <option key={t} value={t}>{t}</option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <div>
                                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                                    Reason / Notes
                                </label>
                                <input
                                    type="text"
                                    value={modal.visit_reason}
                                    onChange={(e) => setModal((m) => (m ? { ...m, visit_reason: e.target.value } : m))}
                                    placeholder="Consultation / Follow-up reason..."
                                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                />
                            </div>

                            <div className="border-t border-slate-100 pt-3">
                                <div className="text-[11px] font-bold text-slate-500 uppercase mb-2">
                                    Available Slots (click a slot to save)
                                </div>

                                {slotsLoading ? (
                                    <div className="text-xs text-slate-500 py-4 text-center">Loading available slots...</div>
                                ) : slotsData?.on_leave ? (
                                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">
                                        Doctor is on leave on {modal.date}{slotsData.leave_reason ? ` (${slotsData.leave_reason})` : ''}.
                                    </div>
                                ) : !slotsData || slotsData.sessions.length === 0 ? (
                                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                                        No active schedule shifts found for this doctor on {modal.date}.
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        {slotsData.sessions.map((sess, sIdx) => (
                                            <div key={sIdx} className="space-y-1.5">
                                                <div className="text-xs font-bold text-slate-700">
                                                    {sess.session_name}
                                                    {sess.room_number ? ` · Room ${sess.room_number}` : ''}
                                                </div>
                                                <div className="flex flex-wrap gap-1.5">
                                                    {sess.slots.map((slot) => (
                                                        <button
                                                            key={slot.time}
                                                            type="button"
                                                            disabled={!slot.available || savingSlot}
                                                            onClick={() => handlePickSlot(slot.time)}
                                                            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                                                                slot.available
                                                                    ? 'bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white border-emerald-200'
                                                                    : 'bg-slate-100 text-slate-400 border-slate-200 line-through cursor-not-allowed'
                                                            }`}
                                                        >
                                                            {slot.label}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
};

import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { CalendarPlus, Plus, Trash2, X } from 'lucide-react';
import { apiV2 } from '../../lib/api-v2';
import { GridColumn } from '../components/ExcelGrid';
import { V2ResourceGridPage } from '../components/V2ResourceGridPage';

export const DOCTOR_COLUMNS: GridColumn[] = [
    { key: 'doctor_name', label: 'Doctor Name', width: '210px', required: true, datalistId: 'v2-doctor-names' },
    { key: 'day_of_week', label: 'Day (0=Sun..6=Sat)', type: 'number', min: 0, max: 6, width: '140px' },
    { key: 'session_name', label: 'Session', width: '160px' },
    { key: 'start_time', label: 'Start Time', width: '110px' },
    { key: 'end_time', label: 'End Time', width: '110px' },
    { key: 'slot_duration_minutes', label: 'Slot (min)', type: 'number', min: 5, width: '100px' },
    { key: 'room_number', label: 'Room', width: '100px' },
    { key: 'is_active', label: 'Active', type: 'boolean', width: '80px' },
];

const DAY_CHIPS = [
    { value: 0, label: 'Sun' },
    { value: 1, label: 'Mon' },
    { value: 2, label: 'Tue' },
    { value: 3, label: 'Wed' },
    { value: 4, label: 'Thu' },
    { value: 5, label: 'Fri' },
    { value: 6, label: 'Sat' },
];

const SESSION_PRESETS = [
    { session_name: 'Morning Session', start_time: '09:30', end_time: '13:30', slot_duration_minutes: 15, room_number: '' },
    { session_name: 'Afternoon Shift', start_time: '14:00', end_time: '17:00', slot_duration_minutes: 15, room_number: '' },
    { session_name: 'Evening Shift', start_time: '17:30', end_time: '20:30', slot_duration_minutes: 15, room_number: '' },
];

interface PlanSessionRow {
    session_name: string;
    start_time: string;
    end_time: string;
    slot_duration_minutes: number;
    room_number: string;
}

export const V2DoctorsPage: React.FC = () => {
    const [doctors, setDoctors] = useState<Array<{ id: string; name: string }>>([]);
    const [doctorNames, setDoctorNames] = useState<string[]>([]);
    const [reloadSignal, setReloadSignal] = useState(0);

    // Doctor Plan Builder state
    const [planOpen, setPlanOpen] = useState(false);
    const [selectedDoctorId, setSelectedDoctorId] = useState('');
    const [selectedDays, setSelectedDays] = useState<number[]>([1, 2, 3, 4, 5, 6]);
    const [sessions, setSessions] = useState<PlanSessionRow[]>([{ ...SESSION_PRESETS[0] }]);
    const [replaceExisting, setReplaceExisting] = useState(false);
    const [savingPlan, setSavingPlan] = useState(false);

    useEffect(() => {
        apiV2.list('doctors')
            .then((res) => {
                const list = (res.doctors || []).map((d: any) => ({
                    id: String(d.id),
                    name: String(d.name || '').trim(),
                })).filter((d: any) => d.name);
                setDoctors(list);
                setDoctorNames(Array.from(new Set(list.map((d: any) => d.name))));
                if (list.length > 0 && !selectedDoctorId) setSelectedDoctorId(list[0].id);
            })
            .catch(() => {});
    }, []);

    const toggleDay = (day: number) => {
        setSelectedDays((prev) =>
            prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b),
        );
    };

    const addPresetSession = (preset: PlanSessionRow) => {
        setSessions((prev) => [...prev, { ...preset }]);
    };

    const handleSavePlan = async () => {
        if (!selectedDoctorId) {
            toast.error('Please select a doctor');
            return;
        }
        if (selectedDays.length === 0) {
            toast.error('Select at least one day');
            return;
        }
        if (sessions.length === 0) {
            toast.error('Add at least one session');
            return;
        }

        try {
            setSavingPlan(true);
            const res = await apiV2.saveDoctorPlan({
                doctor_id: selectedDoctorId,
                days: selectedDays,
                sessions,
                replace_existing: replaceExisting,
            });
            toast.success(`Saved ${res.created} shift(s)`);
            if (res.impactedCount > 0) {
                toast(`${res.impactedCount} upcoming OP visit(s) now fall outside active shifts — highlighted in red on OP Visits.`, {
                    icon: '⚠️',
                    duration: 5000,
                });
            }
            setReloadSignal((s) => s + 1);
            setPlanOpen(false);
        } catch (err: any) {
            toast.error(err?.message || 'Failed to save doctor plan');
        } finally {
            setSavingPlan(false);
        }
    };

    return (
        <V2ResourceGridPage
            resource="doctors"
            title="Doctors & Schedules (v2)"
            subtitle="Weekly doctor shift templates (opdesk_sakhi_clinic_doctor_schedules)"
            exportFileName="opdesk-v2-doctor-schedules"
            columns={DOCTOR_COLUMNS}
            datalistOptions={{ 'v2-doctor-names': doctorNames }}
            reloadSignal={reloadSignal}
            defaultNewRow={{
                day_of_week: 1,
                session_name: 'Morning Session',
                start_time: '09:30:00',
                end_time: '13:30:00',
                slot_duration_minutes: 15,
                is_active: true,
            }}
            renderExtraHeader={() => (
                <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-xs space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs text-slate-600">
                            Build multi-day shift schedules in one click without overlapping hours.
                        </div>
                        <button
                            type="button"
                            onClick={() => setPlanOpen((v) => !v)}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                        >
                            {planOpen ? <X size={13} /> : <CalendarPlus size={13} />}
                            {planOpen ? 'Close Plan Builder' : 'Add Doctor Plan'}
                        </button>
                    </div>

                    {planOpen && (
                        <div className="border-t border-slate-100 pt-3 space-y-3">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                                        Doctor
                                    </label>
                                    <select
                                        value={selectedDoctorId}
                                        onChange={(e) => setSelectedDoctorId(e.target.value)}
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
                                        Days of Week
                                    </label>
                                    <div className="flex flex-wrap gap-1.5">
                                        {DAY_CHIPS.map((d) => {
                                            const active = selectedDays.includes(d.value);
                                            return (
                                                <button
                                                    key={d.value}
                                                    type="button"
                                                    onClick={() => toggleDay(d.value)}
                                                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                                                        active
                                                            ? 'bg-emerald-600 text-white border-emerald-600'
                                                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                                    }`}
                                                >
                                                    {d.label}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>

                            <div className="space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-[11px] font-bold text-slate-500 uppercase">Sessions</span>
                                    <div className="flex flex-wrap gap-1.5">
                                        {SESSION_PRESETS.map((p) => (
                                            <button
                                                key={p.session_name}
                                                type="button"
                                                onClick={() => addPresetSession(p)}
                                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-700"
                                            >
                                                <Plus size={11} />
                                                {p.session_name} ({p.start_time}–{p.end_time})
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                {sessions.map((s, idx) => (
                                    <div key={idx} className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-center bg-slate-50 p-2 rounded-xl border border-slate-200">
                                        <input
                                            type="text"
                                            value={s.session_name}
                                            onChange={(e) => setSessions((prev) => prev.map((r, i) => (i === idx ? { ...r, session_name: e.target.value } : r)))}
                                            placeholder="Session Name"
                                            className="sm:col-span-2 px-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-white outline-none"
                                        />
                                        <input
                                            type="time"
                                            value={s.start_time}
                                            onChange={(e) => setSessions((prev) => prev.map((r, i) => (i === idx ? { ...r, start_time: e.target.value } : r)))}
                                            className="px-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-white outline-none"
                                        />
                                        <input
                                            type="time"
                                            value={s.end_time}
                                            onChange={(e) => setSessions((prev) => prev.map((r, i) => (i === idx ? { ...r, end_time: e.target.value } : r)))}
                                            className="px-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-white outline-none"
                                        />
                                        <div className="flex items-center gap-1">
                                            <input
                                                type="number"
                                                min={5}
                                                value={s.slot_duration_minutes}
                                                onChange={(e) => setSessions((prev) => prev.map((r, i) => (i === idx ? { ...r, slot_duration_minutes: Math.max(5, Number(e.target.value) || 15) } : r)))}
                                                title="Slot duration (min)"
                                                className="w-16 px-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-white outline-none"
                                            />
                                            <input
                                                type="text"
                                                value={s.room_number}
                                                onChange={(e) => setSessions((prev) => prev.map((r, i) => (i === idx ? { ...r, room_number: e.target.value } : r)))}
                                                placeholder="Room"
                                                className="w-full px-2 py-1.5 text-xs border border-slate-200 rounded-lg bg-white outline-none"
                                            />
                                        </div>
                                        <div className="flex justify-end">
                                            <button
                                                type="button"
                                                disabled={sessions.length <= 1}
                                                onClick={() => setSessions((prev) => prev.filter((_, i) => i !== idx))}
                                                className="p-1.5 text-slate-400 hover:text-rose-600 disabled:opacity-40"
                                            >
                                                <Trash2 size={14} />
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={replaceExisting}
                                        onChange={(e) => setReplaceExisting(e.target.checked)}
                                        className="rounded"
                                    />
                                    <span>Replace existing shifts on selected days</span>
                                </label>
                                <button
                                    type="button"
                                    disabled={savingPlan}
                                    onClick={handleSavePlan}
                                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold"
                                >
                                    {savingPlan ? 'Saving Plan...' : `Save Plan (${selectedDays.length * sessions.length} rows)`}
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            )}
        />
    );
};

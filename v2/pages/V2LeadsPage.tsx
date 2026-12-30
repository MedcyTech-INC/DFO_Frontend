import React, { useState } from 'react';
import toast from 'react-hot-toast';
import { UserCheck, X } from 'lucide-react';
import { apiV2 } from '../../lib/api-v2';
import { GridColumn } from '../components/ExcelGrid';
import { V2ResourceGridPage } from '../components/V2ResourceGridPage';

export const LEAD_COLUMNS: GridColumn[] = [
    { key: 'name', label: 'Lead Name', width: '180px', required: true },
    { key: 'phone', label: 'Phone', width: '130px', required: true, maxLength: 10, exactDigits: 10, placeholder: '10-digit Phone *' },
    { key: 'age', label: 'Age', type: 'number', min: 0, max: 120, width: '75px' },
    { key: 'gender', label: 'Gender', type: 'select', options: ['', 'Female', 'Male', 'Other'], width: '100px' },
    { key: 'guardian_name', label: 'Guardian / Kin', width: '150px' },
    { key: 'source', label: 'Source', type: 'select', options: ['Walk-in', 'Phone Call', 'Camp', 'Website', 'WhatsApp', 'Referral', 'Excel Import'], width: '130px' },
    { key: 'status', label: 'Status', type: 'select', options: ['New Inquiry', 'Contacted', 'Follow-up', 'Stalling - Sent to CRO', 'Converted', 'Rejected', 'Lost'], width: '165px' },
    { key: 'problem', label: 'Notes / Problem', width: '220px' },
    { key: 'id', label: 'Convert', width: '125px', readOnly: true },
    { key: 'created_at', label: 'Created', type: 'date', width: '115px', readOnly: true },
];

export const V2LeadsPage: React.FC = () => {
    const [reloadSignal, setReloadSignal] = useState(0);
    const [convertModal, setConvertModal] = useState<Record<string, any> | null>(null);
    const [form, setForm] = useState({
        name: '',
        mobile: '',
        aadhar: '',
        age: '',
        dob: '',
        gender: '',
        marital_status: '',
        blood_group: '',
        email: '',
        street: '',
        area: '',
        emergency_contact_name: '',
        emergency_contact_phone: '',
        reason_of_visit: '',
    });
    const [converting, setConverting] = useState(false);
    const [savingDraft, setSavingDraft] = useState(false);

    const openConvertModal = (row: Record<string, any>) => {
        const extra = (row.extra_details && typeof row.extra_details === 'object') ? row.extra_details : {};
        setConvertModal(row);
        setForm({
            name: String(row.name || '').trim(),
            mobile: String(row.phone || '').replace(/\D/g, '').slice(-10),
            aadhar: String(extra.aadhar || ''),
            age: row.age !== undefined && row.age !== null ? String(row.age) : '',
            dob: String(extra.dob || ''),
            gender: String(row.gender || ''),
            marital_status: String(extra.marital_status || ''),
            blood_group: String(extra.blood_group || ''),
            email: String(extra.email || ''),
            street: String(extra.street || ''),
            area: String(extra.area || row.location || ''),
            emergency_contact_name: String(row.guardian_name || ''),
            emergency_contact_phone: String(extra.emergency_contact_phone || ''),
            reason_of_visit: String(extra.reason_of_visit || row.problem || ''),
        });
    };

    const validateLeadFields = (requireAadhaar: boolean): string | null => {
        const nameLetters = form.name.replace(/[^a-zA-Z]/g, '').length;
        if (nameLetters < (requireAadhaar ? 3 : 2)) {
            return requireAadhaar ? 'Patient Name must have at least 3 letters' : 'Lead Name must have at least 2 letters';
        }
        const mobileDigits = form.mobile.replace(/\D/g, '');
        if (mobileDigits.length !== 10 || /^0+$/.test(mobileDigits)) {
            return 'Mobile must be 10 valid digits';
        }
        const aadharDigits = form.aadhar.replace(/\D/g, '');
        if (requireAadhaar) {
            if (aadharDigits.length !== 12 || /^0+$/.test(aadharDigits)) {
                return 'Aadhaar must be 12 valid digits';
            }
        } else if (form.aadhar.trim() && (aadharDigits.length !== 12 || /^0+$/.test(aadharDigits))) {
            return 'Aadhaar must be 12 valid digits';
        }
        if (form.age !== '' && (Number(form.age) < 0 || Number(form.age) > 120)) {
            return 'Age must be between 0 and 120';
        }
        if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
            return 'Invalid email format';
        }
        if (form.emergency_contact_phone.trim()) {
            const kinDigits = form.emergency_contact_phone.replace(/\D/g, '');
            if (kinDigits.length !== 10 || /^0+$/.test(kinDigits)) {
                return 'Kin Contact must be 10 valid digits';
            }
        }
        return null;
    };

    const handleSaveLeadDetails = async () => {
        if (!convertModal) return;
        const err = validateLeadFields(false);
        if (err) {
            toast.error(err);
            return;
        }
        const mobileDigits = form.mobile.replace(/\D/g, '');
        const aadharDigits = form.aadhar.replace(/\D/g, '');
        const kinDigits = form.emergency_contact_phone.replace(/\D/g, '');
        try {
            setSavingDraft(true);
            await apiV2.update('leads', convertModal.id, {
                name: form.name.trim(),
                phone: mobileDigits,
                age: form.age !== '' ? Number(form.age) : null,
                gender: form.gender || null,
                guardian_name: form.emergency_contact_name.trim() || null,
                location: form.area.trim() || null,
                extra_details: {
                    aadhar: aadharDigits || null,
                    dob: form.dob || null,
                    email: form.email.trim() || null,
                    blood_group: form.blood_group || null,
                    marital_status: form.marital_status || null,
                    street: form.street.trim() || null,
                    area: form.area.trim() || null,
                    emergency_contact_phone: kinDigits || null,
                    reason_of_visit: form.reason_of_visit.trim() || null,
                },
            });
            toast.success('Lead details saved for later conversion');
            setConvertModal(null);
            setReloadSignal((s) => s + 1);
        } catch (saveErr: any) {
            toast.error(saveErr?.message || 'Failed to save lead details');
        } finally {
            setSavingDraft(false);
        }
    };

    const handleConvertSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!convertModal) return;
        const err = validateLeadFields(true);
        if (err) {
            toast.error(err);
            return;
        }
        const mobileDigits = form.mobile.replace(/\D/g, '');
        const aadharDigits = form.aadhar.replace(/\D/g, '');

        try {
            setConverting(true);
            const res = await apiV2.convertLead(convertModal.id, {
                name: form.name.trim(),
                mobile: mobileDigits,
                aadhar: aadharDigits,
                age: form.age !== '' ? Number(form.age) : undefined,
                dob: form.dob || undefined,
                gender: form.gender || undefined,
                marital_status: form.marital_status || undefined,
                blood_group: form.blood_group || undefined,
                email: form.email.trim() || undefined,
                street: form.street.trim() || undefined,
                area: form.area.trim() || undefined,
                emergency_contact_name: form.emergency_contact_name.trim() || undefined,
                emergency_contact_phone: form.emergency_contact_phone.trim() || undefined,
                reason_of_visit: form.reason_of_visit.trim() || undefined,
            });
            toast.success(`Converted to Patient (${res.data.patient.uhid})`);
            setConvertModal(null);
            setReloadSignal((n) => n + 1);
        } catch (err: any) {
            toast.error(err?.message || 'Conversion failed');
        } finally {
            setConverting(false);
        }
    };

    return (
        <>
            <V2ResourceGridPage
                resource="leads"
                title="Leads Pipeline (v2)"
                subtitle="Inquiry capture, inline updates, and 1-click conversion to Patients Master (opdesk_sakhi_clinic_leads)"
                exportFileName="opdesk-v2-leads"
                columns={LEAD_COLUMNS}
                reloadSignal={reloadSignal}
                defaultNewRow={{
                    source: 'Walk-in',
                    status: 'New Inquiry',
                }}
                renderCell={(col, row, displayVal) => {
                    if (col.key === 'id') {
                        const statusLower = String(row.status || '').toLowerCase();
                        if (statusLower === 'converted') {
                            return (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                    Converted
                                </span>
                            );
                        }
                        if (statusLower === 'rejected') {
                            return (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-bold">
                                    Rejected
                                </span>
                            );
                        }
                        return (
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    openConvertModal(row);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-bold"
                            >
                                <UserCheck size={11} />
                                Convert
                            </button>
                        );
                    }
                    return <span className="block min-h-[18px] truncate max-w-[220px]">{displayVal}</span>;
                }}
            />

            {convertModal && (
                <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
                    <form onSubmit={handleConvertSubmit} className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl p-5 space-y-3 max-h-[88vh] overflow-y-auto">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                            <div>
                                <h3 className="text-sm font-extrabold text-slate-900">Convert Lead to Patient</h3>
                                <p className="text-[11px] text-slate-500">
                                    Pre-filled from lead · Fields marked <span className="text-rose-600 font-bold">*</span> are required
                                </p>
                            </div>
                            <button type="button" onClick={() => setConvertModal(null)} className="text-slate-400 hover:text-slate-700">
                                <X size={16} />
                            </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <div>
                                <label className="block text-[11px] font-bold text-rose-600 uppercase mb-1">Patient Name *</label>
                                <input
                                    type="text"
                                    required
                                    value={form.name}
                                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                                    className="w-full px-3 py-1.5 text-xs border border-rose-300 rounded-xl bg-rose-50/40 focus:bg-white outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold text-rose-600 uppercase mb-1">Mobile (10 digits) *</label>
                                <input
                                    type="text"
                                    required
                                    maxLength={10}
                                    value={form.mobile}
                                    onChange={(e) => setForm((f) => ({ ...f, mobile: e.target.value }))}
                                    className="w-full px-3 py-1.5 text-xs border border-rose-300 rounded-xl bg-rose-50/40 focus:bg-white outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold text-rose-600 uppercase mb-1">Aadhaar (12 digits) *</label>
                                <input
                                    type="text"
                                    required
                                    maxLength={12}
                                    autoFocus
                                    value={form.aadhar}
                                    onChange={(e) => setForm((f) => ({ ...f, aadhar: e.target.value }))}
                                    placeholder="12-digit Aadhaar *"
                                    className="w-full px-3 py-1.5 text-xs border border-rose-300 rounded-xl bg-rose-50/40 focus:bg-white outline-none"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                            <div>
                                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Age (0–120)</label>
                                <input
                                    type="number"
                                    min={0}
                                    max={120}
                                    value={form.age}
                                    onChange={(e) => setForm((f) => ({ ...f, age: e.target.value }))}
                                    className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">DOB</label>
                                <input
                                    type="date"
                                    value={form.dob}
                                    onChange={(e) => setForm((f) => ({ ...f, dob: e.target.value }))}
                                    className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Gender</label>
                                <select
                                    value={form.gender}
                                    onChange={(e) => setForm((f) => ({ ...f, gender: e.target.value }))}
                                    className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                >
                                    <option value="">Select</option>
                                    <option value="Female">Female</option>
                                    <option value="Male">Male</option>
                                    <option value="Other">Other</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Blood Group</label>
                                <select
                                    value={form.blood_group}
                                    onChange={(e) => setForm((f) => ({ ...f, blood_group: e.target.value }))}
                                    className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                >
                                    <option value="">Select</option>
                                    {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((b) => (
                                        <option key={b} value={b}>{b}</option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <div>
                                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Marital Status</label>
                                <select
                                    value={form.marital_status}
                                    onChange={(e) => setForm((f) => ({ ...f, marital_status: e.target.value }))}
                                    className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                >
                                    <option value="">Select</option>
                                    <option value="Married">Married</option>
                                    <option value="Single">Single</option>
                                    <option value="Divorced">Divorced</option>
                                    <option value="Widowed">Widowed</option>
                                    <option value="Other">Other</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Email</label>
                                <input
                                    type="email"
                                    value={form.email}
                                    onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                                    placeholder="name@example.com"
                                    className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Area</label>
                                <input
                                    type="text"
                                    value={form.area}
                                    onChange={(e) => setForm((f) => ({ ...f, area: e.target.value }))}
                                    className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Kin Name</label>
                                <input
                                    type="text"
                                    value={form.emergency_contact_name}
                                    onChange={(e) => setForm((f) => ({ ...f, emergency_contact_name: e.target.value }))}
                                    className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Kin Contact (10 digits)</label>
                                <input
                                    type="text"
                                    maxLength={10}
                                    value={form.emergency_contact_phone}
                                    onChange={(e) => setForm((f) => ({ ...f, emergency_contact_phone: e.target.value }))}
                                    placeholder="10-digit Kin Contact"
                                    className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Street / Address</label>
                                <input
                                    type="text"
                                    value={form.street}
                                    onChange={(e) => setForm((f) => ({ ...f, street: e.target.value }))}
                                    className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">Reason Of Visit</label>
                                <input
                                    type="text"
                                    value={form.reason_of_visit}
                                    onChange={(e) => setForm((f) => ({ ...f, reason_of_visit: e.target.value }))}
                                    className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                />
                            </div>
                        </div>

                        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
                            <button
                                type="button"
                                onClick={() => setConvertModal(null)}
                                className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                disabled={savingDraft || converting}
                                onClick={handleSaveLeadDetails}
                                className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white text-xs font-bold"
                            >
                                {savingDraft ? 'Saving...' : 'Save Lead Details'}
                            </button>
                            <button
                                type="submit"
                                disabled={converting || savingDraft}
                                className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold"
                            >
                                {converting ? 'Converting...' : 'Create Patient & Mark Converted'}
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </>
    );
};

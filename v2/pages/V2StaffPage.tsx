import React, { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { KeyRound, UserPlus, X } from 'lucide-react';
import { apiV2 } from '../../lib/api-v2';
import { ExcelGrid, GridColumn } from '../components/ExcelGrid';

const STAFF_ROLES = ['Doctor', 'Nurse', 'Front Desk', 'Receptionist', 'CRO', 'Cashier', 'Admin'];

export const V2StaffPage: React.FC = () => {
    const [rows, setRows] = useState<Record<string, any>[]>([]);
    const [clinics, setClinics] = useState<Array<{ id: string; name: string; branch_code?: string }>>([]);
    const [loading, setLoading] = useState(false);
    const [search, setSearch] = useState('');
    const [filterClinicId, setFilterClinicId] = useState('');
    const [filterRole, setFilterRole] = useState('');
    const [addOpen, setAddOpen] = useState(false);
    const [savingNew, setSavingNew] = useState(false);
    const [resetModal, setResetModal] = useState<{ id: string; name: string; email: string } | null>(null);
    const [newPassword, setNewPassword] = useState('');

    const currentUser = useMemo(() => {
        try {
            const raw = localStorage.getItem('user');
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    }, []);
    const isOrgAdmin = Boolean(currentUser?.is_org_admin);

    const [form, setForm] = useState({
        first_name: '',
        last_name: '',
        email: '',
        password: '',
        phone_number: '',
        role: 'Doctor',
        specialization: '',
        department: '',
        clinic_id: currentUser?.clinic_id || '',
    });

    const loadStaff = useCallback(async () => {
        try {
            setLoading(true);
            const res = await apiV2.listStaff({
                clinic_id: filterClinicId || undefined,
                role: filterRole || undefined,
                search: search || undefined,
            });
            setRows(res.data || []);
            setClinics(res.clinics || []);
            if (!form.clinic_id && (res.clinics || []).length > 0) {
                setForm((f) => ({ ...f, clinic_id: res.clinics[0].id }));
            }
        } catch (err: any) {
            toast.error(err?.message || 'Failed to load staff');
        } finally {
            setLoading(false);
        }
    }, [filterClinicId, filterRole, search]);

    useEffect(() => {
        const timer = setTimeout(() => {
            loadStaff();
        }, 250);
        return () => clearTimeout(timer);
    }, [loadStaff]);

    const columns = useMemo<GridColumn[]>(() => {
        const clinicOptions = clinics.map((c) => ({
            value: c.id,
            label: c.branch_code ? `${c.name} (${c.branch_code})` : c.name,
        }));
        return [
            { key: 'first_name', label: 'First Name', width: '140px', required: true },
            { key: 'last_name', label: 'Last Name', width: '130px' },
            { key: 'email', label: 'Email', width: '210px', readOnly: true },
            { key: 'phone_number', label: 'Phone', width: '120px', maxLength: 10, exactDigits: 10 },
            { key: 'role', label: 'Role', type: 'select', options: STAFF_ROLES, width: '130px' },
            { key: 'specialization', label: 'Specialization', width: '160px' },
            { key: 'department', label: 'Department', width: '140px' },
            {
                key: isOrgAdmin ? 'clinic_id' : 'branch_name',
                label: 'Branch',
                type: isOrgAdmin ? 'select' : 'text',
                selectOptions: isOrgAdmin ? clinicOptions : undefined,
                readOnly: !isOrgAdmin,
                width: '180px',
            },
            { key: 'is_active', label: 'Active', type: 'boolean', width: '80px' },
            { key: 'id', label: 'Password', width: '110px', readOnly: true },
        ];
    }, [clinics, isOrgAdmin]);

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form.first_name.trim() || !form.email.trim() || form.password.length < 6) {
            toast.error('First Name, valid Email, and Password (min 6 chars) are required.');
            return;
        }
        try {
            setSavingNew(true);
            await apiV2.createStaff({
                first_name: form.first_name.trim(),
                last_name: form.last_name.trim() || undefined,
                email: form.email.trim(),
                password: form.password,
                phone_number: form.phone_number.trim() || undefined,
                role: form.role,
                specialization: form.specialization.trim() || undefined,
                department: form.department.trim() || undefined,
                clinic_id: form.clinic_id || undefined,
            });
            toast.success(`Added ${form.role}: ${form.first_name}`);
            setForm((f) => ({
                ...f,
                first_name: '',
                last_name: '',
                email: '',
                password: '',
                phone_number: '',
                specialization: '',
                department: '',
            }));
            setAddOpen(false);
            loadStaff();
        } catch (err: any) {
            toast.error(err?.message || 'Failed to create staff user');
        } finally {
            setSavingNew(false);
        }
    };

    const handleUpdateCell = async (rowId: string, key: string, value: any) => {
        const res = await apiV2.updateStaff(rowId, { [key]: value });
        setRows((prev) => prev.map((r) => (r.id === rowId ? { ...r, ...res.data } : r)));
        toast.success('Updated');
    };

    const handleResetPassword = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!resetModal) return;
        if (newPassword.length < 6) {
            toast.error('Password must be at least 6 characters.');
            return;
        }
        try {
            await apiV2.updateStaff(resetModal.id, { password: newPassword });
            toast.success(`Password updated for ${resetModal.email}`);
            setResetModal(null);
            setNewPassword('');
        } catch (err: any) {
            toast.error(err?.message || 'Failed to reset password');
        }
    };

    return (
        <>
            <ExcelGrid
                title="Team & Staff Management (v2)"
                subtitle="Manage Doctors, Nurses, Front Desk, Cashiers & Clinic Admins (opdesk_sakhi_clinic_users)"
                exportFileName="opdesk-v2-staff"
                columns={columns}
                rows={rows}
                loading={loading}
                searchValue={search}
                onSearchChange={setSearch}
                onRefresh={loadStaff}
                onUpdateCell={handleUpdateCell}
                renderCell={(col, row, displayVal) => {
                    if (col.key === 'id') {
                        return (
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setResetModal({
                                        id: row.id,
                                        name: [row.first_name, row.last_name].filter(Boolean).join(' '),
                                        email: row.email,
                                    });
                                    setNewPassword('');
                                }}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-[11px] font-semibold text-slate-700"
                            >
                                <KeyRound size={11} /> Reset
                            </button>
                        );
                    }
                    if (col.key === 'clinic_id') {
                        const c = clinics.find((cl) => cl.id === row.clinic_id);
                        return <span className="text-xs">{c ? (c.branch_code ? `${c.name} (${c.branch_code})` : c.name) : displayVal}</span>;
                    }
                    return <span className="block min-h-[18px] truncate max-w-[220px]">{displayVal}</span>;
                }}
                extraHeader={
                    <div className="bg-white rounded-2xl border border-slate-200 p-3 space-y-3 shadow-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                                {isOrgAdmin && clinics.length > 1 && (
                                    <select
                                        value={filterClinicId}
                                        onChange={(e) => setFilterClinicId(e.target.value)}
                                        className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                    >
                                        <option value="">All Branches</option>
                                        {clinics.map((c) => (
                                            <option key={c.id} value={c.id}>
                                                {c.branch_code ? `${c.name} (${c.branch_code})` : c.name}
                                            </option>
                                        ))}
                                    </select>
                                )}

                                <select
                                    value={filterRole}
                                    onChange={(e) => setFilterRole(e.target.value)}
                                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                >
                                    <option value="">All Roles</option>
                                    {STAFF_ROLES.map((r) => (
                                        <option key={r} value={r}>{r}</option>
                                    ))}
                                </select>
                            </div>

                            <button
                                type="button"
                                onClick={() => setAddOpen((v) => !v)}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
                            >
                                {addOpen ? <X size={13} /> : <UserPlus size={13} />}
                                {addOpen ? 'Close Form' : 'Add Staff / Doctor'}
                            </button>
                        </div>

                        {addOpen && (
                            <form onSubmit={handleCreate} className="border-t border-slate-100 pt-3 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
                                <input
                                    type="text"
                                    required
                                    placeholder="First Name *"
                                    value={form.first_name}
                                    onChange={(e) => setForm((f) => ({ ...f, first_name: e.target.value }))}
                                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                />
                                <input
                                    type="text"
                                    placeholder="Last Name"
                                    value={form.last_name}
                                    onChange={(e) => setForm((f) => ({ ...f, last_name: e.target.value }))}
                                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                />
                                <input
                                    type="email"
                                    required
                                    placeholder="Login Email *"
                                    value={form.email}
                                    onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                />
                                <input
                                    type="password"
                                    required
                                    minLength={6}
                                    placeholder="Password (min 6 chars) *"
                                    value={form.password}
                                    onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                />
                                <input
                                    type="text"
                                    maxLength={10}
                                    placeholder="10-digit Phone"
                                    value={form.phone_number}
                                    onChange={(e) => setForm((f) => ({ ...f, phone_number: e.target.value }))}
                                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                />
                                <select
                                    value={form.role}
                                    onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}
                                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                >
                                    {STAFF_ROLES.map((r) => (
                                        <option key={r} value={r}>{r}</option>
                                    ))}
                                </select>
                                <input
                                    type="text"
                                    placeholder="Specialization (e.g. IVF)"
                                    value={form.specialization}
                                    onChange={(e) => setForm((f) => ({ ...f, specialization: e.target.value }))}
                                    className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                />
                                {isOrgAdmin ? (
                                    <select
                                        value={form.clinic_id}
                                        onChange={(e) => setForm((f) => ({ ...f, clinic_id: e.target.value }))}
                                        className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                    >
                                        {clinics.map((c) => (
                                            <option key={c.id} value={c.id}>
                                                {c.branch_code ? `${c.name} (${c.branch_code})` : c.name}
                                            </option>
                                        ))}
                                    </select>
                                ) : (
                                    <input
                                        type="text"
                                        placeholder="Department"
                                        value={form.department}
                                        onChange={(e) => setForm((f) => ({ ...f, department: e.target.value }))}
                                        className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                                    />
                                )}
                                <div className="sm:col-span-2 md:col-span-4 flex justify-end">
                                    <button
                                        type="submit"
                                        disabled={savingNew}
                                        className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold"
                                    >
                                        {savingNew ? 'Creating...' : `Create ${form.role}`}
                                    </button>
                                </div>
                            </form>
                        )}
                    </div>
                }
            />

            {resetModal && (
                <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
                    <form onSubmit={handleResetPassword} className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-sm p-5 space-y-3">
                        <div className="flex items-center justify-between">
                            <h3 className="text-sm font-extrabold text-slate-900">Reset Password</h3>
                            <button type="button" onClick={() => setResetModal(null)} className="text-slate-400 hover:text-slate-700">
                                <X size={16} />
                            </button>
                        </div>
                        <p className="text-xs text-slate-600">
                            Set a new password for <b>{resetModal.name}</b> ({resetModal.email})
                        </p>
                        <input
                            type="password"
                            required
                            minLength={6}
                            autoFocus
                            placeholder="New password (min 6 chars)"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                        />
                        <div className="flex justify-end gap-2">
                            <button type="button" onClick={() => setResetModal(null)} className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold">
                                Cancel
                            </button>
                            <button type="submit" className="px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold">
                                Save Password
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </>
    );
};

import React, { useCallback, useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import toast from 'react-hot-toast';
import { Download, RefreshCw } from 'lucide-react';
import { apiV2 } from '../../lib/api-v2';

const formatInr = (val: number) =>
    `₹${Number(val || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function exportTableXlsx(filename: string, rows: Record<string, any>[]) {
    if (!rows || rows.length === 0) {
        toast.error('No rows to export');
        return;
    }
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Summary');
    XLSX.writeFile(wb, `${filename}.xlsx`);
    toast.success(`Exported ${rows.length} rows`);
}

const KpiCard: React.FC<{ label: string; value: string | number; sub?: string; tone?: 'default' | 'emerald' | 'rose' | 'amber' }> = ({
    label,
    value,
    sub,
    tone = 'default',
}) => {
    const toneClass =
        tone === 'emerald'
            ? 'text-emerald-600'
            : tone === 'rose'
                ? 'text-rose-600'
                : tone === 'amber'
                    ? 'text-amber-600'
                    : 'text-slate-900';
    return (
        <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3.5 shadow-xs">
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">{label}</p>
            <p className={`text-xl font-black mt-0.5 ${toneClass}`}>{value}</p>
            {sub && <p className="text-[11px] text-slate-500 mt-0.5">{sub}</p>}
        </div>
    );
};

export const V2DashboardPage: React.FC = () => {
    const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
    const [clinicId, setClinicId] = useState('');
    const [loading, setLoading] = useState(false);
    const [data, setData] = useState<{
        role: 'admin' | 'doctor' | 'nurse' | 'cashier' | 'front_desk';
        period: { today: string; month: string; from: string; to: string };
        clinics: Array<{ id: string; name: string; branch_code?: string }>;
        kpis: Record<string, any>;
        slices: Record<string, any>;
    } | null>(null);

    const loadSummary = useCallback(async () => {
        try {
            setLoading(true);
            const res = await apiV2.getDashboardSummary({
                month,
                clinic_id: clinicId || undefined,
            });
            setData(res);
        } catch (err: any) {
            toast.error(err?.message || 'Failed to load dashboard');
        } finally {
            setLoading(false);
        }
    }, [month, clinicId]);

    useEffect(() => {
        loadSummary();
    }, [loadSummary]);

    const role = data?.role;
    const kpis = data?.kpis || {};
    const slices = data?.slices || {};
    const clinics = data?.clinics || [];

    const roleTitle: Record<string, string> = {
        admin: 'Executive & Branch Dashboard (v2)',
        doctor: 'Doctor Consultation Dashboard (v2)',
        nurse: 'Nursing & OP Arrivals Dashboard (v2)',
        front_desk: 'Front Desk Operations Dashboard (v2)',
        cashier: 'Cashier Drawer Dashboard (v2)',
    };

    return (
        <div className="space-y-4">
            {/* Header & Filters */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
                <div>
                    <h1 className="text-lg font-extrabold text-slate-900">
                        {role ? roleTitle[role] : 'Dashboard (v2)'}
                    </h1>
                    <p className="text-xs text-slate-500 mt-0.5">
                        Role-scoped live summary ({data?.period?.from || month} to {data?.period?.to || month})
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {role === 'admin' && clinics.length > 1 && (
                        <select
                            value={clinicId}
                            onChange={(e) => setClinicId(e.target.value)}
                            className="px-3 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                        >
                            <option value="">All Branches</option>
                            {clinics.map((c) => (
                                <option key={c.id} value={c.id}>
                                    {c.name} {c.branch_code ? `(${c.branch_code})` : ''}
                                </option>
                            ))}
                        </select>
                    )}

                    <input
                        type="month"
                        value={month}
                        onChange={(e) => setMonth(e.target.value)}
                        className="px-3 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                    />

                    <button
                        type="button"
                        disabled={loading}
                        onClick={loadSummary}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                    >
                        <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                        Refresh
                    </button>
                </div>
            </div>

            {!data && loading && (
                <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
                    Loading dashboard...
                </div>
            )}

            {/* ADMIN VIEW */}
            {role === 'admin' && (
                <>
                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                        <KpiCard label="Collections (Today)" value={formatInr(kpis.collectionsToday)} sub={`MTD: ${formatInr(kpis.collectionsMtd)}`} tone="emerald" />
                        <KpiCard label="Pending Dues" value={formatInr(kpis.pendingDues)} tone="rose" />
                        <KpiCard label="Expenses (Today)" value={formatInr(kpis.expensesToday)} sub={`MTD: ${formatInr(kpis.expensesMtd)}`} tone="amber" />
                        <KpiCard label="Net Cash (Today)" value={formatInr(kpis.netCashToday)} sub={`MTD: ${formatInr(kpis.netCashMtd)}`} tone={Number(kpis.netCashMtd) >= 0 ? 'emerald' : 'rose'} />
                        <KpiCard label="OP Visits (Today)" value={kpis.opVisitsToday ?? 0} sub={`MTD: ${kpis.opVisitsMtd ?? 0}`} />
                        <KpiCard label="New Patients (Today)" value={kpis.newPatientsToday ?? 0} sub={`MTD: ${kpis.newPatientsMtd ?? 0}`} />
                    </div>

                    {/* Branch Comparison */}
                    <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                        <div className="flex items-center justify-between">
                            <h2 className="text-sm font-extrabold text-slate-900">Branch Comparison</h2>
                            <button
                                type="button"
                                onClick={() => exportTableXlsx(`opdesk-v2-branch-comparison-${month}`, slices.branchComparison || [])}
                                className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                                <Download size={12} /> Export .xlsx
                            </button>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-xs text-left border-collapse">
                                <thead>
                                    <tr className="border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                                        <th className="py-2 pr-3">Branch</th>
                                        <th className="py-2 px-3">Collections</th>
                                        <th className="py-2 px-3">Pending Dues</th>
                                        <th className="py-2 px-3">Expenses</th>
                                        <th className="py-2 px-3">Net Cash</th>
                                        <th className="py-2 px-3">OP Visits</th>
                                        <th className="py-2 pl-3">New Patients</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {(slices.branchComparison || []).map((b: any) => (
                                        <tr key={b.clinic_id} className="hover:bg-slate-50">
                                            <td className="py-2 pr-3 font-semibold text-slate-900">{b.clinic_name}</td>
                                            <td className="py-2 px-3 text-emerald-700 font-semibold">{formatInr(b.collections)}</td>
                                            <td className="py-2 px-3 text-rose-600 font-semibold">{formatInr(b.pending_dues)}</td>
                                            <td className="py-2 px-3 text-amber-700">{formatInr(b.expenses)}</td>
                                            <td className="py-2 px-3 font-bold text-slate-900">{formatInr(b.net_cash)}</td>
                                            <td className="py-2 px-3">{b.op_visits}</td>
                                            <td className="py-2 pl-3">{b.new_patients}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Doctor Summary + Expenses Breakdown */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                            <div className="flex items-center justify-between">
                                <h2 className="text-sm font-extrabold text-slate-900">Doctor-Wise Revenue & OP Volume</h2>
                                <button
                                    type="button"
                                    onClick={() => exportTableXlsx(`opdesk-v2-doctor-summary-${month}`, slices.doctorSummary || [])}
                                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                                >
                                    <Download size={12} /> Export .xlsx
                                </button>
                            </div>
                            <div className="overflow-x-auto">
                                <table className="w-full text-xs text-left border-collapse">
                                    <thead>
                                        <tr className="border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                                            <th className="py-2 pr-3">Doctor</th>
                                            <th className="py-2 px-3">OP Visits</th>
                                            <th className="py-2 px-3">Completed</th>
                                            <th className="py-2 pl-3">Billed Revenue</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {(slices.doctorSummary || []).map((d: any, idx: number) => (
                                            <tr key={idx} className="hover:bg-slate-50">
                                                <td className="py-2 pr-3 font-semibold text-slate-900">{d.doctor_name}</td>
                                                <td className="py-2 px-3">{d.op_visits}</td>
                                                <td className="py-2 px-3">{d.completed}</td>
                                                <td className="py-2 pl-3 font-semibold text-emerald-700">{formatInr(d.revenue)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                            <div className="flex items-center justify-between">
                                <h2 className="text-sm font-extrabold text-slate-900">Expenses Breakdown & Daily Trend</h2>
                                <button
                                    type="button"
                                    onClick={() => exportTableXlsx(`opdesk-v2-expenses-trend-${month}`, slices.expensesTrend || [])}
                                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                                >
                                    <Download size={12} /> Export .xlsx
                                </button>
                            </div>
                            <div className="grid grid-cols-2 gap-3 text-xs">
                                <div>
                                    <p className="text-[11px] font-bold text-slate-400 uppercase mb-1.5">By Fee Type</p>
                                    <div className="space-y-1">
                                        {(slices.expenseBreakdown?.byFeeType || []).slice(0, 6).map((r: any) => (
                                            <div key={r.name} className="flex justify-between">
                                                <span className="text-slate-700 truncate">{r.name}</span>
                                                <span className="font-semibold">{formatInr(r.amount)}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                                <div>
                                    <p className="text-[11px] font-bold text-slate-400 uppercase mb-1.5">Top Vendors</p>
                                    <div className="space-y-1">
                                        {(slices.expenseBreakdown?.byVendor || []).slice(0, 6).map((r: any) => (
                                            <div key={r.name} className="flex justify-between">
                                                <span className="text-slate-700 truncate">{r.name}</span>
                                                <span className="font-semibold">{formatInr(r.amount)}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </>
            )}

            {/* DOCTOR VIEW */}
            {role === 'doctor' && (
                <>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        <KpiCard label="My OP Visits (Today)" value={kpis.opVisitsToday ?? 0} />
                        <KpiCard label="Completed (Today)" value={kpis.completedToday ?? 0} tone="emerald" />
                        <KpiCard label="Waiting / Active" value={kpis.pendingToday ?? 0} tone="amber" />
                        <KpiCard label="My OP Volume (Month)" value={kpis.opVisitsMtd ?? 0} />
                    </div>

                    {slices.onLeaveToday && (
                        <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                            Leave marked for today{slices.leaveReason ? `: ${slices.leaveReason}` : '.'}
                        </div>
                    )}

                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                            <div className="flex items-center justify-between">
                                <h2 className="text-sm font-extrabold text-slate-900">Today's OP Visits</h2>
                                <button
                                    type="button"
                                    onClick={() => exportTableXlsx(`opdesk-v2-doctor-visits-${data?.period?.today}`, slices.todayVisits || [])}
                                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                                >
                                    <Download size={12} /> Export .xlsx
                                </button>
                            </div>
                            <div className="overflow-x-auto">
                                <table className="w-full text-xs text-left border-collapse">
                                    <thead>
                                        <tr className="border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                                            <th className="py-2 pr-3">Token</th>
                                            <th className="py-2 px-3">Time</th>
                                            <th className="py-2 px-3">Patient</th>
                                            <th className="py-2 px-3">Type</th>
                                            <th className="py-2 px-3">Status</th>
                                            <th className="py-2 pl-3">Reason</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {(slices.todayVisits || []).map((v: any) => (
                                            <tr key={v.id} className="hover:bg-slate-50">
                                                <td className="py-2 pr-3 font-bold">{v.token_number ?? '—'}</td>
                                                <td className="py-2 px-3 font-mono">{v.time}</td>
                                                <td className="py-2 px-3 font-semibold">{v.patient_name}</td>
                                                <td className="py-2 px-3">{v.type}</td>
                                                <td className="py-2 px-3">{v.status}</td>
                                                <td className="py-2 pl-3 text-slate-500">{v.visit_reason}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
                            <h2 className="text-sm font-extrabold text-slate-900">Today's Active Shifts</h2>
                            {(slices.activeShifts || []).length === 0 ? (
                                <p className="text-xs text-slate-500">No active shifts scheduled today.</p>
                            ) : (
                                (slices.activeShifts || []).map((s: any) => (
                                    <div key={s.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                                        <div className="font-bold text-slate-900">{s.session_name}</div>
                                        <div className="text-slate-600">
                                            {String(s.start_time).slice(0, 5)} – {String(s.end_time).slice(0, 5)}
                                            {s.room_number ? ` · Room ${s.room_number}` : ''}
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                </>
            )}

            {/* NURSE VIEW */}
            {role === 'nurse' && (
                <>
                    <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                        <KpiCard label="OP Visits (Today)" value={kpis.opVisitsToday ?? 0} />
                        <KpiCard label="Checked-In" value={kpis.checkedInToday ?? 0} tone="amber" />
                        <KpiCard label="In Consultation" value={kpis.inConsultationToday ?? 0} />
                        <KpiCard label="Completed" value={kpis.completedToday ?? 0} tone="emerald" />
                        <KpiCard label="New Patients (Today)" value={kpis.newPatientsToday ?? 0} />
                    </div>

                    <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                        <div className="flex items-center justify-between">
                            <h2 className="text-sm font-extrabold text-slate-900">Today's Patient Arrivals</h2>
                            <button
                                type="button"
                                onClick={() => exportTableXlsx(`opdesk-v2-arrivals-${data?.period?.today}`, slices.arrivals || [])}
                                className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                                <Download size={12} /> Export .xlsx
                            </button>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-xs text-left border-collapse">
                                <thead>
                                    <tr className="border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                                        <th className="py-2 pr-3">Token</th>
                                        <th className="py-2 px-3">Time</th>
                                        <th className="py-2 px-3">Patient</th>
                                        <th className="py-2 px-3">Doctor</th>
                                        <th className="py-2 px-3">Type</th>
                                        <th className="py-2 pl-3">Status</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {(slices.arrivals || []).map((v: any) => (
                                        <tr key={v.id} className="hover:bg-slate-50">
                                            <td className="py-2 pr-3 font-bold">{v.token_number ?? '—'}</td>
                                            <td className="py-2 px-3 font-mono">{v.time}</td>
                                            <td className="py-2 px-3 font-semibold">{v.patient_name}</td>
                                            <td className="py-2 px-3">{v.doctor_name}</td>
                                            <td className="py-2 px-3">{v.type}</td>
                                            <td className="py-2 pl-3">{v.status}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </>
            )}

            {/* FRONT DESK VIEW */}
            {role === 'front_desk' && (
                <>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                        <KpiCard label="OP Visits (Today)" value={kpis.opVisitsToday ?? 0} />
                        <KpiCard label="New Patients (Today)" value={kpis.newPatientsToday ?? 0} tone="emerald" />
                        <KpiCard label="Pending Dues" value={formatInr(kpis.pendingDuesTotal)} tone="rose" />
                        <KpiCard label="Unpaid / Partial Bills" value={kpis.pendingDuesCount ?? 0} tone="amber" />
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                            <div className="flex items-center justify-between">
                                <h2 className="text-sm font-extrabold text-slate-900">Today's Appointments by Doctor</h2>
                                <button
                                    type="button"
                                    onClick={() => exportTableXlsx(`opdesk-v2-fd-doctors-${data?.period?.today}`, slices.appointmentsByDoctor || [])}
                                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                                >
                                    <Download size={12} /> Export .xlsx
                                </button>
                            </div>
                            <table className="w-full text-xs text-left border-collapse">
                                <thead>
                                    <tr className="border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                                        <th className="py-2 pr-3">Doctor</th>
                                        <th className="py-2 px-3">Total</th>
                                        <th className="py-2 px-3">Scheduled</th>
                                        <th className="py-2 px-3">Checked-In</th>
                                        <th className="py-2 pl-3">Completed</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {(slices.appointmentsByDoctor || []).map((d: any) => (
                                        <tr key={d.doctor_name} className="hover:bg-slate-50">
                                            <td className="py-2 pr-3 font-semibold">{d.doctor_name}</td>
                                            <td className="py-2 px-3 font-bold">{d.total}</td>
                                            <td className="py-2 px-3">{d.scheduled}</td>
                                            <td className="py-2 px-3 text-amber-700">{d.checkedIn}</td>
                                            <td className="py-2 pl-3 text-emerald-700">{d.completed}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                            <div className="flex items-center justify-between">
                                <h2 className="text-sm font-extrabold text-slate-900">Pending Patient Dues</h2>
                                <button
                                    type="button"
                                    onClick={() => exportTableXlsx(`opdesk-v2-pending-dues-${data?.period?.today}`, slices.pendingDues || [])}
                                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                                >
                                    <Download size={12} /> Export .xlsx
                                </button>
                            </div>
                            <table className="w-full text-xs text-left border-collapse">
                                <thead>
                                    <tr className="border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                                        <th className="py-2 pr-3">Invoice</th>
                                        <th className="py-2 px-3">Patient</th>
                                        <th className="py-2 px-3">Service</th>
                                        <th className="py-2 pl-3">Balance</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {(slices.pendingDues || []).slice(0, 15).map((b: any) => (
                                        <tr key={b.id} className="hover:bg-slate-50">
                                            <td className="py-2 pr-3 font-mono">{b.invoice_number}</td>
                                            <td className="py-2 px-3 font-semibold">{b.patient_name}</td>
                                            <td className="py-2 px-3">{b.service_name}</td>
                                            <td className="py-2 pl-3 font-bold text-rose-600">{formatInr(b.balance)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </>
            )}

            {/* CASHIER VIEW (also available on /v2/cashbook) */}
            {role === 'cashier' && (
                <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                    <KpiCard label="Collections (Today)" value={formatInr(kpis.collectionsToday)} tone="emerald" />
                    <KpiCard label="Cash Out (Today)" value={formatInr(kpis.cashOutToday)} tone="rose" />
                    <KpiCard label="Net Cash in Drawer" value={formatInr(kpis.netCashInDrawer)} tone={Number(kpis.netCashInDrawer) >= 0 ? 'emerald' : 'rose'} />
                    <KpiCard label="Pending Dues" value={formatInr(kpis.pendingDuesTotal)} tone="amber" />
                    <KpiCard label="Pending Payables" value={formatInr(kpis.pendingPayablesTotal)} tone="rose" />
                </div>
            )}
        </div>
    );
};

import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, Download, RefreshCw, Stethoscope } from 'lucide-react';
import * as XLSX from 'xlsx';
import toast from 'react-hot-toast';
import { billingApi, BillingDoctor, RevenueSummaryData } from '../services/billingApi';

interface BillingRevenuePanelProps {
    scope: 'org' | 'branch';
    month: string;
    onMonthChange: (month: string) => void;
    doctorId: string;
    onDoctorChange: (doctorId: string) => void;
    doctors: BillingDoctor[];
}

export const BillingRevenuePanel: React.FC<BillingRevenuePanelProps> = ({
    scope,
    month,
    onMonthChange,
    doctorId,
    onDoctorChange,
    doctors,
}) => {
    const [subView, setSubView] = useState<'daily' | 'doctor'>('daily');
    const [data, setData] = useState<RevenueSummaryData | null>(null);
    const [loading, setLoading] = useState(false);

    const loadSummary = useCallback(async () => {
        setLoading(true);
        try {
            const res = await billingApi.getRevenueSummary({
                scope,
                month,
                doctor_id: doctorId !== 'all' ? doctorId : undefined,
            });
            if (res.success && res.data) {
                setData(res.data);
            } else {
                toast.error(res.error || 'Failed to load revenue summary');
            }
        } catch (err: any) {
            toast.error(err?.message || 'Failed to load revenue summary');
        } finally {
            setLoading(false);
        }
    }, [scope, month, doctorId]);

    useEffect(() => {
        loadSummary();
    }, [loadSummary]);

    const fmt = (n: number) =>
        `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const handleExport = () => {
        if (!data) return;
        const wb = XLSX.utils.book_new();
        const dailySheet = XLSX.utils.json_to_sheet(
            data.daily.map((d) => ({
                Date: d.date,
                Bills: d.bill_count,
                Billed: d.billed,
                Payments: d.payment_count,
                Collected: d.collected,
                Cash: d.by_mode.cash,
                UPI: d.by_mode.upi,
                Card: d.by_mode.card,
                Bank: d.by_mode.bank_transfer,
                Insurance: d.by_mode.insurance,
                Unspecified: d.by_mode.unspecified,
                Refunded: d.refunded,
                'Net Collected': d.net_collected,
            })),
        );
        const doctorSheet = XLSX.utils.json_to_sheet(
            data.by_doctor.map((d) => ({
                Doctor: d.doctor_name,
                Specialization: d.specialization || '',
                Bills: d.bill_count,
                Billed: d.billed,
                Receipts: d.payment_count,
                Collected: d.collected,
                Refunded: d.refunded,
                'Net Collected': d.net_collected,
                'Pending Due': d.due,
                'Pending Bills': d.pending_count,
            })),
        );
        XLSX.utils.book_append_sheet(wb, dailySheet, 'Daily Revenue');
        XLSX.utils.book_append_sheet(wb, doctorSheet, 'Doctor Revenue');
        XLSX.writeFile(wb, `revenue-report-${month || 'all'}.xlsx`);
    };

    const totals = data?.totals || {
        billed: 0,
        collected: 0,
        refunded: 0,
        net_collected: 0,
        due: 0,
        bill_count: 0,
        payment_count: 0,
        pending_count: 0,
    };

    return (
        <div className="space-y-4 w-full">
            {/* Filters */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1 text-xs font-semibold">
                    <button
                        type="button"
                        onClick={() => setSubView('daily')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                            subView === 'daily' ? 'bg-[#0D0E10] text-white' : 'text-slate-600 hover:bg-slate-50'
                        }`}
                    >
                        <Calendar className="w-3.5 h-3.5" /> Daily Revenue
                    </button>
                    <button
                        type="button"
                        onClick={() => setSubView('doctor')}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                            subView === 'doctor' ? 'bg-[#0D0E10] text-white' : 'text-slate-600 hover:bg-slate-50'
                        }`}
                    >
                        <Stethoscope className="w-3.5 h-3.5" /> Doctor Revenue
                    </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <select
                        value={doctorId}
                        onChange={(e) => onDoctorChange(e.target.value)}
                        className="text-xs border border-slate-200 rounded-lg px-3 py-1.5 bg-white text-slate-700"
                    >
                        <option value="all">All Doctors</option>
                        <option value="unassigned">Unassigned / General</option>
                        {doctors.map((d) => (
                            <option key={d.id} value={d.id}>
                                {d.name}
                            </option>
                        ))}
                    </select>
                    <input
                        type="month"
                        value={month === 'all' ? '' : month}
                        onChange={(e) => onMonthChange(e.target.value || 'all')}
                        className="text-xs border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white text-slate-700"
                    />
                    <button
                        type="button"
                        onClick={() => onMonthChange(month === 'all' ? new Date().toISOString().slice(0, 7) : 'all')}
                        className={`text-xs font-medium px-2.5 py-1.5 rounded-lg border cursor-pointer ${
                            month === 'all' ? 'bg-neutral-900 text-white border-neutral-900' : 'bg-white text-slate-600 border-slate-200'
                        }`}
                    >
                        All Months
                    </button>
                    <button
                        type="button"
                        onClick={loadSummary}
                        className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                    >
                        <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
                    </button>
                    <button
                        type="button"
                        onClick={handleExport}
                        disabled={!data}
                        className="inline-flex items-center gap-1 text-xs font-medium px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-40 cursor-pointer"
                    >
                        <Download className="w-3.5 h-3.5" /> Export
                    </button>
                </div>
            </div>

            {/* Summary KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-white rounded-2xl border border-[rgba(13,14,16,0.05)] p-4">
                    <p className="text-xs text-[#8B929A] font-medium">Total Billed</p>
                    <p className="font-display text-xl sm:text-2xl font-bold text-[#0D0E10] mt-1">{fmt(totals.billed)}</p>
                    <p className="text-[11px] text-slate-500 mt-1">{totals.bill_count} bill(s)</p>
                </div>
                <div className="bg-emerald-50/70 rounded-2xl border border-emerald-200/70 p-4">
                    <p className="text-xs text-emerald-700 font-medium">Net Collected</p>
                    <p className="font-display text-xl sm:text-2xl font-bold text-emerald-800 mt-1">{fmt(totals.net_collected)}</p>
                    <p className="text-[11px] text-emerald-700/80 mt-1">{totals.payment_count} receipt(s)</p>
                </div>
                <div className="bg-amber-50/70 rounded-2xl border border-amber-200/70 p-4">
                    <p className="text-xs text-amber-800 font-medium">Pending Due</p>
                    <p className="font-display text-xl sm:text-2xl font-bold text-amber-900 mt-1">{fmt(totals.due)}</p>
                    <p className="text-[11px] text-amber-700 mt-1">{totals.pending_count} unpaid/partial bill(s)</p>
                </div>
                <div className="bg-rose-50/60 rounded-2xl border border-rose-200/70 p-4">
                    <p className="text-xs text-rose-700 font-medium">Refunded</p>
                    <p className="font-display text-xl sm:text-2xl font-bold text-rose-800 mt-1">{fmt(totals.refunded)}</p>
                    <p className="text-[11px] text-rose-600/80 mt-1">Total collected: {fmt(totals.collected)}</p>
                </div>
            </div>

            {loading ? (
                <div className="bg-white rounded-2xl border border-slate-100 p-8 text-center text-sm text-slate-400">
                    Calculating revenue report...
                </div>
            ) : subView === 'daily' ? (
                !data?.daily.length ? (
                    <div className="bg-white rounded-2xl border border-slate-100 p-8 text-center text-sm text-slate-400">
                        No billing or payment activity found for this period.
                    </div>
                ) : (
                    <>
                        {/* Mobile cards */}
                        <div className="md:hidden space-y-2.5">
                            {data.daily.map((row) => (
                                <div key={row.date} className="bg-white rounded-2xl border border-slate-200/70 p-3.5 space-y-2 text-xs">
                                    <div className="flex items-center justify-between">
                                        <span className="font-bold text-[#0D0E10]">
                                            {row.date !== 'Unknown' ? new Date(`${row.date}T00:00:00`).toLocaleDateString('en-IN') : 'Unknown'}
                                        </span>
                                        <span className="font-display font-bold text-emerald-700">{fmt(row.net_collected)}</span>
                                    </div>
                                    <div className="grid grid-cols-2 gap-1 text-[11px] text-slate-600 pt-1.5 border-t border-slate-100">
                                        <span>Billed: <strong>{fmt(row.billed)}</strong></span>
                                        <span>Collected: <strong>{fmt(row.collected)}</strong></span>
                                        <span>Cash: {fmt(row.by_mode.cash)}</span>
                                        <span>UPI: {fmt(row.by_mode.upi)}</span>
                                        <span>Card: {fmt(row.by_mode.card)}</span>
                                        <span>Refunds: <strong className="text-rose-600">{fmt(row.refunded)}</strong></span>
                                    </div>
                                </div>
                            ))}
                        </div>

                        {/* Desktop table */}
                        <div className="hidden md:block bg-white rounded-2xl border border-[rgba(13,14,16,0.04)] overflow-x-auto">
                            <table className="w-full text-xs border-collapse">
                                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase whitespace-nowrap">
                                    <tr>
                                        <th className="p-3 text-left font-semibold">Date</th>
                                        <th className="p-3 text-right font-semibold">Bills</th>
                                        <th className="p-3 text-right font-semibold">Billed</th>
                                        <th className="p-3 text-right font-semibold">Cash</th>
                                        <th className="p-3 text-right font-semibold">UPI</th>
                                        <th className="p-3 text-right font-semibold">Card</th>
                                        <th className="p-3 text-right font-semibold">Bank / Ins.</th>
                                        <th className="p-3 text-right font-semibold">Refunded</th>
                                        <th className="p-3 text-right font-semibold">Net Collected</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {data.daily.map((row) => (
                                        <tr key={row.date} className="hover:bg-slate-50/70">
                                            <td className="p-3 font-semibold text-slate-800 whitespace-nowrap">
                                                {row.date !== 'Unknown' ? new Date(`${row.date}T00:00:00`).toLocaleDateString('en-IN') : 'Unknown'}
                                            </td>
                                            <td className="p-3 text-right text-slate-500">{row.bill_count}</td>
                                            <td className="p-3 text-right font-medium text-slate-900">{fmt(row.billed)}</td>
                                            <td className="p-3 text-right text-slate-700">{fmt(row.by_mode.cash)}</td>
                                            <td className="p-3 text-right text-slate-700">{fmt(row.by_mode.upi)}</td>
                                            <td className="p-3 text-right text-slate-700">{fmt(row.by_mode.card)}</td>
                                            <td className="p-3 text-right text-slate-700">
                                                {fmt(row.by_mode.bank_transfer + row.by_mode.insurance)}
                                                {row.by_mode.unspecified > 0 && (
                                                    <div className="text-[10px] text-slate-400">+{fmt(row.by_mode.unspecified)} other</div>
                                                )}
                                            </td>
                                            <td className="p-3 text-right text-rose-600">
                                                {row.refunded > 0 ? `-${fmt(row.refunded)}` : '₹0.00'}
                                            </td>
                                            <td className="p-3 text-right font-bold text-emerald-700">{fmt(row.net_collected)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </>
                )
            ) : !data?.by_doctor.length ? (
                <div className="bg-white rounded-2xl border border-slate-100 p-8 text-center text-sm text-slate-400">
                    No doctor billing activity found for this period.
                </div>
            ) : (
                <>
                    {/* Mobile cards */}
                    <div className="md:hidden space-y-2.5">
                        {data.by_doctor.map((row) => (
                            <div key={row.doctor_id || 'unassigned'} className="bg-white rounded-2xl border border-slate-200/70 p-3.5 space-y-2 text-xs">
                                <div className="flex items-center justify-between gap-2">
                                    <div className="min-w-0">
                                        <p className="font-bold text-[#0D0E10] truncate">{row.doctor_name}</p>
                                        {row.specialization && <p className="text-[11px] text-slate-500 truncate">{row.specialization}</p>}
                                    </div>
                                    <span className="font-display font-bold text-emerald-700 shrink-0">{fmt(row.net_collected)}</span>
                                </div>
                                <div className="grid grid-cols-2 gap-1 text-[11px] text-slate-600 pt-1.5 border-t border-slate-100">
                                    <span>Billed: <strong>{fmt(row.billed)}</strong></span>
                                    <span>Bills: {row.bill_count}</span>
                                    <span>Due: <strong className="text-amber-700">{fmt(row.due)}</strong></span>
                                    <span>Pending: {row.pending_count}</span>
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* Desktop table */}
                    <div className="hidden md:block bg-white rounded-2xl border border-[rgba(13,14,16,0.04)] overflow-x-auto">
                        <table className="w-full text-xs border-collapse">
                            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase whitespace-nowrap">
                                <tr>
                                    <th className="p-3 text-left font-semibold">Doctor</th>
                                    <th className="p-3 text-right font-semibold">Bills</th>
                                    <th className="p-3 text-right font-semibold">Billed</th>
                                    <th className="p-3 text-right font-semibold">Collected</th>
                                    <th className="p-3 text-right font-semibold">Refunded</th>
                                    <th className="p-3 text-right font-semibold">Net Collected</th>
                                    <th className="p-3 text-right font-semibold">Pending Due</th>
                                    <th className="p-3 text-right font-semibold">Pending Bills</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {data.by_doctor.map((row) => (
                                    <tr key={row.doctor_id || 'unassigned'} className="hover:bg-slate-50/70">
                                        <td className="p-3">
                                            <p className="font-semibold text-slate-900">{row.doctor_name}</p>
                                            {row.specialization && (
                                                <p className="text-[11px] text-slate-500">{row.specialization}</p>
                                            )}
                                        </td>
                                        <td className="p-3 text-right text-slate-500">{row.bill_count}</td>
                                        <td className="p-3 text-right font-medium text-slate-900">{fmt(row.billed)}</td>
                                        <td className="p-3 text-right text-slate-700">{fmt(row.collected)}</td>
                                        <td className="p-3 text-right text-rose-600">
                                            {row.refunded > 0 ? `-${fmt(row.refunded)}` : '₹0.00'}
                                        </td>
                                        <td className="p-3 text-right font-bold text-emerald-700">{fmt(row.net_collected)}</td>
                                        <td className="p-3 text-right font-semibold text-amber-700">{fmt(row.due)}</td>
                                        <td className="p-3 text-right text-slate-500">{row.pending_count}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </>
            )}
        </div>
    );
};

import React, { useCallback, useEffect, useState } from 'react';
import { apiV2 } from '../../lib/api-v2';
import { GridColumn } from '../components/ExcelGrid';
import { V2ResourceGridPage } from '../components/V2ResourceGridPage';

export const EXPENSE_COLUMNS: GridColumn[] = [
    { key: 'expense_date', label: 'Date', type: 'date', width: '125px' },
    { key: 'direction', label: 'Direction', type: 'select', options: ['cash_out', 'cash_in'], width: '110px' },
    { key: 'vendor_name', label: 'Vendor / Payee', width: '200px', datalistId: 'v2-vendor-autocomplete' },
    { key: 'fee_type', label: 'Category / Fee Type', width: '160px' },
    { key: 'amount', label: 'Amount (INR)', type: 'number', width: '120px' },
    { key: 'payment_status', label: 'Status', type: 'select', options: ['paid', 'payable'], width: '105px' },
    { key: 'payment_mode', label: 'Mode', type: 'select', options: ['Cash', 'UPI', 'Bank Transfer', 'Card', 'Cheque'], width: '125px' },
    { key: 'notes', label: 'Notes', width: '220px' },
];

export const V2CashbookPage: React.FC = () => {
    const [vendors, setVendors] = useState<string[]>([]);
    const [drawerSummary, setDrawerSummary] = useState<Record<string, any> | null>(null);

    const loadVendors = useCallback(() => {
        apiV2.getExpenseVendors()
            .then((res) => setVendors(res.data || []))
            .catch(() => {});
    }, []);

    const loadDrawerSummary = useCallback(() => {
        apiV2.getDashboardSummary()
            .then((res) => {
                if (res.role === 'cashier') {
                    setDrawerSummary(res.kpis || null);
                }
            })
            .catch(() => {});
    }, []);

    useEffect(() => {
        loadVendors();
        loadDrawerSummary();
    }, [loadVendors, loadDrawerSummary]);

    return (
        <V2ResourceGridPage
            resource="expenses"
            title="Cashbook & Expenses (v2)"
            subtitle="Standalone opdesk_expenses ledger with vendor_name autocomplete"
            exportFileName="opdesk-v2-cashbook"
            columns={EXPENSE_COLUMNS}
            datalistOptions={{ 'v2-vendor-autocomplete': vendors }}
            onAfterChange={() => {
                loadVendors();
                loadDrawerSummary();
            }}
            defaultNewRow={{
                expense_date: new Date().toISOString().slice(0, 10),
                direction: 'cash_out',
                payment_status: 'paid',
                payment_mode: 'Cash',
            }}
            renderExtraHeader={(rows) => {
                const cashOut = rows
                    .filter((r) => r.direction !== 'cash_in')
                    .reduce((acc, r) => acc + Number(r.amount || 0), 0);
                const cashIn = rows
                    .filter((r) => r.direction === 'cash_in')
                    .reduce((acc, r) => acc + Number(r.amount || 0), 0);
                const payable = rows
                    .filter((r) => r.payment_status === 'payable')
                    .reduce((acc, r) => acc + Number(r.amount || 0), 0);
                return (
                    <div className="space-y-3">
                        {drawerSummary && (
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                <div className="bg-emerald-50 rounded-2xl border border-emerald-200 px-4 py-3">
                                    <p className="text-[11px] font-bold text-emerald-700 uppercase">Today's Collections</p>
                                    <p className="text-lg font-black text-emerald-800">₹{Number(drawerSummary.collectionsToday || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</p>
                                </div>
                                <div className="bg-slate-900 rounded-2xl border border-slate-800 px-4 py-3">
                                    <p className="text-[11px] font-bold text-slate-300 uppercase">Net Cash in Drawer</p>
                                    <p className="text-lg font-black text-white">₹{Number(drawerSummary.netCashInDrawer || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</p>
                                </div>
                                <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3">
                                    <p className="text-[11px] font-bold text-slate-400 uppercase">Pending Patient Dues</p>
                                    <p className="text-lg font-black text-rose-600">₹{Number(drawerSummary.pendingDuesTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</p>
                                </div>
                                <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3">
                                    <p className="text-[11px] font-bold text-slate-400 uppercase">Pending Payables</p>
                                    <p className="text-lg font-black text-amber-600">₹{Number(drawerSummary.pendingPayablesTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</p>
                                </div>
                            </div>
                        )}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3">
                                <p className="text-[11px] font-bold text-slate-400 uppercase">Total Cash Out</p>
                                <p className="text-lg font-black text-rose-600">₹{cashOut.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</p>
                            </div>
                            <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3">
                                <p className="text-[11px] font-bold text-slate-400 uppercase">Total Cash In</p>
                                <p className="text-lg font-black text-emerald-600">₹{cashIn.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</p>
                            </div>
                            <div className="bg-white rounded-2xl border border-slate-200 px-4 py-3">
                                <p className="text-[11px] font-bold text-slate-400 uppercase">Pending Payable</p>
                                <p className="text-lg font-black text-amber-600">₹{payable.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</p>
                            </div>
                        </div>
                    </div>
                );
            }}
        />
    );
};

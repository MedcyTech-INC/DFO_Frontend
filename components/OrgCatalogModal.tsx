import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Package, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import * as XLSX from 'xlsx';
import toast from 'react-hot-toast';
import { billingApi, CatalogItem } from '../services/billingApi';

interface OrgCatalogModalProps {
    isOpen: boolean;
    onClose: () => void;
    onUpdated?: () => void;
}

const mapServiceTypeToKind = (serviceType: string): 'PACKAGE' | 'TREATMENT' | 'ADDON' => {
    const t = serviceType.trim().toLowerCase();
    if (t === 'package') return 'PACKAGE';
    if (['ivf-theatre', 'iui', 'gyn-theatre', 'op', 'counselling'].includes(t)) return 'TREATMENT';
    return 'ADDON';
};

export const OrgCatalogModal: React.FC<OrgCatalogModalProps> = ({ isOpen, onClose, onUpdated }) => {
    const [items, setItems] = useState<CatalogItem[]>([]);
    const [loading, setLoading] = useState(false);
    const [search, setSearch] = useState('');
    const [kindFilter, setKindFilter] = useState<'ALL' | 'PACKAGE' | 'TREATMENT' | 'ADDON'>('ALL');
    const [saving, setSaving] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const [form, setForm] = useState({
        item_kind: 'TREATMENT' as 'PACKAGE' | 'TREATMENT' | 'ADDON',
        service_type: '',
        service_name: '',
        service_cost: '',
        tax_pct: '0',
    });

    const fetchItems = async () => {
        setLoading(true);
        try {
            const res = await billingApi.getCatalog();
            if (res?.success && Array.isArray(res.data)) {
                setItems(res.data);
            }
        } catch {
            toast.error('Failed to load org catalog');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (isOpen) fetchItems();
    }, [isOpen]);

    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        return items.filter((it) => {
            if (kindFilter !== 'ALL' && (it.item_kind || 'TREATMENT') !== kindFilter) return false;
            if (q && !(it.service_name || it.name).toLowerCase().includes(q) && !(it.service_type || it.category).toLowerCase().includes(q)) {
                return false;
            }
            return true;
        });
    }, [items, search, kindFilter]);

    if (!isOpen) return null;

    const handleAddItem = async (e: React.FormEvent) => {
        e.preventDefault();
        const cost = Number(form.service_cost);
        if (!form.service_type.trim() || !form.service_name.trim() || isNaN(cost) || cost < 0) {
            toast.error('Service Type, Service Name, and valid Cost are required');
            return;
        }
        setSaving(true);
        try {
            const res = await billingApi.upsertCatalogItem({
                item_kind: form.item_kind,
                service_type: form.service_type.trim(),
                service_name: form.service_name.trim(),
                service_cost: cost,
                max_discount_pct: 15,
                tax_pct: Number(form.tax_pct || 0),
                is_billable: cost > 0,
            });
            if (res?.success) {
                toast.success('Service saved to Org Catalog');
                setForm({ item_kind: 'TREATMENT', service_type: '', service_name: '', service_cost: '', tax_pct: '0' });
                await fetchItems();
                onUpdated?.();
            } else {
                toast.error(res?.error || 'Failed to save service');
            }
        } catch (err: any) {
            toast.error(err?.message || 'Failed to save service');
        } finally {
            setSaving(false);
        }
    };

    const handleDeactivate = async (id: string, name: string) => {
        try {
            const res = await billingApi.deactivateCatalogItem(id);
            if (res?.success) {
                toast.success(`Removed "${name}" from active catalog`);
                await fetchItems();
                onUpdated?.();
            } else {
                toast.error(res?.error || 'Failed to remove item');
            }
        } catch {
            toast.error('Failed to remove item');
        }
    };

    const handleImportSheet = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
            const buf = await file.arrayBuffer();
            const wb = XLSX.read(buf);
            const preferredSheet = wb.Sheets['Service master final'] || wb.Sheets[wb.SheetNames[0]];
            const rawRows: any[] = XLSX.utils.sheet_to_json(preferredSheet);
            const parsed = rawRows
                .map((r) => {
                    const st = String(r['Service Type'] || r['service_type'] || '').trim();
                    const sn = String(r['Service Name'] || r['service_name'] || '').trim();
                    const cost = Number(r['Service Cost'] ?? r['service_cost'] ?? 0);
                    if (!st || !sn || sn === '0' || !cost || cost <= 0) return null;
                    return {
                        item_kind: mapServiceTypeToKind(st),
                        service_type: st,
                        service_name: sn,
                        service_cost: cost,
                        max_discount_pct: 15,
                        tax_pct: 0,
                    };
                })
                .filter(Boolean) as any[];

            if (parsed.length === 0) {
                toast.error('No valid priced services found in sheet');
                return;
            }
            const res = await billingApi.bulkUpsertCatalog(parsed);
            if (res?.success) {
                toast.success(`Imported ${res.inserted || parsed.length} services into Org Catalog`);
                await fetchItems();
                onUpdated?.();
            } else {
                toast.error(res?.error || 'Import failed');
            }
        } catch {
            toast.error('Failed to read Excel/CSV file');
        } finally {
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    return (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                    <div>
                        <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                            <Package size={18} className="text-brand-primary" />
                            <span>Organization Service Catalog (Max Discount: 15%)</span>
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                            Shared prices across all branches in your organization ({items.length} active services)
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept=".xlsx,.xls,.csv"
                            onChange={handleImportSheet}
                            className="hidden"
                        />
                        <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-300 bg-white hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
                        >
                            <Upload size={13} /> Import Excel/CSV
                        </button>
                        <button
                            type="button"
                            onClick={onClose}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
                        >
                            <X size={18} />
                        </button>
                    </div>
                </div>

                {/* Add New Service Form */}
                <form onSubmit={handleAddItem} className="p-4 border-b border-slate-200 bg-slate-50/50 grid grid-cols-1 sm:grid-cols-6 gap-2.5 items-end">
                    <div>
                        <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">Tier</label>
                        <select
                            value={form.item_kind}
                            onChange={(e) => setForm({ ...form, item_kind: e.target.value as any })}
                            className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs"
                        >
                            <option value="PACKAGE">Package</option>
                            <option value="TREATMENT">Treatment</option>
                            <option value="ADDON">Add-On / Lab</option>
                        </select>
                    </div>
                    <div>
                        <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">Service Type</label>
                        <input
                            required
                            value={form.service_type}
                            onChange={(e) => setForm({ ...form, service_type: e.target.value })}
                            placeholder="e.g. LAB, Package"
                            className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs"
                        />
                    </div>
                    <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">Service Name</label>
                        <input
                            required
                            value={form.service_name}
                            onChange={(e) => setForm({ ...form, service_name: e.target.value })}
                            placeholder="e.g. Advanced Semen Analysis"
                            className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs"
                        />
                    </div>
                    <div>
                        <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">Cost (₹)</label>
                        <input
                            required
                            type="number"
                            min={0}
                            value={form.service_cost}
                            onChange={(e) => setForm({ ...form, service_cost: e.target.value })}
                            placeholder="750"
                            className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs"
                        />
                    </div>
                    <button
                        type="submit"
                        disabled={saving}
                        className="px-3 py-1.5 rounded-lg bg-brand-primary hover:bg-sky-700 text-white text-xs font-bold flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                        <Plus size={14} /> Add
                    </button>
                </form>

                {/* Filter Bar */}
                <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-[200px]">
                        <Search size={14} className="absolute left-3 top-2 text-slate-400" />
                        <input
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search service name or type..."
                            className="w-full bg-slate-50 border border-slate-200 rounded-lg pl-8 pr-3 py-1.5 text-xs outline-none focus:border-brand-primary"
                        />
                    </div>
                    {(['ALL', 'PACKAGE', 'TREATMENT', 'ADDON'] as const).map((k) => (
                        <button
                            key={k}
                            type="button"
                            onClick={() => setKindFilter(k)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                                kindFilter === k
                                    ? 'bg-neutral-950 text-white border-neutral-950'
                                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                            }`}
                        >
                            {k}
                        </button>
                    ))}
                </div>

                {/* Table */}
                <div className="flex-1 overflow-y-auto">
                    <table className="w-full text-left text-xs border-collapse">
                        <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase">
                            <tr>
                                <th className="py-2 px-4">Tier</th>
                                <th className="py-2 px-4">Service Type</th>
                                <th className="py-2 px-4">Service Name</th>
                                <th className="py-2 px-4 text-right">Cost (₹)</th>
                                <th className="py-2 px-4 text-right">Action</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {loading ? (
                                <tr>
                                    <td colSpan={5} className="p-8 text-center text-slate-400">Loading catalog...</td>
                                </tr>
                            ) : (
                                filtered.slice(0, 150).map((it) => (
                                    <tr key={it.id} className="hover:bg-slate-50/70">
                                        <td className="py-2 px-4">
                                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold text-[10px]">
                                                {it.item_kind || 'TREATMENT'}
                                            </span>
                                        </td>
                                        <td className="py-2 px-4 text-slate-600">{it.service_type || it.category}</td>
                                        <td className="py-2 px-4 font-semibold text-slate-900">{it.service_name || it.name}</td>
                                        <td className="py-2 px-4 text-right font-bold text-slate-800">
                                            ₹{Number(it.service_cost ?? it.default_price ?? 0).toLocaleString('en-IN')}
                                        </td>
                                        <td className="py-2 px-4 text-right">
                                            <button
                                                type="button"
                                                onClick={() => handleDeactivate(it.id, it.service_name || it.name)}
                                                className="text-slate-400 hover:text-red-600 p-1 cursor-pointer"
                                                title="Deactivate from catalog"
                                            >
                                                <Trash2 size={14} />
                                            </button>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
};

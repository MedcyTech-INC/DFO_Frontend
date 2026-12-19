import React, { useEffect, useMemo, useState } from 'react';
import { Check, Package, Pill, Plus, Search, Sparkles, Trash2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../services/api';
import { billingApi, CatalogItem } from '../services/billingApi';

interface OrderTreatmentModalProps {
    isOpen: boolean;
    onClose: () => void;
    patientId: string;
    patientName?: string;
    existingTreatments?: any[];
    defaultParentId?: string;
    onCreated?: () => void;
}

interface CartEntry {
    item: CatalogItem;
    isPackageIncluded: boolean;
}

export const OrderTreatmentModal: React.FC<OrderTreatmentModalProps> = ({
    isOpen,
    onClose,
    patientId,
    patientName,
    existingTreatments = [],
    defaultParentId = '',
    onCreated,
}) => {
    const [catalog, setCatalog] = useState<CatalogItem[]>([]);
    const [loadingCatalog, setLoadingCatalog] = useState(false);
    const [itemKind, setItemKind] = useState<'PACKAGE' | 'TREATMENT' | 'ADDON'>('PACKAGE');
    const [serviceType, setServiceType] = useState<string>('ALL');
    const [search, setSearch] = useState('');
    const [cart, setCart] = useState<CartEntry[]>([]);
    const [parentTreatmentId, setParentTreatmentId] = useState<string>(defaultParentId);
    const [notes, setNotes] = useState('');
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        setParentTreatmentId(defaultParentId);
        setCart([]);
        setSearch('');
        setNotes('');
        setLoadingCatalog(true);
        billingApi
            .getCatalog()
            .then((res) => {
                if (res?.success && Array.isArray(res.data)) {
                    setCatalog(res.data);
                }
            })
            .catch(() => toast.error('Failed to load org service catalog'))
            .finally(() => setLoadingCatalog(false));
    }, [isOpen, defaultParentId]);

    const activeParents = useMemo(
        () =>
            (existingTreatments || []).filter(
                (t) =>
                    t &&
                    t.id &&
                    t.treatment_name !== 'No Active Treatments' &&
                    !t.parent_treatment_id &&
                    (t.status === 'PLANNED' || t.status === 'IN_PROGRESS'),
            ),
        [existingTreatments],
    );

    const hasPackageInCart = useMemo(
        () => cart.some((c) => (c.item.item_kind || 'TREATMENT') === 'PACKAGE'),
        [cart],
    );
    const canLinkAsSubTreatment = Boolean(parentTreatmentId) || hasPackageInCart;

    const serviceTypes = useMemo(() => {
        const types = new Set<string>();
        catalog.forEach((item) => {
            const kind = item.item_kind || 'TREATMENT';
            if (kind === itemKind) {
                types.add(item.service_type || item.category || 'General');
            }
        });
        return Array.from(types).sort();
    }, [catalog, itemKind]);

    useEffect(() => {
        setServiceType('ALL');
    }, [itemKind]);

    const filteredItems = useMemo(() => {
        const q = search.trim().toLowerCase();
        return catalog.filter((item) => {
            const kind = item.item_kind || 'TREATMENT';
            if (kind !== itemKind) return false;
            const st = item.service_type || item.category || 'General';
            if (serviceType !== 'ALL' && st !== serviceType) return false;
            if (q && !(item.service_name || item.name).toLowerCase().includes(q) && !st.toLowerCase().includes(q)) {
                return false;
            }
            return true;
        });
    }, [catalog, itemKind, serviceType, search]);

    if (!isOpen) return null;

    const toggleItemInCart = (item: CatalogItem) => {
        setCart((prev) => {
            const exists = prev.some((c) => c.item.id === item.id);
            if (exists) {
                return prev.filter((c) => c.item.id !== item.id);
            }
            const isPkg = (item.item_kind || 'TREATMENT') === 'PACKAGE';
            return [
                ...prev,
                {
                    item,
                    // Sub-items default to Included (₹0) if linking to a parent package
                    isPackageIncluded: !isPkg && canLinkAsSubTreatment,
                },
            ];
        });
    };

    const toggleCartIncluded = (id: string, included: boolean) => {
        setCart((prev) =>
            prev.map((c) => (c.item.id === id ? { ...c, isPackageIncluded: included } : c)),
        );
    };

    const totalBillingCharge = cart.reduce((sum, entry) => {
        const isPkg = (entry.item.item_kind || 'TREATMENT') === 'PACKAGE';
        const isIncluded = !isPkg && canLinkAsSubTreatment && entry.isPackageIncluded;
        if (isIncluded) return sum;
        return sum + Number(entry.item.service_cost ?? entry.item.default_price ?? 0);
    }, 0);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (cart.length === 0) {
            toast.error('Please select at least one service from the catalog');
            return;
        }
        setSubmitting(true);
        try {
            let resolvedParentId = parentTreatmentId || '';
            const packages = cart.filter((c) => (c.item.item_kind || 'TREATMENT') === 'PACKAGE');
            const others = cart.filter((c) => (c.item.item_kind || 'TREATMENT') !== 'PACKAGE');

            // 1. Create any selected Package(s) first so sub-items in the same batch can link to it
            for (const entry of packages) {
                const res = await api.createPatientTreatment(patientId, {
                    service_catalog_id: entry.item.id,
                    treatment_name: entry.item.service_name || entry.item.name,
                    service_type: entry.item.service_type || entry.item.category,
                    parent_treatment_id: resolvedParentId || undefined,
                    is_package_included: false,
                    description: notes.trim() || undefined,
                    status: 'PLANNED',
                });
                if (!res?.success) {
                    throw new Error(res?.error || `Failed to add ${entry.item.service_name || entry.item.name}`);
                }
                if (!resolvedParentId && res.data?.id) {
                    resolvedParentId = res.data.id;
                }
            }

            // 2. Create Treatments / Add-Ons
            for (const entry of others) {
                const includeInPackage = Boolean(resolvedParentId) && entry.isPackageIncluded;
                const res = await api.createPatientTreatment(patientId, {
                    service_catalog_id: entry.item.id,
                    treatment_name: entry.item.service_name || entry.item.name,
                    service_type: entry.item.service_type || entry.item.category,
                    parent_treatment_id: resolvedParentId || undefined,
                    is_package_included: includeInPackage,
                    description: notes.trim() || undefined,
                    status: 'PLANNED',
                });
                if (!res?.success) {
                    throw new Error(res?.error || `Failed to add ${entry.item.service_name || entry.item.name}`);
                }
            }

            toast.success(`Ordered ${cart.length} item(s) successfully`);
            onCreated?.();
            onClose();
        } catch (err: any) {
            toast.error(err?.message || 'Failed to add treatments');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
                    <div>
                        <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                            <Pill size={18} className="text-brand-primary" />
                            <span>Order Packages, Treatments &amp; Add-Ons</span>
                        </h3>
                        {patientName && (
                            <p className="text-xs text-slate-500 mt-0.5">Patient: {patientName}</p>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
                    >
                        <X size={18} />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
                    {/* 3-Tier Tabs */}
                    <div className="grid grid-cols-3 gap-2 bg-slate-100 p-1 rounded-xl">
                        {[
                            { id: 'PACKAGE', label: 'Packages', icon: Package },
                            { id: 'TREATMENT', label: 'Treatments', icon: Pill },
                            { id: 'ADDON', label: 'Add-Ons / Labs', icon: Sparkles },
                        ].map((tab) => {
                            const Icon = tab.icon;
                            const active = itemKind === tab.id;
                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => setItemKind(tab.id as any)}
                                    className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                                        active
                                            ? 'bg-white text-brand-primary shadow-xs border border-slate-200'
                                            : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                    <Icon size={14} />
                                    <span>{tab.label}</span>
                                </button>
                            );
                        })}
                    </div>

                    {/* Existing Active Parent Package Link (optional) */}
                    {activeParents.length > 0 && (
                        <div className="p-3 bg-sky-50/60 border border-sky-200 rounded-xl">
                            <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1">
                                Link Under Existing Active Package / Parent Treatment (Optional)
                            </label>
                            <select
                                value={parentTreatmentId}
                                onChange={(e) => setParentTreatmentId(e.target.value)}
                                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-brand-primary"
                            >
                                <option value="">Standalone (or link to a Package selected below)</option>
                                {activeParents.map((p) => (
                                    <option key={p.id} value={p.id}>
                                        {p.treatment_name} ({p.status})
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}

                    {/* Step 1 & 2 Filters */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                                1. Service Type
                            </label>
                            <select
                                value={serviceType}
                                onChange={(e) => setServiceType(e.target.value)}
                                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-brand-primary"
                            >
                                <option value="ALL">All Types ({serviceTypes.length})</option>
                                {serviceTypes.map((st) => (
                                    <option key={st} value={st}>
                                        {st}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                                2. Search Service Name (Click to Multi-Select)
                            </label>
                            <div className="relative">
                                <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                                <input
                                    type="text"
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    placeholder="Type to filter services..."
                                    className="w-full bg-white border border-slate-300 rounded-lg pl-8 pr-3 py-2 text-xs text-slate-800 outline-none focus:border-brand-primary"
                                />
                            </div>
                        </div>
                    </div>

                    {/* Multi-Select Service List */}
                    <div className="border border-slate-200 rounded-xl max-h-48 overflow-y-auto divide-y divide-slate-100">
                        {loadingCatalog ? (
                            <div className="p-6 text-center text-xs text-slate-500">Loading org catalog...</div>
                        ) : filteredItems.length === 0 ? (
                            <div className="p-6 text-center text-xs text-slate-500">No matching services found.</div>
                        ) : (
                            filteredItems.slice(0, 100).map((item) => {
                                const isSelected = cart.some((c) => c.item.id === item.id);
                                const price = Number(item.service_cost ?? item.default_price ?? 0);
                                return (
                                    <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => toggleItemInCart(item)}
                                        className={`w-full px-3.5 py-2 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                                            isSelected ? 'bg-sky-50 border-l-4 border-brand-primary' : 'hover:bg-slate-50'
                                        }`}
                                    >
                                        <div className="min-w-0">
                                            <p className="text-xs font-bold text-slate-900 truncate">
                                                {item.service_name || item.name}
                                            </p>
                                            <p className="text-[11px] text-slate-500">
                                                {item.service_type || item.category}
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0">
                                            <span className="text-xs font-bold text-slate-800">
                                                ₹{price.toLocaleString('en-IN')}
                                            </span>
                                            <span
                                                className={`w-5 h-5 rounded-md border flex items-center justify-center ${
                                                    isSelected
                                                        ? 'bg-brand-primary border-brand-primary text-white'
                                                        : 'border-slate-300 bg-white'
                                                }`}
                                            >
                                                {isSelected && <Check size={12} />}
                                            </span>
                                        </div>
                                    </button>
                                );
                            })
                        )}
                    </div>

                    {/* Selected Items Cart */}
                    {cart.length > 0 && (
                        <div className="border border-slate-200 rounded-xl bg-slate-50/70 p-3 space-y-2">
                            <div className="flex items-center justify-between">
                                <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                                    Selected Items ({cart.length})
                                </span>
                                <button
                                    type="button"
                                    onClick={() => setCart([])}
                                    className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                                >
                                    Clear All
                                </button>
                            </div>
                            <div className="space-y-1.5 max-h-36 overflow-y-auto">
                                {cart.map((entry) => {
                                    const isPkg = (entry.item.item_kind || 'TREATMENT') === 'PACKAGE';
                                    const baseCost = Number(entry.item.service_cost ?? entry.item.default_price ?? 0);
                                    const showIncludeToggle = !isPkg && canLinkAsSubTreatment;
                                    return (
                                        <div
                                            key={entry.item.id}
                                            className="bg-white border border-slate-200 rounded-lg px-2.5 py-2 flex items-center justify-between gap-2 text-xs"
                                        >
                                            <div className="min-w-0">
                                                <p className="font-bold text-slate-900 truncate">
                                                    {entry.item.service_name || entry.item.name}
                                                </p>
                                                <span className="text-[10px] text-slate-500">
                                                    {entry.item.item_kind || 'TREATMENT'} • ₹{baseCost.toLocaleString('en-IN')}
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-2 shrink-0">
                                                {showIncludeToggle && (
                                                    <select
                                                        value={entry.isPackageIncluded ? 'included' : 'extra'}
                                                        onChange={(e) =>
                                                            toggleCartIncluded(entry.item.id, e.target.value === 'included')
                                                        }
                                                        className={`text-[11px] font-bold rounded-md px-2 py-1 border outline-none cursor-pointer ${
                                                            entry.isPackageIncluded
                                                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                : 'bg-amber-50 text-amber-800 border-amber-200'
                                                        }`}
                                                    >
                                                        <option value="included">Included in Package (₹0)</option>
                                                        <option value="extra">Bill Extra (₹{baseCost.toLocaleString('en-IN')})</option>
                                                    </select>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => toggleItemInCart(entry.item)}
                                                    className="text-slate-400 hover:text-red-600 p-1 cursor-pointer"
                                                >
                                                    <Trash2 size={13} />
                                                </button>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* Clinical Notes */}
                    <div>
                        <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                            Clinical Instructions / Notes (Optional)
                        </label>
                        <input
                            type="text"
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder="e.g., Day 2 baseline scan, fasting sample..."
                            className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-800 outline-none focus:border-brand-primary"
                        />
                    </div>

                    {/* Footer Summary */}
                    <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-3">
                        <div className="text-xs">
                            {cart.length > 0 ? (
                                <span className="font-semibold text-slate-700">
                                    Total Billing Charge:{' '}
                                    <span className="font-bold text-slate-900">
                                        ₹{totalBillingCharge.toLocaleString('en-IN')}
                                    </span>
                                </span>
                            ) : (
                                <span className="text-slate-400">Select one or more services above</span>
                            )}
                        </div>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={onClose}
                                className="px-3.5 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-lg border border-slate-200 cursor-pointer"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={cart.length === 0 || submitting}
                                className="px-4 py-2 text-xs font-bold text-white bg-brand-primary hover:bg-sky-700 rounded-lg flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                            >
                                <Plus size={14} />
                                <span>{submitting ? 'Saving...' : `Order (${cart.length})`}</span>
                            </button>
                        </div>
                    </div>
                </form>
            </div>
        </div>
    );
};

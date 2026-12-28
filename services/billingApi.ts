const API_BASE = (import.meta as any).env?.VITE_API_URL || 'http://localhost:3005';

export interface BillingRow {
    id?: string;
    tempId?: string;
    invoice_number?: string;
    patient_id?: string;
    doctor_id?: string | null;
    doctor_name?: string | null;
    patient_name: string;
    service_name: string;
    category?: string;
    quantity: number;
    unit_price: number;
    discount_pct: number;
    tax_pct: number;
    line_total?: number;
    paid_amount?: number;
    balance_due?: number;
    status: 'unpaid' | 'partial' | 'paid' | 'void';
    payment_mode?: 'cash' | 'upi' | 'card' | 'insurance' | 'bank_transfer' | '';
    bill_date?: string | null;
    import_hash?: string | null;
    notes?: string;
}

export interface BillingDoctor {
    id: string;
    name: string;
    specialization?: string | null;
    role?: string;
    clinic_id?: string;
}

export interface BillingPayment {
    id: string;
    clinic_id: string;
    billing_id: string;
    receipt_number?: string | null;
    entry_type: 'payment' | 'refund';
    amount: number;
    payment_mode: 'cash' | 'upi' | 'card' | 'insurance' | 'bank_transfer' | null;
    reference_no?: string | null;
    paid_date: string;
    paid_at?: string;
    collected_by?: string | null;
    collected_by_name?: string | null;
    source?: 'manual' | 'legacy_backfill';
    notes?: string | null;
    created_at?: string;
}

export interface DailyRevenueRow {
    date: string;
    billed: number;
    collected: number;
    refunded: number;
    net_collected: number;
    by_mode: {
        cash: number;
        upi: number;
        card: number;
        insurance: number;
        bank_transfer: number;
        unspecified: number;
    };
    bill_count: number;
    payment_count: number;
}

export interface DoctorRevenueRow {
    doctor_id: string | null;
    doctor_name: string;
    specialization?: string | null;
    billed: number;
    collected: number;
    refunded: number;
    net_collected: number;
    due: number;
    bill_count: number;
    pending_count: number;
    payment_count: number;
}

export interface RevenueSummaryData {
    totals: {
        billed: number;
        collected: number;
        refunded: number;
        net_collected: number;
        due: number;
        bill_count: number;
        payment_count: number;
        pending_count: number;
    };
    daily: DailyRevenueRow[];
    by_doctor: DoctorRevenueRow[];
}

export interface BillingGridMutation {
    action: 'add_row' | 'update_row' | 'filter' | 'mark_paid';
    target_id?: string;
    row?: Partial<BillingRow>;
    filter?: { status?: string; search?: string };
    summary: string;
}

export interface CatalogItem {
    id: string;
    name: string;
    category: string;
    default_price: number;
    tax_pct: number;
    item_kind?: 'PACKAGE' | 'TREATMENT' | 'ADDON';
    service_type?: string;
    service_name?: string;
    service_cost?: number;
    max_discount_pct?: number;
    is_billable?: boolean;
}

function getHeaders(): HeadersInit {
    const token = localStorage.getItem('token') || localStorage.getItem('access_token') || '';
    return {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
}

export const billingApi = {
    async getLedger(filters?: { status?: string; search?: string; scope?: 'org' | 'branch'; month?: string; doctor_id?: string }): Promise<{
        success: boolean;
        data: BillingRow[];
        summary?: { grand: number; paid: number; due: number; count: number; pending_count?: number };
        error?: string;
    }> {
        const params = new URLSearchParams();
        if (filters?.status && filters.status !== 'all') params.set('status', filters.status);
        if (filters?.search) params.set('search', filters.search);
        if (filters?.scope) params.set('scope', filters.scope);
        if (filters?.month) params.set('month', filters.month);
        if (filters?.doctor_id && filters.doctor_id !== 'all') params.set('doctor_id', filters.doctor_id);
        const res = await fetch(`${API_BASE}/api/v1/clinics/billing/ledger?${params.toString()}`, {
            headers: getHeaders(),
        });
        return res.json();
    },

    async getDoctors(scope?: 'org' | 'branch'): Promise<{ success: boolean; data: BillingDoctor[]; error?: string }> {
        const params = new URLSearchParams();
        if (scope) params.set('scope', scope);
        const qs = params.toString();
        const res = await fetch(`${API_BASE}/api/v1/clinics/billing/doctors${qs ? `?${qs}` : ''}`, {
            headers: getHeaders(),
        });
        return res.json();
    },

    async getBillPayments(billingId: string): Promise<{
        success: boolean;
        data: BillingPayment[];
        bill?: Partial<BillingRow>;
        error?: string;
    }> {
        const res = await fetch(`${API_BASE}/api/v1/clinics/billing/${billingId}/payments`, {
            headers: getHeaders(),
        });
        return res.json();
    },

    async recordPayment(payload: {
        invoice_id: string;
        amount: number;
        mode: 'cash' | 'upi' | 'card' | 'insurance' | 'bank_transfer';
        entry_type?: 'payment' | 'refund';
        paid_date?: string;
        reference_no?: string;
        notes?: string;
    }): Promise<{ success: boolean; data?: BillingRow; payment?: BillingPayment; error?: string; message?: string }> {
        const res = await fetch(`${API_BASE}/api/v1/clinics/billing/payments`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify(payload),
        });
        return res.json();
    },

    async assignDoctor(billingId: string, doctorId: string | null): Promise<{ success: boolean; data?: BillingRow; error?: string }> {
        const res = await fetch(`${API_BASE}/api/v1/clinics/billing/${billingId}/doctor`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ doctor_id: doctorId || null }),
        });
        return res.json();
    },

    async getRevenueSummary(filters?: {
        scope?: 'org' | 'branch';
        month?: string;
        start_date?: string;
        end_date?: string;
        doctor_id?: string;
    }): Promise<{ success: boolean; data?: RevenueSummaryData; error?: string }> {
        const params = new URLSearchParams();
        if (filters?.scope) params.set('scope', filters.scope);
        if (filters?.month) params.set('month', filters.month);
        if (filters?.start_date) params.set('start_date', filters.start_date);
        if (filters?.end_date) params.set('end_date', filters.end_date);
        if (filters?.doctor_id && filters.doctor_id !== 'all') params.set('doctor_id', filters.doctor_id);
        const qs = params.toString();
        const res = await fetch(`${API_BASE}/api/v1/clinics/billing/revenue-summary${qs ? `?${qs}` : ''}`, {
            headers: getHeaders(),
        });
        return res.json();
    },

    async previewBillingImport(payload: {
        rows: any[];
        branchMode?: 'patient_home_branch' | 'target_branch';
        targetClinicId?: string;
    }): Promise<{ success: boolean; data?: any; error?: string }> {
        const cleanRows = (payload.rows || []).map(({ rawAoA, status, reason, candidates, matchedPatient, resolvedClinicId, resolvedBranchCode, ...rest }) => rest);
        const res = await fetch(`${API_BASE}/api/v1/clinics/billing/import-preview`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ ...payload, rows: cleanRows }),
        });
        return res.json();
    },

    async commitBillingImport(payload: {
        rows: any[];
        branchMode?: 'patient_home_branch' | 'target_branch';
        targetClinicId?: string;
    }): Promise<{ success: boolean; data?: any; error?: string }> {
        const cleanRows = (payload.rows || []).map(({ rawAoA, status, reason, candidates, matchedPatient, resolvedClinicId, resolvedBranchCode, ...rest }) => rest);
        const res = await fetch(`${API_BASE}/api/v1/clinics/billing/import-commit`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ ...payload, rows: cleanRows }),
        });
        return res.json();
    },

    async batchUpsert(rows: BillingRow[], deletedIds: string[] = []): Promise<{ success: boolean; data?: BillingRow[]; error?: string }> {
        const sanitizedRows = rows.map((r) => ({
            ...(r.id ? { id: r.id } : {}),
            ...(r.invoice_number ? { invoice_number: r.invoice_number } : {}),
            ...(r.bill_date ? { bill_date: String(r.bill_date).slice(0, 10) } : {}),
            ...(r.patient_id ? { patient_id: r.patient_id } : {}),
            ...(r.doctor_id ? { doctor_id: r.doctor_id } : {}),
            patient_name: r.patient_name,
            service_name: r.service_name,
            ...(r.category ? { category: r.category } : {}),
            quantity: Number(r.quantity ?? 1),
            unit_price: Number(r.unit_price ?? 0),
            discount_pct: Number(r.discount_pct ?? 0),
            tax_pct: Number(r.tax_pct ?? 0),
            ...(r.status ? { status: r.status } : {}),
            ...(r.payment_mode ? { payment_mode: r.payment_mode } : {}),
            ...(r.paid_amount !== undefined && r.paid_amount !== null ? { paid_amount: Number(r.paid_amount) } : {}),
            ...(r.notes ? { notes: r.notes } : {}),
        }));
        const res = await fetch(`${API_BASE}/api/v1/clinics/billing/batch-upsert`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ rows: sanitizedRows, deleted_ids: deletedIds }),
        });
        return res.json();
    },

    async parseChatCommand(command: string, selectedRowIds: string[] = []): Promise<{ success: boolean; mutations: BillingGridMutation[] }> {
        const res = await fetch(`${API_BASE}/api/v1/clinics/billing/chat-command`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ command, selected_row_ids: selectedRowIds }),
        });
        return res.json();
    },

    async getCatalog(filters?: string | { item_kind?: string; service_type?: string; search?: string }): Promise<{ success: boolean; data: CatalogItem[] }> {
        const params = new URLSearchParams();
        if (typeof filters === 'string') {
            if (filters) params.set('search', filters);
        } else if (filters) {
            if (filters.item_kind) params.set('item_kind', filters.item_kind);
            if (filters.service_type) params.set('service_type', filters.service_type);
            if (filters.search) params.set('search', filters.search);
        }
        const qs = params.toString();
        const res = await fetch(`${API_BASE}/api/v1/clinics/billing/catalog${qs ? `?${qs}` : ''}`, {
            headers: getHeaders(),
        });
        return res.json();
    },

    async upsertCatalogItem(item: {
        id?: string;
        item_kind: 'PACKAGE' | 'TREATMENT' | 'ADDON';
        service_type: string;
        service_name: string;
        service_cost: number;
        max_discount_pct?: number;
        tax_pct?: number;
        is_billable?: boolean;
    }): Promise<{ success: boolean; data?: CatalogItem; error?: string }> {
        const res = await fetch(`${API_BASE}/api/v1/clinics/billing/catalog`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify(item),
        });
        return res.json();
    },

    async bulkUpsertCatalog(items: Array<{
        item_kind: 'PACKAGE' | 'TREATMENT' | 'ADDON';
        service_type: string;
        service_name: string;
        service_cost: number;
        max_discount_pct?: number;
        tax_pct?: number;
    }>): Promise<{ success: boolean; inserted?: number; error?: string }> {
        const res = await fetch(`${API_BASE}/api/v1/clinics/billing/catalog/bulk`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ items }),
        });
        return res.json();
    },

    async deactivateCatalogItem(id: string): Promise<{ success: boolean; error?: string }> {
        const res = await fetch(`${API_BASE}/api/v1/clinics/billing/catalog/${id}`, {
            method: 'DELETE',
            headers: getHeaders(),
        });
        return res.json();
    },
};

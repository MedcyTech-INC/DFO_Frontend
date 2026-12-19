const API_BASE = (import.meta as any).env?.VITE_API_URL || 'http://localhost:3005';

export interface BillingRow {
    id?: string;
    tempId?: string;
    invoice_number?: string;
    patient_id?: string;
    patient_name: string;
    service_name: string;
    category?: string;
    quantity: number;
    unit_price: number;
    discount_pct: number;
    tax_pct: number;
    line_total?: number;
    paid_amount?: number;
    status: 'unpaid' | 'partial' | 'paid' | 'void';
    payment_mode?: 'cash' | 'upi' | 'card' | 'insurance' | 'bank_transfer' | '';
    bill_date?: string | null;
    notes?: string;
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
}

function getHeaders(): HeadersInit {
    const token = localStorage.getItem('token') || localStorage.getItem('access_token') || '';
    return {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
}

export const billingApi = {
    async getLedger(filters?: { status?: string; search?: string }): Promise<{ success: boolean; data: BillingRow[]; error?: string }> {
        const params = new URLSearchParams();
        if (filters?.status && filters.status !== 'all') params.set('status', filters.status);
        if (filters?.search) params.set('search', filters.search);
        const res = await fetch(`${API_BASE}/api/v1/clinics/billing/ledger?${params.toString()}`, {
            headers: getHeaders(),
        });
        return res.json();
    },

    async batchUpsert(rows: BillingRow[], deletedIds: string[] = []): Promise<{ success: boolean; data?: BillingRow[]; error?: string }> {
        const sanitizedRows = rows.map(({ tempId, line_total, payment_mode, ...rest }) => ({
            ...rest,
            ...(payment_mode ? { payment_mode } : {}),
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

    async getCatalog(search?: string): Promise<{ success: boolean; data: CatalogItem[] }> {
        const params = search ? `?search=${encodeURIComponent(search)}` : '';
        const res = await fetch(`${API_BASE}/api/v1/clinics/billing/catalog${params}`, {
            headers: getHeaders(),
        });
        return res.json();
    },
};

import { API_BASE_URL } from './version';

export type V2Resource =
    | 'clinics'
    | 'patients'
    | 'doctors'
    | 'treatments'
    | 'op-visits'
    | 'billing'
    | 'expenses';

function getV2Headers(): Record<string, string> {
    const token = localStorage.getItem('token') || '';
    const activeClinicId = localStorage.getItem('activeClinicId') || '';
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
    };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    if (activeClinicId) headers['x-clinic-id'] = activeClinicId;
    return headers;
}

async function requestV2<T = any>(path: string, options: RequestInit = {}): Promise<T> {
    const res = await fetch(`${API_BASE_URL}/api/v2${path}`, {
        ...options,
        credentials: 'include',
        headers: {
            ...getV2Headers(),
            ...(options.headers || {}),
        },
    });

    const text = await res.text();
    let json: any = {};
    try {
        json = text ? JSON.parse(text) : {};
    } catch {
        json = { error: text };
    }

    if (!res.ok) {
        if (res.status === 401) {
            localStorage.removeItem('user');
            localStorage.removeItem('token');
            localStorage.removeItem('userRole');
            window.location.href = '/login';
        }
        throw new Error(json?.error || json?.message || `HTTP ${res.status}`);
    }

    return json as T;
}

export interface V2PatientLookup {
    id: string;
    uhid: string;
    name: string;
    mobile: string;
    doctor_id: string | null;
    doctor_name: string;
}

export interface V2DoctorLookup {
    id: string;
    name: string;
    specialization: string;
}

export interface V2BillingPayment {
    id: string;
    clinic_id: string;
    billing_id: string;
    receipt_number: string;
    entry_type: 'payment' | 'refund';
    amount: number;
    payment_mode: string;
    reference_no?: string | null;
    paid_date: string;
    paid_at?: string | null;
    collected_by?: string | null;
    collected_by_name?: string | null;
    source?: string | null;
    notes?: string | null;
    created_at?: string;
}

export interface V2RecordPaymentPayload {
    entry_type?: 'payment' | 'refund';
    amount: number;
    payment_mode: string;
    paid_date?: string;
    reference_no?: string;
    notes?: string;
}

export const apiV2 = {
    list: <T = any>(resource: V2Resource, params?: { limit?: number; search?: string }) => {
        const qs = new URLSearchParams();
        if (params?.limit) qs.set('limit', String(params.limit));
        if (params?.search) qs.set('search', params.search);
        const query = qs.toString() ? `?${qs.toString()}` : '';
        return requestV2<{ success: boolean; data: T[]; doctors?: any[]; total: number }>(`/${resource}${query}`);
    },

    create: <T = any>(resource: V2Resource, payload: Record<string, any>) =>
        requestV2<{ success: boolean; data: T }>(`/${resource}`, {
            method: 'POST',
            body: JSON.stringify(payload),
        }),

    update: <T = any>(resource: V2Resource, id: string, payload: Record<string, any>) =>
        requestV2<{ success: boolean; data: T }>(`/${resource}/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
        }),

    remove: (resource: V2Resource, id: string) =>
        requestV2<{ success: boolean }>(`/${resource}/${id}`, {
            method: 'DELETE',
        }),

    importRows: (resource: V2Resource, rows: Record<string, any>[], overwrite: boolean) =>
        requestV2<{ success: boolean; inserted: number; updated: number; skipped: number; errors: Array<{ row: number; error: string }> }>(
            `/${resource}/import`,
            {
                method: 'POST',
                body: JSON.stringify({ rows, overwrite }),
            },
        ),

    getExpenseVendors: () =>
        requestV2<{ success: boolean; data: string[] }>('/expenses/vendors'),

    searchOpVisitPatients: (search: string, limit = 20) => {
        const qs = new URLSearchParams();
        if (search.trim()) qs.set('search', search.trim());
        qs.set('limit', String(limit));
        return requestV2<{ success: boolean; data: V2PatientLookup[] }>(`/op-visits/patients?${qs.toString()}`);
    },

    getOpVisitDoctors: (search?: string) => {
        const qs = new URLSearchParams();
        if (search?.trim()) qs.set('search', search.trim());
        const query = qs.toString() ? `?${qs.toString()}` : '';
        return requestV2<{ success: boolean; data: V2DoctorLookup[] }>(`/op-visits/doctors${query}`);
    },

    getBillingPayments: (billingId: string) =>
        requestV2<{ success: boolean; data: V2BillingPayment[]; bill: any }>(`/billing/${billingId}/payments`),

    recordBillingPayment: (billingId: string, payload: V2RecordPaymentPayload) =>
        requestV2<{ success: boolean; payment: V2BillingPayment; data: any }>(`/billing/${billingId}/payments`, {
            method: 'POST',
            body: JSON.stringify(payload),
        }),
};

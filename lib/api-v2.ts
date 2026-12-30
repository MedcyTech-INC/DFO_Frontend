import { API_BASE_URL } from './version';

export type V2Resource =
    | 'clinics'
    | 'patients'
    | 'leads'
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
        const rawErr = json?.error;
        const msg =
            typeof rawErr === 'string'
                ? rawErr
                : rawErr?.error || rawErr?.message || json?.message || `HTTP ${res.status}`;
        const err = new Error(msg) as Error & { status?: number; data?: any };
        err.status = res.status;
        err.data = json;
        throw err;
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
    list: <T = any>(
        resource: V2Resource,
        params?: {
            page?: number;
            limit?: number;
            search?: string;
            conflictsOnly?: boolean;
            doctor_id?: string;
            type?: string;
            status?: string;
            from_date?: string;
            to_date?: string;
        },
    ) => {
        const qs = new URLSearchParams();
        if (params?.page) qs.set('page', String(params.page));
        if (params?.limit) qs.set('limit', String(params.limit));
        if (params?.search) qs.set('search', params.search);
        if (params?.conflictsOnly) qs.set('conflicts_only', 'true');
        if (params?.doctor_id) qs.set('doctor_id', params.doctor_id);
        if (params?.type) qs.set('type', params.type);
        if (params?.status) qs.set('status', params.status);
        if (params?.from_date) qs.set('from_date', params.from_date);
        if (params?.to_date) qs.set('to_date', params.to_date);
        const query = qs.toString() ? `?${qs.toString()}` : '';
        return requestV2<{
            success: boolean;
            data: T[];
            doctors?: any[];
            total: number;
            page?: number;
            totalPages?: number;
            conflictCount?: number;
            summary?: { totalBilled?: number; totalCollected?: number; pendingDue: number; pendingCount: number };
        }>(`/${resource}${query}`);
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

    previewPatientImport: (rows: Record<string, any>[]) =>
        requestV2<{
            success: boolean;
            summary: { total: number; green: number; yellow: number; red: number };
            rows: Array<{
                rowNumber: number;
                color: 'green' | 'yellow' | 'red';
                reason: string;
                existingId?: string | null;
                existingUhid?: string | null;
                normalized: Record<string, any>;
            }>;
        }>('/patients/import-preview', {
            method: 'POST',
            body: JSON.stringify({ rows }),
        }),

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

    getOpVisitAvailableSlots: (doctorId: string, date: string) => {
        const qs = new URLSearchParams({ doctor_id: doctorId, date });
        return requestV2<{
            success: boolean;
            date: string;
            doctor_id: string;
            on_leave: boolean;
            leave_reason: string;
            sessions: Array<{
                session_name: string;
                room_number: string | null;
                start_time: string;
                end_time: string;
                slots: Array<{
                    time: string;
                    label: string;
                    available: boolean;
                    bookedCount: number;
                    capacity: number;
                }>;
            }>;
        }>(`/op-visits/available-slots?${qs.toString()}`);
    },

    saveDoctorPlan: (payload: {
        doctor_id?: string;
        doctor_name?: string;
        days: number[];
        sessions: Array<{
            session_name: string;
            start_time: string;
            end_time: string;
            slot_duration_minutes?: number;
            room_number?: string;
        }>;
        replace_existing?: boolean;
    }) =>
        requestV2<{ success: boolean; data: any[]; created: number; impactedCount: number }>('/doctors/plan', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),

    getBillingPayments: (billingId: string) =>
        requestV2<{ success: boolean; data: V2BillingPayment[]; bill: any }>(`/billing/${billingId}/payments`),

    recordBillingPayment: (billingId: string, payload: V2RecordPaymentPayload) =>
        requestV2<{ success: boolean; payment: V2BillingPayment; data: any }>(`/billing/${billingId}/payments`, {
            method: 'POST',
            body: JSON.stringify(payload),
        }),

    getDashboardSummary: (params?: { clinic_id?: string; month?: string; from?: string; to?: string }) => {
        const qs = new URLSearchParams();
        if (params?.clinic_id) qs.set('clinic_id', params.clinic_id);
        if (params?.month) qs.set('month', params.month);
        if (params?.from) qs.set('from', params.from);
        if (params?.to) qs.set('to', params.to);
        const query = qs.toString() ? `?${qs.toString()}` : '';
        return requestV2<{
            success: boolean;
            role: 'admin' | 'doctor' | 'nurse' | 'cashier' | 'front_desk';
            period: { today: string; month: string; from: string; to: string };
            clinics: Array<{ id: string; name: string; branch_code?: string }>;
            kpis: Record<string, any>;
            slices: Record<string, any>;
        }>(`/dashboard/summary${query}`);
    },

    listStaff: (params?: { clinic_id?: string; role?: string; search?: string }) => {
        const qs = new URLSearchParams();
        if (params?.clinic_id) qs.set('clinic_id', params.clinic_id);
        if (params?.role) qs.set('role', params.role);
        if (params?.search) qs.set('search', params.search);
        const query = qs.toString() ? `?${qs.toString()}` : '';
        return requestV2<{
            success: boolean;
            data: any[];
            clinics: Array<{ id: string; name: string; branch_code?: string }>;
            total: number;
        }>(`/staff${query}`);
    },

    createStaff: (payload: {
        first_name: string;
        last_name?: string;
        email: string;
        password: string;
        phone_number?: string;
        role: string;
        specialization?: string;
        department?: string;
        clinic_id?: string;
        is_active?: boolean;
    }) =>
        requestV2<{ success: boolean; data: any }>('/staff', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),

    updateStaff: (id: string, payload: Record<string, any>) =>
        requestV2<{ success: boolean; data: any }>(`/staff/${id}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
        }),

    convertLead: (
        id: string,
        payload: {
            name?: string;
            mobile?: string;
            aadhar: string;
            age?: number | string;
            dob?: string;
            gender?: string;
            marital_status?: string;
            blood_group?: string;
            email?: string;
            street?: string;
            area?: string;
            emergency_contact_name?: string;
            emergency_contact_phone?: string;
            reason_of_visit?: string;
        },
    ) =>
        requestV2<{ success: boolean; data: { patient: any; lead_id: string } }>(`/leads/${id}/convert`, {
            method: 'POST',
            body: JSON.stringify(payload),
        }),
};

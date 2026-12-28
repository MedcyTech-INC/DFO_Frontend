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
};

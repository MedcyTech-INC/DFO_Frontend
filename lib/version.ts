export type AppVersion = 'v1' | 'v2';

const rawVersion =
    (import.meta.env.VITE_APP_VERSION as string | undefined) ||
    (typeof process !== 'undefined' ? process.env?.VITE_APP_VERSION : undefined) ||
    'v1';

export const APP_VERSION: AppVersion =
    String(rawVersion)
        .trim()
        .replace(/^['"]|['"]$/g, '')
        .toLowerCase() === 'v2'
        ? 'v2'
        : 'v1';

export const IS_V2 = APP_VERSION === 'v2';

export const API_BASE_URL = '';

export const DEFAULT_HOME_ROUTE = IS_V2 ? '/v2/dashboard' : '/dashboard';

export function getV2HomeRoute(user?: { role?: string; designation?: string } | null): string {
    const role = String(user?.role || '').trim().toLowerCase();
    const designation = String(user?.designation || '').trim().toLowerCase();
    if (role === 'cashier' || designation === 'cashier') {
        return '/v2/cashbook';
    }
    return '/v2/dashboard';
}

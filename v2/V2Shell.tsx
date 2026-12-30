import React from 'react';
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { getV2HomeRoute } from '../lib/version';
import { V2CopilotDrawer } from './components/V2CopilotDrawer';
import {
    Building2,
    CalendarClock,
    CreditCard,
    FileSpreadsheet,
    LogOut,
    Stethoscope,
    Users,
    Wallet,
    ClipboardList,
    LayoutDashboard,
    UserCog,
    UserPlus,
} from 'lucide-react';

type V2NavRole = 'admin' | 'doctor' | 'nurse' | 'cashier' | 'front_desk';

function getV2NavRole(user: any): V2NavRole {
    const role = String(user?.role || user?.designation || '').trim().toLowerCase();
    if (user?.is_org_admin || user?.is_clinic_admin || role.includes('admin')) return 'admin';
    if (role.includes('doctor')) return 'doctor';
    if (role.includes('nurse')) return 'nurse';
    if (role.includes('cashier')) return 'cashier';
    return 'front_desk';
}

const NAV_ITEMS: Array<{ to: string; label: string; icon: any; roles: V2NavRole[] }> = [
    { to: '/v2/dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['admin', 'doctor', 'nurse', 'front_desk', 'cashier'] },
    { to: '/v2/patients', label: 'Patients', icon: Users, roles: ['admin', 'doctor', 'nurse', 'front_desk'] },
    { to: '/v2/leads', label: 'Leads', icon: UserPlus, roles: ['admin', 'front_desk'] },
    { to: '/v2/op-visits', label: 'OP Visits', icon: ClipboardList, roles: ['admin', 'doctor', 'nurse', 'front_desk'] },
    { to: '/v2/billing', label: 'Billing', icon: CreditCard, roles: ['admin', 'front_desk', 'cashier'] },
    { to: '/v2/cashbook', label: 'Cashbook', icon: Wallet, roles: ['admin', 'cashier'] },
    { to: '/v2/treatments', label: 'Treatments', icon: Stethoscope, roles: ['admin', 'front_desk'] },
    { to: '/v2/doctors', label: 'Doctors & Shifts', icon: CalendarClock, roles: ['admin', 'front_desk', 'doctor'] },
    { to: '/v2/clinics', label: 'Clinics', icon: Building2, roles: ['admin'] },
    { to: '/v2/staff', label: 'Team / Staff', icon: UserCog, roles: ['admin'] },
    { to: '/v2/import-export', label: 'Import / Export', icon: FileSpreadsheet, roles: ['admin'] },
];

export const V2Shell: React.FC = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const user = (() => {
        try {
            const raw = localStorage.getItem('user');
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    })();

    const navRole = getV2NavRole(user);
    const visibleNavItems = NAV_ITEMS.filter((item) => item.roles.includes(navRole));
    const isAllowedPath =
        location.pathname === '/v2' ||
        location.pathname === '/v2/' ||
        visibleNavItems.some((item) => location.pathname.startsWith(item.to));

    if (!isAllowedPath) {
        return <Navigate to={getV2HomeRoute(user)} replace />;
    }

    const handleLogout = () => {
        localStorage.removeItem('user');
        localStorage.removeItem('token');
        localStorage.removeItem('userRole');
        navigate('/login');
    };

    return (
        <div className="min-h-screen bg-slate-100 flex flex-col">
            <header className="bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between gap-4 sticky top-0 z-30 shadow-sm print:hidden">
                <div className="flex items-center gap-3">
                    <span className="px-2 py-0.5 rounded-md bg-emerald-500 text-slate-950 text-[11px] font-black tracking-wide">
                        OPDESK v2
                    </span>
                    <nav className="flex items-center gap-1 overflow-x-auto">
                        {visibleNavItems.map((item) => {
                            const Icon = item.icon;
                            return (
                                <NavLink
                                    key={item.to}
                                    to={item.to}
                                    className={({ isActive }) =>
                                        `flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                                            isActive
                                                ? 'bg-white text-slate-900'
                                                : 'text-slate-300 hover:text-white hover:bg-slate-800'
                                        }`
                                    }
                                >
                                    <Icon size={13} />
                                    {item.label}
                                </NavLink>
                            );
                        })}
                    </nav>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right hidden sm:block">
                        <div className="text-xs font-bold leading-tight">{user?.name || user?.email || 'Staff'}</div>
                        <div className="text-[10px] text-slate-400 capitalize">{user?.role || 'OP Desk'}</div>
                    </div>
                    <button
                        type="button"
                        onClick={handleLogout}
                        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
                    >
                        <LogOut size={13} />
                        Logout
                    </button>
                </div>
            </header>

            <main className="flex-1 p-4 max-w-[1600px] w-full mx-auto">
                <Outlet />
            </main>
            <V2CopilotDrawer user={user} />
        </div>
    );
};

import React from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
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
} from 'lucide-react';

const NAV_ITEMS = [
    { to: '/v2/patients', label: 'Patients', icon: Users },
    { to: '/v2/op-visits', label: 'OP Visits', icon: ClipboardList },
    { to: '/v2/billing', label: 'Billing', icon: CreditCard },
    { to: '/v2/cashbook', label: 'Cashbook', icon: Wallet },
    { to: '/v2/treatments', label: 'Treatments', icon: Stethoscope },
    { to: '/v2/doctors', label: 'Doctors & Shifts', icon: CalendarClock },
    { to: '/v2/clinics', label: 'Clinics', icon: Building2 },
    { to: '/v2/import-export', label: 'Import / Export', icon: FileSpreadsheet },
];

export const V2Shell: React.FC = () => {
    const navigate = useNavigate();
    const user = (() => {
        try {
            const raw = localStorage.getItem('user');
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    })();

    const handleLogout = () => {
        localStorage.removeItem('user');
        localStorage.removeItem('token');
        localStorage.removeItem('userRole');
        navigate('/login');
    };

    return (
        <div className="min-h-screen bg-slate-100 flex flex-col">
            <header className="bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between gap-4 sticky top-0 z-30 shadow-sm">
                <div className="flex items-center gap-3">
                    <span className="px-2 py-0.5 rounded-md bg-emerald-500 text-slate-950 text-[11px] font-black tracking-wide">
                        OPDESK v2
                    </span>
                    <nav className="flex items-center gap-1 overflow-x-auto">
                        {NAV_ITEMS.map((item) => {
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
        </div>
    );
};

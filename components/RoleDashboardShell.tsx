import React, { useState } from 'react';
import {
    Activity,
    AlertTriangle,
    ArrowRight,
    Calendar,
    ChevronLeft,
    ChevronRight,
    FileText,
    Sparkles,
    Users,
} from 'lucide-react';

export interface RoleKpiCard {
    label: string;
    value: string | number;
    icon: 'users' | 'calendar' | 'file' | 'alert' | 'activity';
    tone?: 'emerald' | 'sky' | 'amber' | 'rose';
}

export interface RoleCarouselItem {
    id: string;
    title: string;
    subtitle: string;
    tag: string;
    date: string;
    onClick?: () => void;
}

export interface RoleActivityItem {
    id: string;
    title: string;
    subtitle: string;
    time: string;
    critical?: boolean;
}

export interface RoleWeeklyBar {
    day: string;
    primary: number;
    secondary: number;
    alert: number;
}

export interface RoleDashboardProps {
    userName: string;
    subtitle: string;
    primaryActionLabel: string;
    onPrimaryAction: () => void;
    kpis: RoleKpiCard[];
    carouselTitle: string;
    carouselCount: number;
    carouselItems: RoleCarouselItem[];
    onViewAllCarousel: () => void;
    chartTitle: string;
    chartLegend: [string, string, string];
    weeklyBars: RoleWeeklyBar[];
    onViewChartDetails: () => void;
    recentActivity: RoleActivityItem[];
    criticalCount: number;
    aiInsightTitle: string;
    aiInsightSubtitle: string;
    aiInsightMetric: string;
}

const KPI_ICON_MAP = {
    users: Users,
    calendar: Calendar,
    file: FileText,
    alert: AlertTriangle,
    activity: Activity,
};

const KPI_TONE_MAP = {
    emerald: 'bg-emerald-50 text-emerald-600',
    sky: 'bg-sky-50 text-sky-600',
    amber: 'bg-amber-50 text-amber-600',
    rose: 'bg-rose-50 text-rose-600',
};

export const RoleDashboardShell: React.FC<RoleDashboardProps> = ({
    userName,
    subtitle,
    primaryActionLabel,
    onPrimaryAction,
    kpis,
    carouselTitle,
    carouselCount,
    carouselItems,
    onViewAllCarousel,
    chartTitle,
    chartLegend,
    weeklyBars,
    onViewChartDetails,
    recentActivity,
    criticalCount,
    aiInsightTitle,
    aiInsightSubtitle,
    aiInsightMetric,
}) => {
    const [carouselPage, setCarouselPage] = useState(0);
    const [timeframe, setTimeframe] = useState<'This week' | 'Today'>('This week');

    const maxPages = Math.max(1, Math.ceil(carouselItems.length / 3));
    const visibleCarousel = carouselItems.slice(carouselPage * 3, carouselPage * 3 + 3);
    const maxBarVal = Math.max(1, ...weeklyBars.flatMap((b) => [b.primary, b.secondary, b.alert]));

    return (
        <div className="max-w-[1600px] mx-auto w-full space-y-5">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Hello, {userName}</h1>
                    <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
                </div>
                <div className="flex items-center gap-2.5">
                    <button
                        type="button"
                        onClick={() => setTimeframe((t) => (t === 'This week' ? 'Today' : 'This week'))}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                        <Calendar className="w-3.5 h-3.5 text-slate-500" />
                        <span>{timeframe}</span>
                    </button>
                    <button
                        type="button"
                        onClick={onPrimaryAction}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 shadow-xs"
                    >
                        <span>{primaryActionLabel}</span>
                    </button>
                </div>
            </div>

            {/* Main 2-Column Bento */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Left Column (8 cols) */}
                <div className="lg:col-span-8 space-y-5">
                    {/* 4 KPI Cards */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                        {kpis.map((kpi, idx) => {
                            const Icon = KPI_ICON_MAP[kpi.icon];
                            const tone = KPI_TONE_MAP[kpi.tone || 'emerald'];
                            return (
                                <div key={idx} className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-2xs flex flex-col justify-between gap-3">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-xs font-medium text-slate-500 truncate">{kpi.label}</span>
                                        <div className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${tone}`}>
                                            <Icon className="w-3.5 h-3.5" />
                                        </div>
                                    </div>
                                    <div className="text-2xl font-bold text-slate-900">{kpi.value}</div>
                                </div>
                            );
                        })}
                    </div>

                    {/* Requiring Review / Action Carousel */}
                    <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-2xs">
                        <div className="flex items-center justify-between mb-4">
                            <div className="flex items-center gap-2.5">
                                <h2 className="text-sm font-semibold text-slate-900">{carouselTitle}</h2>
                                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
                                    {carouselCount}
                                </span>
                                <div className="flex items-center gap-1 ml-1">
                                    <button
                                        type="button"
                                        onClick={() => setCarouselPage((p) => Math.max(0, p - 1))}
                                        disabled={carouselPage === 0}
                                        className="w-6 h-6 rounded-full border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                                    >
                                        <ChevronLeft className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setCarouselPage((p) => Math.min(maxPages - 1, p + 1))}
                                        disabled={carouselPage >= maxPages - 1}
                                        className="w-6 h-6 rounded-full border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                                    >
                                        <ChevronRight className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={onViewAllCarousel}
                                className="inline-flex items-center gap-1 px-3 py-1 rounded-full border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                                <span>View All</span>
                                <ArrowRight className="w-3 h-3" />
                            </button>
                        </div>

                        {visibleCarousel.length === 0 ? (
                            <div className="h-24 flex items-center justify-center text-xs text-slate-400">
                                No pending items right now.
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                {visibleCarousel.map((item) => (
                                    <div
                                        key={item.id}
                                        onClick={item.onClick}
                                        className="bg-slate-50/80 hover:bg-slate-100/80 border border-slate-200/60 rounded-xl p-3.5 flex flex-col justify-between gap-3 cursor-pointer transition-colors"
                                    >
                                        <div className="flex items-center gap-2.5">
                                            <div className="w-9 h-9 rounded-full bg-white border border-slate-200 flex items-center justify-center text-xs font-bold text-slate-700 shrink-0">
                                                {item.title.charAt(0).toUpperCase()}
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-xs font-semibold text-slate-900 truncate">{item.title}</p>
                                                <p className="text-[11px] text-slate-500 truncate">{item.subtitle}</p>
                                            </div>
                                        </div>
                                        <div className="flex items-center justify-between text-[11px]">
                                            <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700 font-medium truncate max-w-[120px]">
                                                {item.tag}
                                            </span>
                                            <span className="text-slate-400">{item.date}</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Quick Actions */}
                    <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-2xs">
                        <h2 className="text-sm font-semibold text-slate-900 mb-3">Quick Actions</h2>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            {[
                                { label: 'Patients', desc: 'View & edit profiles', onClick: onViewAllCarousel },
                                { label: 'Primary Task', desc: primaryActionLabel, onClick: onPrimaryAction },
                                { label: 'Schedule', desc: 'Today & upcoming', onClick: onViewChartDetails },
                                { label: 'Billing', desc: 'OP & IVF ledger', onClick: onViewAllCarousel },
                            ].map((qa, i) => (
                                <button
                                    key={i}
                                    type="button"
                                    onClick={qa.onClick}
                                    className="text-left p-3.5 rounded-xl bg-slate-50/80 hover:bg-slate-100 border border-slate-200/60 transition-colors"
                                >
                                    <p className="text-xs font-semibold text-slate-900">{qa.label}</p>
                                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">{qa.desc}</p>
                                </button>
                            ))}
                        </div>
                    </div>
                </div>

                {/* Right Rail (4 cols) */}
                <div className="lg:col-span-4 space-y-5">
                    {/* Recent Activity */}
                    <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-2xs">
                        <div className="flex items-center justify-between mb-4">
                            <h2 className="text-sm font-semibold text-slate-900">Recent activity</h2>
                            {criticalCount > 0 && (
                                <span className="text-xs font-semibold text-rose-500">{criticalCount} critical</span>
                            )}
                        </div>
                        <div className="space-y-3.5">
                            {recentActivity.length === 0 ? (
                                <p className="text-xs text-slate-400 py-6 text-center">No recent activity.</p>
                            ) : (
                                recentActivity.slice(0, 5).map((act) => (
                                    <div key={act.id} className="flex items-start justify-between gap-3">
                                        <div className="flex items-start gap-2.5 min-w-0">
                                            <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${act.critical ? 'bg-rose-50 text-rose-500' : 'bg-slate-50 text-slate-500'}`}>
                                                {act.critical ? <AlertTriangle className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-xs font-semibold text-slate-800 truncate">{act.title}</p>
                                                <p className="text-[11px] text-slate-400 truncate">{act.subtitle}</p>
                                            </div>
                                        </div>
                                        <span className="text-[11px] text-slate-400 shrink-0">{act.time}</span>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

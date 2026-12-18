import React, { useMemo, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Settings2 } from 'lucide-react';

export interface TimelineScheduleItem {
    id: string;
    title: string;
    timeLabel?: string;
    startHour: number; // e.g., 8.0 for 8:00 AM, 9.5 for 9:30 AM
    durationHours: number;
    accentColor: 'indigo' | 'rose' | 'emerald' | 'amber';
}

interface LabCalendarTimelineProps {
    items: TimelineScheduleItem[];
    title?: string;
}

const ACCENT_STYLES: Record<TimelineScheduleItem['accentColor'], string> = {
    indigo: 'border-l-indigo-500 bg-indigo-50/70 text-slate-800',
    rose: 'border-l-rose-400 bg-rose-50/70 text-slate-800',
    emerald: 'border-l-emerald-500 bg-emerald-50/70 text-slate-800',
    amber: 'border-l-amber-500 bg-amber-50/70 text-slate-800',
};

const HOURS = [8, 9, 10, 11, 12, 13, 14];

export const LabCalendarTimeline: React.FC<LabCalendarTimelineProps> = ({
    items,
    title = 'Treatment & Lab Calendar',
}) => {
    const [dayOffset, setDayOffset] = useState(0);

    const activeDateLabel = useMemo(() => {
        if (dayOffset === 0) return 'Today';
        const d = new Date();
        d.setDate(d.getDate() + dayOffset);
        return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    }, [dayOffset]);

    const minHour = 8;
    const totalHours = 6; // 8:00 AM -> 2:00 PM

    return (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-sm">
            {/* Header */}
            <div className="flex items-center justify-between mb-5">
                <div className="flex items-center gap-3">
                    <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
                    <div className="flex items-center gap-1">
                        <button
                            type="button"
                            onClick={() => setDayOffset((d) => d - 1)}
                            className="w-7 h-7 rounded-full border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50"
                        >
                            <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                            type="button"
                            onClick={() => setDayOffset((d) => d + 1)}
                            className="w-7 h-7 rounded-full border border-slate-200 flex items-center justify-center text-slate-600 hover:bg-slate-50"
                        >
                            <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => setDayOffset(0)}
                        className="w-8 h-8 rounded-full border border-slate-200 flex items-center justify-center text-slate-500 hover:bg-slate-50"
                        title="Reset to Today"
                    >
                        <Settings2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                        type="button"
                        onClick={() => setDayOffset(0)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                        <CalendarIcon className="w-3.5 h-3.5 text-slate-500" />
                        <span>{activeDateLabel}</span>
                    </button>
                </div>
            </div>

            {/* Timeline Grid */}
            <div className="relative overflow-x-auto">
                <div className="min-w-[640px]">
                    {/* Time-slot rows */}
                    <div className="relative min-h-[160px] py-2 space-y-2.5 border-b border-slate-100">
                        {/* Vertical dashed current-time marker */}
                        <div
                            className="absolute top-0 bottom-0 border-l border-dashed border-slate-300 pointer-events-none"
                            style={{ left: '42%' }}
                        />

                        {items.length === 0 ? (
                            <div className="h-32 flex items-center justify-center text-xs text-slate-400">
                                No scheduled treatments or lab events for this patient.
                            </div>
                        ) : (
                            items.map((item) => {
                                const clampedStart = Math.max(minHour, Math.min(minHour + totalHours - 0.5, item.startHour));
                                const leftPct = ((clampedStart - minHour) / totalHours) * 100;
                                const widthPct = Math.min(100 - leftPct, Math.max(16, (item.durationHours / totalHours) * 100));

                                return (
                                    <div key={item.id} className="relative h-9 flex items-center">
                                        <div
                                            style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                                            className={`absolute h-8 rounded-lg border-l-[3px] px-3 flex items-center justify-between text-xs font-medium shadow-2xs truncate ${ACCENT_STYLES[item.accentColor]}`}
                                        >
                                            <span className="truncate">{item.title}</span>
                                            {item.timeLabel && (
                                                <span className="text-[10px] text-slate-500 ml-2 shrink-0">{item.timeLabel}</span>
                                            )}
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>

                    {/* X-Axis Hour Labels */}
                    <div className="flex justify-between pt-2.5 text-[11px] text-slate-400 font-medium">
                        {HOURS.map((h) => (
                            <span key={h}>
                                {h > 12 ? `${h - 12}:00 PM` : h === 12 ? '12:00 PM' : `${h}:00 AM`}
                            </span>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
};

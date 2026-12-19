import React, { useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
    Activity,
    AlertTriangle,
    ArrowUpRight,
    Calendar,
    FileText,
    Mic,
    Paperclip,
    Plus,
    ScanLine,
    Send,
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
    carouselItems: RoleCarouselItem[];
    onViewAllCarousel?: () => void;
    weeklyBars: RoleWeeklyBar[];
    activities: RoleActivityItem[];
    onViewAllActivities?: () => void;
    roleLabel?: string;
}

interface ChatMessage {
    id: string;
    sender: 'user' | 'ai';
    author: string;
    text: string;
    time: string;
    attachmentId?: string;
}

const VerticalTickBar: React.FC<{ ratio: number; totalTicks?: number }> = ({
    ratio,
    totalTicks = 44,
}) => {
    const activeCount = Math.max(0, Math.min(totalTicks, Math.round(ratio * totalTicks)));
    return (
        <div className="flex items-center gap-[3px] w-full overflow-hidden pt-1">
            {Array.from({ length: totalTicks }).map((_, idx) => {
                const isActive = idx < activeCount;
                const isThreshold = idx === activeCount - 1 && activeCount > 0;
                return (
                    <span
                        key={idx}
                        className={`w-[2px] rounded-full transition-colors ${
                            isThreshold
                                ? 'h-6 bg-[#5EF29A]'
                                : isActive
                                ? 'h-4 bg-[#5EF29A]'
                                : 'h-4 bg-[#E5E7EB]'
                        }`}
                    />
                );
            })}
        </div>
    );
};

const SemiCircularGauge: React.FC<{ percent: number }> = ({ percent }) => {
    const clamped = Math.max(0, Math.min(100, percent));
    const radius = 56;
    const circumference = Math.PI * radius;
    const strokeDashoffset = circumference - (clamped / 100) * circumference;
    const angleRad = Math.PI - (clamped / 100) * Math.PI;
    const dotX = 70 + radius * Math.cos(angleRad);
    const dotY = 66 - radius * Math.sin(angleRad);

    return (
        <div className="relative flex flex-col items-center justify-center pt-1">
            <svg viewBox="0 0 140 76" className="w-36 h-20 overflow-visible">
                <path
                    d="M 14 66 A 56 56 0 0 1 126 66"
                    fill="none"
                    stroke="#ECEEF2"
                    strokeWidth="6"
                    strokeLinecap="round"
                />
                <path
                    d="M 14 66 A 56 56 0 0 1 126 66"
                    fill="none"
                    stroke="#5EF29A"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeDashoffset}
                />
                <circle cx={dotX} cy={dotY} r="4.5" fill="#0D0E10" stroke="#FFFFFF" strokeWidth="2" />
            </svg>
            <div className=" -mt-6 text-center">
                <span className="font-display text-2xl font-bold tracking-tight text-[#0D0E10]">
                    {clamped.toFixed(1)}
                    <sup className="text-xs font-semibold ml-0.5">%</sup>
                </span>
            </div>
        </div>
    );
};

const HybridSparkline: React.FC<{ bars: RoleWeeklyBar[]; accent?: boolean }> = ({
    bars,
    accent = false,
}) => {
    const maxVal = Math.max(1, ...bars.map((b) => Math.max(b.primary, b.secondary, 1)));
    const points = bars
        .map((b, i) => {
            const x = bars.length > 1 ? (i / (bars.length - 1)) * 100 : 50;
            const y = 36 - (b.primary / maxVal) * 28;
            return `${x},${y}`;
        })
        .join(' ');

    return (
        <div className="w-full pt-2">
            <div className="relative h-14 flex items-end justify-between gap-1.5">
                {bars.map((b, i) => {
                    const heightPct = Math.max(12, Math.round((b.primary / maxVal) * 100));
                    const isPeak = b.primary === maxVal && maxVal > 0;
                    return (
                        <div key={i} className="flex-1 flex flex-col items-center justify-end h-full">
                            <div
                                style={{ height: `${heightPct}%` }}
                                className={`w-[2px] rounded-full ${
                                    isPeak || accent ? 'bg-[#5EF29A]' : 'bg-[#0D0E10]/25'
                                }`}
                            />
                        </div>
                    );
                })}
                {bars.length > 1 && (
                    <svg
                        viewBox="0 0 100 40"
                        preserveAspectRatio="none"
                        className="absolute inset-0 w-full h-full pointer-events-none"
                    >
                        <polyline
                            fill="none"
                            stroke="#0D0E10"
                            strokeWidth="1.25"
                            strokeOpacity="0.65"
                            points={points}
                        />
                    </svg>
                )}
            </div>
            <div className="flex justify-between mt-1.5 text-[10px] text-[#8B929A]">
                <span>{bars[0]?.day || 'Mon'}</span>
                <span>{bars[bars.length - 1]?.day || 'Sun'}</span>
            </div>
        </div>
    );
};

export const RoleDashboardShell: React.FC<RoleDashboardProps> = ({
    userName,
    subtitle,
    primaryActionLabel,
    onPrimaryAction,
    kpis = [],
    carouselTitle,
    carouselItems = [],
    onViewAllCarousel,
    weeklyBars = [],
    activities = [],
    onViewAllActivities,
    roleLabel = 'Hospital Overview',
}) => {
    const [insightIdx, setInsightIdx] = useState(0);
    const [chatInput, setChatInput] = useState('');
    const [isSending, setIsSending] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const insights = [
        {
            title: 'Clinical Insights',
            headline: `${kpis[1]?.value ?? 0} OP appointments active`,
            detail: `${kpis[0]?.value ?? 0} total patients tracked across active clinic workflows.`,
        },
        {
            title: 'Queue & Triage',
            headline: `${kpis[2]?.value ?? 0} items pending review`,
            detail: subtitle,
        },
        {
            title: 'Operational Pulse',
            headline: `${activities.length} recent clinical events`,
            detail: 'Click to cycle live operational highlights.',
        },
    ];

    const currentInsight = insights[insightIdx % insights.length];

    const [messages, setMessages] = useState<ChatMessage[]>([
        {
            id: 'm1',
            sender: 'user',
            author: userName || 'Clinician',
            text: 'Can you summarize today’s OP queue and patient intake status?',
            time: '10:12',
            attachmentId: 'ID: #OP-LIVE',
        },
        {
            id: 'm2',
            sender: 'ai',
            author: 'Meda',
            text: `Currently tracking ${kpis[0]?.value ?? 0} patients with ${kpis[1]?.value ?? 0} active OP appointments and ${kpis[2]?.value ?? 0} pending items.`,
            time: '10:13',
        },
    ]);

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        e.target.value = '';
        const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        setMessages((prev) => [
            ...prev,
            { id: `u-${Date.now()}`, sender: 'user', author: userName || 'Clinician', text: `Uploaded ${file.name}`, time: now, attachmentId: file.name },
        ]);

        try {
            const buf = await file.arrayBuffer();
            const wb = XLSX.read(buf, { type: 'array' });
            const ws = wb.Sheets[wb.SheetNames[0]];
            const jsonRows: any[] = XLSX.utils.sheet_to_json(ws, { defval: '' });
            if (jsonRows.length === 0) {
                setMessages((prev) => [...prev, { id: `a-${Date.now()}`, sender: 'ai', author: 'Meda', text: `No rows found in ${file.name}.`, time: now }]);
                return;
            }
            const token = localStorage.getItem('token');
            const headers: Record<string, string> = {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
            };
            const firstKeys = Object.keys(jsonRows[0]).map((k) => k.toLowerCase());
            const isBilling = firstKeys.some((k) => /price|total|amount|service|bill|payment/.test(k));

            if (isBilling) {
                const mapped = jsonRows.map((r) => ({
                    patient_name: r.patient_name || r.patientName || r.Patient || r.name || r.Name || 'Unknown',
                    service_name: r.service_name || r.service || r.Service || 'OP Billing',
                    price: Number(r.price ?? r.Price ?? r.amount ?? r.Amount ?? r.total ?? r.Total ?? 0),
                    discount_pct: Number(r.discount_pct ?? r.disc ?? 0),
                    tax_pct: Number(r.tax_pct ?? r.tax ?? 0),
                    total: Number(r.total ?? r.Total ?? r.price ?? r.Price ?? r.amount ?? r.Amount ?? 0),
                    status: String(r.status || r.Status || 'paid').toLowerCase(),
                    payment_mode: String(r.payment_mode || r.mode || r.Mode || 'CASH').toUpperCase(),
                }));
                const res = await fetch('/api/v1/clinics/billing/batch-upsert', {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({ rows: mapped }),
                });
                const reply = res.ok
                    ? `Imported ${mapped.length} billing row(s) from ${file.name} into the Billing Ledger.`
                    : `Failed to import billing rows from ${file.name} (HTTP ${res.status}).`;
                setMessages((prev) => [...prev, { id: `a-${Date.now()}`, sender: 'ai', author: 'Meda', text: reply, time: now }]);
            } else {
                let created = 0;
                for (const r of jsonRows) {
                    const name = r.name || r.full_name || r.patient_name || r.Name || r.Patient;
                    if (!name) continue;
                    const res = await fetch('/api/v1/clinics/patients', {
                        method: 'POST',
                        headers,
                        body: JSON.stringify({ name, full_name: name, phone: String(r.phone || r.mobile || r.Phone || ''), gender: r.gender || r.Gender || 'Female' }),
                    });
                    if (res.ok) created++;
                }
                setMessages((prev) => [...prev, { id: `a-${Date.now()}`, sender: 'ai', author: 'Meda', text: `Imported ${created} patient(s) from ${file.name} into Patients Directory.`, time: now }]);
            }
        } catch {
            setMessages((prev) => [...prev, { id: `a-${Date.now()}`, sender: 'ai', author: 'Meda', text: `Could not parse ${file.name}.`, time: now }]);
        }
    };

    const handleSend = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        const trimmed = chatInput.trim();
        if (!trimmed || isSending) return;

        const userMsg: ChatMessage = {
            id: `u-${Date.now()}`,
            sender: 'user',
            author: userName || 'Clinician',
            text: trimmed,
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        };
        setMessages((prev) => [...prev, userMsg]);
        setChatInput('');
        setIsSending(true);

        try {
            const token = localStorage.getItem('token');
            const headers: Record<string, string> = {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
            };
            const lower = trimmed.toLowerCase();
            const isBillingQuery = /bill|revenue|pay|paid|due|invoice|amount|cash|upi|card|ledger/.test(lower);
            const isBedQuery = /bed|room|ward|admit|admission|occupancy/.test(lower);
            const isApptQuery = /appoint|schedule|slot|op\b|queue|visit|today/.test(lower);
            const isPatientQuery = /patient|mrn|uhid|total patients/.test(lower);

            let replyText = '';

            // Action 1: Create / Save Billing Record
            const billActionMatch = trimmed.match(/^(?:add|create|make|new|save)\s+(?:a\s+)?bill(?:ing)?\s+(?:for\s+)?([a-zA-Z\s]+?)\s+(\d+(?:\.\d+)?)(?:\s+(.+))?$/i);
            // Action 2: Add New Patient
            const patientActionMatch = trimmed.match(/^(?:add|create|register|new)\s+(?:a\s+)?patient\s+([a-zA-Z\s]+?)(?:\s+(\d{10}))?$/i);

            if (billActionMatch) {
                const pName = billActionMatch[1].trim();
                const amt = Number(billActionMatch[2]);
                const service = (billActionMatch[3] || 'OP Billing').trim();
                const saveRes = await fetch('/api/v1/clinics/billing/batch-upsert', {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({
                        rows: [{
                            patient_name: pName,
                            service_name: service,
                            price: amt,
                            discount_pct: 0,
                            tax_pct: 0,
                            total: amt,
                            status: 'paid',
                            payment_mode: 'CASH',
                        }],
                    }),
                });
                replyText = saveRes.ok
                    ? `Saved new bill for ${pName}: ₹${amt.toLocaleString()} (${service}, Paid via CASH).`
                    : `Could not save bill for ${pName} (HTTP ${saveRes.status}).`;
            } else if (patientActionMatch) {
                const pName = patientActionMatch[1].trim();
                const phone = patientActionMatch[2] || '';
                const patSaveRes = await fetch('/api/v1/clinics/patients', {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({ name: pName, full_name: pName, phone, mobile: phone }),
                });
                replyText = patSaveRes.ok
                    ? `Registered new patient: ${pName}${phone ? ` (${phone})` : ''}.`
                    : `Could not register patient ${pName} (HTTP ${patSaveRes.status}).`;
            } else if (isBillingQuery) {
                const billRes = await fetch('/api/v1/clinics/billing/ledger', { headers });
                if (billRes.ok) {
                    const billJson = await billRes.json();
                    const rows: any[] = billJson?.data || billJson?.rows || (Array.isArray(billJson) ? billJson : []);
                    const getAmt = (r: any) => Number(r.total ?? r.totalAmount ?? r.total_amount ?? r.grandTotal ?? r.net_amount ?? r.price ?? r.unit_price ?? r.amount ?? r.paid_amount ?? r.paidAmount ?? 0);
                    const tokens = lower.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 3 && !['what', 'the', 'amount', 'amout', 'paid', 'patient', 'bill', 'bills', 'billing', 'revenue', 'total', 'due', 'for', 'how', 'much'].includes(w));
                    const matchedRows = tokens.length > 0
                        ? rows.filter((r) => {
                            const pName = String(r.patient_name || r.patientName || '').toLowerCase();
                            return tokens.some((t) => pName.includes(t));
                        })
                        : [];
                    const targetRows = matchedRows.length > 0 ? matchedRows : rows;
                    const totalAmount = targetRows.reduce((s, r) => s + getAmt(r), 0);
                    const paidAmount = targetRows
                        .filter((r) => String(r.status || '').toLowerCase() === 'paid')
                        .reduce((s, r) => s + getAmt(r), 0);
                    const dueAmount = Math.max(0, totalAmount - paidAmount);
                    replyText = matchedRows.length > 0
                        ? `${matchedRows[0].patient_name || matchedRows[0].patientName}: ${matchedRows.length} bill(s) | Total: ₹${totalAmount.toLocaleString()} | Paid: ₹${paidAmount.toLocaleString()} | Due: ₹${dueAmount.toLocaleString()}.`
                        : `Billing Ledger: ${rows.length} total bills | Total Revenue: ₹${totalAmount.toLocaleString()} | Paid: ₹${paidAmount.toLocaleString()} | Due: ₹${dueAmount.toLocaleString()}.`;
                }
            } else if (isBedQuery) {
                const roomRes = await fetch('/api/v1/clinics/room-dashboard/summary', { headers });
                if (roomRes.ok) {
                    const rJson = await roomRes.json();
                    const d = rJson?.data || rJson || {};
                    replyText = `Rooms & Beds: ${d.occupied ?? 0} occupied, ${d.available ?? 0} available (Total: ${d.total ?? 0}).`;
                }
            } else if (isApptQuery) {
                const todayStr = new Date().toISOString().slice(0, 10);
                const apptRes = await fetch(`/api/v1/clinics/appointments?date=${todayStr}`, { headers });
                if (apptRes.ok) {
                    const aJson = await apptRes.json();
                    const list: any[] = aJson?.data || aJson?.appointments || (Array.isArray(aJson) ? aJson : []);
                    replyText = `Today's Appointments (${todayStr}): ${list.length} scheduled | ${kpis[1]?.value ?? list.length} active OP.`;
                }
            } else if (isPatientQuery) {
                const patRes = await fetch('/api/v1/clinics/patients?page=1&limit=5', { headers });
                if (patRes.ok) {
                    const pJson = await patRes.json();
                    const total = pJson?.total ?? pJson?.data?.total ?? kpis[0]?.value ?? 0;
                    replyText = `Patients Directory: ${total} total patients tracked in the clinic.`;
                }
            }

            if (!replyText) {
                const res = await fetch('/api/internal-assistant/chat', {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({ message: trimmed }),
                });
                if (res.ok) {
                    const data = await res.json();
                    replyText =
                        data?.reply ||
                        data?.response ||
                        data?.message ||
                        '';
                }
            }

            if (!replyText) {
                const [patRes, billRes, roomRes] = await Promise.allSettled([
                    fetch('/api/v1/clinics/patients?page=1&limit=1', { headers }),
                    fetch('/api/v1/clinics/billing/ledger', { headers }),
                    fetch('/api/v1/clinics/room-dashboard/summary', { headers }),
                ]);
                let totalPatients = kpis[0]?.value ?? 0;
                if (patRes.status === 'fulfilled' && patRes.value.ok) {
                    const pJson = await patRes.value.json();
                    totalPatients = pJson?.total ?? pJson?.data?.total ?? totalPatients;
                }
                let billSummary = '';
                if (billRes.status === 'fulfilled' && billRes.value.ok) {
                    const bJson = await billRes.value.json();
                    const rows: any[] = bJson?.data || bJson?.rows || (Array.isArray(bJson) ? bJson : []);
                    const rev = rows.reduce((s, r) => s + Number(r.total ?? r.total_amount ?? r.price ?? r.amount ?? 0), 0);
                    billSummary = ` | Billing: ${rows.length} bills (₹${rev.toLocaleString()})`;
                }
                let roomSummary = '';
                if (roomRes.status === 'fulfilled' && roomRes.value.ok) {
                    const rJson = await roomRes.value.json();
                    const d = rJson?.data || rJson || {};
                    roomSummary = ` | Rooms: ${d.occupied ?? 0}/${d.total ?? 0} occupied`;
                }
                replyText = `Live Clinic Summary — Patients: ${totalPatients} | Active OP: ${kpis[1]?.value ?? 0} | Pending: ${kpis[2]?.value ?? 0}${billSummary}${roomSummary}.`;
            }

            setMessages((prev) => [
                ...prev,
                {
                    id: `a-${Date.now()}`,
                    sender: 'ai',
                    author: 'Meda',
                    text: replyText,
                    time: new Date().toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                    }),
                },
            ]);
        } catch {
            setMessages((prev) => [
                ...prev,
                {
                    id: `a-${Date.now()}`,
                    sender: 'ai',
                    author: 'Meda',
                    text: `Live snapshot: ${kpis[0]?.value ?? 0} patients, ${kpis[1]?.value ?? 0} active appointments.`,
                    time: new Date().toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                    }),
                },
            ]);
        } finally {
            setIsSending(false);
        }
    };

    const renderKpiIcon = (icon: RoleKpiCard['icon']) => {
        switch (icon) {
            case 'users':
                return <Users className="w-4 h-4 text-[#8B929A]" />;
            case 'calendar':
                return <Calendar className="w-4 h-4 text-[#8B929A]" />;
            case 'file':
                return <FileText className="w-4 h-4 text-[#8B929A]" />;
            case 'alert':
                return <AlertTriangle className="w-4 h-4 text-[#8B929A]" />;
            default:
                return <Activity className="w-4 h-4 text-[#8B929A]" />;
        }
    };

    const kpi0 = kpis[0] || { label: 'Patients', value: 0, icon: 'users' as const };
    const kpi1 = kpis[1] || { label: 'Appointments', value: 0, icon: 'calendar' as const };
    const kpi2 = kpis[2] || { label: 'Pending', value: 0, icon: 'file' as const };

    const footerCards = carouselItems.slice(0, 3);

    return (
        <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 py-5 bg-[#F4F5F7] text-[#0D0E10]">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                {/* Left 8 Columns: Hero + KPIs + Trends + Footer */}
                <div className="lg:col-span-8 flex flex-col gap-5">
                    {/* Hero Row */}
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                        <div className="md:col-span-4">
                            <p className="text-[11px] font-medium text-[#8B929A] mb-1">
                                {subtitle}
                            </p>
                            <h1 className="font-display text-3xl sm:text-[32px] font-bold tracking-tight text-[#0D0E10] leading-tight">
                                {roleLabel}
                            </h1>
                        </div>

                        {/* Interactive Stacked Frosted Mint-Green Clinical Insights */}
                        <div className="md:col-span-5 relative h-28 flex items-center justify-center">
                            <div
                                aria-hidden="true"
                                className="absolute inset-x-6 top-3 h-24 rounded-3xl border border-white/60 backdrop-blur-md translate-x-4 translate-y-1.5 scale-[0.94] opacity-55 pointer-events-none"
                                style={{
                                    background:
                                        'linear-gradient(135deg, rgba(108,245,163,0.65), rgba(189,252,212,0.45))',
                                }}
                            />
                            <div
                                aria-hidden="true"
                                className="absolute inset-x-3 top-2 h-24 rounded-3xl border border-white/60 backdrop-blur-md translate-x-2 translate-y-0.5 scale-[0.97] opacity-75 pointer-events-none"
                                style={{
                                    background:
                                        'linear-gradient(135deg, rgba(108,245,163,0.75), rgba(189,252,212,0.55))',
                                }}
                            />
                            <button
                                type="button"
                                onClick={() => setInsightIdx((i) => (i + 1) % insights.length)}
                                className="relative w-full rounded-3xl bg-gradient-to-br from-[#6BF5A3]/85 via-[#8EF8B9]/75 to-[#D4FDE5]/65 backdrop-blur-xl border border-white/60 shadow-[0_12px_32px_rgba(94,242,154,0.18)] p-6 text-left transition-transform active:scale-[0.99] flex flex-col justify-between"
                                title="Click to cycle insights"
                            >
                                <div className="flex items-center justify-between">
                                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0D0E10]">
                                        <Sparkles className="w-3.5 h-3.5" />
                                        {currentInsight.title}
                                    </span>
                                    <ArrowUpRight className="w-3.5 h-3.5 text-[#0D0E10]/70" />
                                </div>
                                <div>
                                    <p className="font-display text-sm font-bold text-[#0D0E10] leading-snug">
                                        {currentInsight.headline}
                                    </p>
                                    <p className="text-[11px] text-[#0D0E10]/75 truncate">
                                        {currentInsight.detail}
                                    </p>
                                </div>
                            </button>
                        </div>

                        {/* Date Range + Primary Action Pill */}
                        <div className="md:col-span-3 flex items-center md:justify-end gap-2 flex-wrap">
                            <button
                                type="button"
                                onClick={onViewAllActivities}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white border border-[rgba(13,14,16,0.04)] text-xs font-medium text-[#0D0E10] hover:bg-slate-50 transition-colors"
                            >
                                <Calendar className="w-3.5 h-3.5 text-[#8B929A]" />
                                This week
                            </button>
                            <button
                                type="button"
                                onClick={onPrimaryAction}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0D0E10] text-white text-xs font-semibold hover:bg-neutral-800 transition-colors"
                            >
                                {primaryActionLabel}
                            </button>
                        </div>
                    </div>

                    {/* KPI Row (3 Equal Cards) */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                        {/* Card 1: Patients + Vertical Tick Bar */}
                        <div className="bg-white rounded-3xl border border-[rgba(13,14,16,0.04)] p-5 flex flex-col justify-between min-h-[164px]">
                            <div className="flex items-center justify-between">
                                <span className="inline-flex items-center gap-2 text-xs font-medium text-[#0D0E10]">
                                    {renderKpiIcon(kpi0.icon)}
                                    {kpi0.label}
                                </span>
                                <button
                                    type="button"
                                    onClick={onViewAllCarousel}
                                    className="text-[#8B929A] hover:text-[#0D0E10]"
                                >
                                    <ArrowUpRight className="w-4 h-4" />
                                </button>
                            </div>
                            <div className="my-2">
                                <div className="font-display text-3xl font-bold tracking-tight text-[#0D0E10]">
                                    {kpi0.value}
                                </div>
                                <p className="text-[11px] text-[#8B929A] mt-0.5">
                                    Active records in clinic
                                </p>
                            </div>
                            <VerticalTickBar
                                ratio={
                                    Number(kpi0.value || 0) > 0
                                        ? Math.min(1, Number(kpi0.value) / (Number(kpi0.value) + 50))
                                        : 0
                                }
                            />
                        </div>

                        {/* Card 2: Semi-Circular Gauge */}
                        <div className="bg-white rounded-3xl border border-[rgba(13,14,16,0.04)] p-5 flex flex-col justify-between min-h-[164px]">
                            <div className="flex items-center justify-between">
                                <span className="inline-flex items-center gap-2 text-xs font-medium text-[#0D0E10]">
                                    {renderKpiIcon(kpi1.icon)}
                                    {kpi1.label}
                                </span>
                                <span className="text-[11px] font-medium text-[#8B929A]">
                                    {kpi1.value} active
                                </span>
                            </div>
                            <SemiCircularGauge
                                percent={
                                    Number(kpi1.value || 0) > 0
                                        ? Math.min(100, (Number(kpi1.value) / Math.max(20, Number(kpi1.value))) * 100)
                                        : 0
                                }
                            />
                        </div>

                        {/* Card 3: Pending / Alerts + Vertical Tick Bar */}
                        <div className="bg-white rounded-3xl border border-[rgba(13,14,16,0.04)] p-5 flex flex-col justify-between min-h-[164px]">
                            <div className="flex items-center justify-between">
                                <span className="inline-flex items-center gap-2 text-xs font-medium text-[#0D0E10]">
                                    {renderKpiIcon(kpi2.icon)}
                                    {kpi2.label}
                                </span>
                                <button
                                    type="button"
                                    onClick={onViewAllActivities}
                                    className="text-[#8B929A] hover:text-[#0D0E10]"
                                >
                                    <ArrowUpRight className="w-4 h-4" />
                                </button>
                            </div>
                            <div className="my-2">
                                <div className="font-display text-3xl font-bold tracking-tight text-[#0D0E10]">
                                    {kpi2.value}
                                </div>
                                <p className="text-[11px] text-[#8B929A] mt-0.5">
                                    Awaiting action today
                                </p>
                            </div>
                            <VerticalTickBar
                                ratio={
                                    Number(kpi0.value || 0) > 0
                                        ? Math.min(1, Number(kpi2.value || 0) / Number(kpi0.value))
                                        : 0
                                }
                            />
                        </div>
                    </div>

                    {/* Trend Row (2 Equal Cards) */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                        <div className="bg-white rounded-3xl border border-[rgba(13,14,16,0.04)] p-5 flex flex-col justify-between">
                            <div className="flex items-center justify-between mb-2">
                                <span className="text-xs font-medium text-[#0D0E10]">
                                    Weekly OP Flow
                                </span>
                                <button
                                    type="button"
                                    onClick={onViewAllActivities}
                                    className="text-[#8B929A] hover:text-[#0D0E10]"
                                >
                                    <ArrowUpRight className="w-4 h-4" />
                                </button>
                            </div>
                            <div className="flex items-baseline justify-between mb-1">
                                <span className="font-display text-2xl font-bold tracking-tight text-[#0D0E10]">
                                    {weeklyBars.reduce((acc, b) => acc + b.primary, 0)}
                                </span>
                                <span className="text-[11px] text-[#8B929A]">7-day volume</span>
                            </div>
                            <HybridSparkline bars={weeklyBars} accent />
                        </div>

                        <div className="bg-white rounded-3xl border border-[rgba(13,14,16,0.04)] p-5 flex flex-col justify-between">
                            <div className="flex items-center justify-between mb-2">
                                <span className="text-xs font-medium text-[#0D0E10]">
                                    {carouselTitle}
                                </span>
                                <button
                                    type="button"
                                    onClick={onViewAllCarousel}
                                    className="text-[#8B929A] hover:text-[#0D0E10]"
                                >
                                    <ArrowUpRight className="w-4 h-4" />
                                </button>
                            </div>
                            <div className="flex items-baseline justify-between mb-1">
                                <span className="font-display text-2xl font-bold tracking-tight text-[#0D0E10]">
                                    {carouselItems.length}
                                </span>
                                <span className="text-[11px] text-[#8B929A]">Active items</span>
                            </div>
                            <HybridSparkline
                                bars={weeklyBars.map((b) => ({
                                    ...b,
                                    primary: b.secondary || b.primary,
                                }))}
                            />
                        </div>
                    </div>

                    {/* Footer Strip: 3 Compact Profile / Quick-Access Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        {footerCards.length > 0 ? (
                            footerCards.map((item) => (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={item.onClick || onViewAllCarousel}
                                    className="bg-white rounded-3xl border border-[rgba(13,14,16,0.04)] p-4 flex items-center justify-between text-left hover:bg-slate-50/70 transition-colors"
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div className="w-9 h-9 rounded-full bg-[#F4F5F7] flex items-center justify-center text-xs font-bold text-[#0D0E10] shrink-0">
                                            {item.title.slice(0, 2).toUpperCase()}
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-xs font-semibold text-[#0D0E10] truncate">
                                                {item.title}
                                            </p>
                                            <p className="text-[11px] text-[#8B929A] truncate">
                                                {item.subtitle}
                                            </p>
                                        </div>
                                    </div>
                                    <ArrowUpRight className="w-4 h-4 text-[#8B929A] shrink-0 ml-2" />
                                </button>
                            ))
                        ) : (
                            <div className="sm:col-span-3 bg-white rounded-3xl border border-[rgba(13,14,16,0.04)] p-4 text-xs text-[#8B929A]">
                                No active queue items to display.
                            </div>
                        )}
                    </div>
                </div>

                {/* Right 4 Columns: Docked Clinical AI Sidebar */}
                <div className="lg:col-span-4 bg-white rounded-3xl border border-[rgba(13,14,16,0.04)] p-5 flex flex-col justify-between min-h-[540px]">
                    <div>
                        <div className="flex items-center justify-between pb-4 border-b border-[rgba(13,14,16,0.04)]">
                            <div className="flex items-center gap-2">
                                <Sparkles className="w-4 h-4 text-[#5EF29A]" />
                                <h2 className="font-display text-sm font-bold text-[#0D0E10]">
                                    Clinical AI
                                </h2>
                            </div>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setMessages([])}
                                    className="px-2.5 py-1 rounded-full bg-[#F4F5F7] text-[11px] font-medium text-[#8B929A] hover:text-[#0D0E10] hover:bg-slate-200/70 transition-colors"
                                >
                                    Clear Chat
                                </button>
                                <span className="text-[11px] font-medium text-[#8B929A]">Meda</span>
                            </div>
                        </div>

                        <div className="py-4 space-y-4 max-h-[380px] overflow-y-auto pr-1">
                            {messages.map((msg) => (
                                <div key={msg.id} className="space-y-1.5">
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-2">
                                            <span
                                                className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold ${
                                                    msg.sender === 'ai'
                                                        ? 'bg-[#5EF29A] text-[#0D0E10]'
                                                        : 'bg-[#0D0E10] text-white'
                                                }`}
                                            >
                                                {msg.sender === 'ai' ? 'M' : msg.author.slice(0, 1).toUpperCase()}
                                            </span>
                                            <span className="text-xs font-semibold text-[#0D0E10]">
                                                {msg.author}
                                            </span>
                                        </div>
                                        <span className="text-[10px] text-[#8B929A]">{msg.time}</span>
                                    </div>
                                    <p className="text-xs text-[#0D0E10]/85 leading-relaxed pl-8">
                                        {msg.text}
                                    </p>
                                    {msg.attachmentId && (
                                        <div className="pl-8">
                                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F4F5F7] text-[11px] font-medium text-[#0D0E10]">
                                                <Paperclip className="w-3 h-3 text-[#8B929A]" />
                                                {msg.attachmentId}
                                            </span>
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="pt-3 border-t border-[rgba(13,14,16,0.04)] space-y-3">
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept=".xlsx,.xls,.csv"
                            onChange={handleFileUpload}
                            className="hidden"
                        />
                        <div className="flex items-center gap-2 flex-wrap">
                            {[
                                { label: 'Files', icon: FileText, onClick: () => fileInputRef.current?.click() },
                                { label: 'Scans', icon: ScanLine, onClick: () => setChatInput((prev) => `${prev ? prev + ' ' : ''}[Scans]`) },
                                { label: 'Voice Note', icon: Mic, onClick: () => setChatInput((prev) => `${prev ? prev + ' ' : ''}[Voice Note]`) },
                            ].map(({ label, icon: Icon, onClick }) => (
                                <button
                                    key={label}
                                    type="button"
                                    onClick={onClick}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F4F5F7] text-[11px] font-medium text-[#0D0E10] hover:bg-slate-200/70 transition-colors"
                                >
                                    <Icon className="w-3 h-3 text-[#8B929A]" />
                                    {label}
                                </button>
                            ))}
                        </div>

                        <form onSubmit={handleSend} className="flex items-center gap-2">
                            <input
                                type="text"
                                value={chatInput}
                                onChange={(e) => setChatInput(e.target.value)}
                                placeholder="Enter your Clinical AI Request"
                                className="flex-1 bg-[#F4F5F7] rounded-full px-4 py-2.5 text-xs text-[#0D0E10] placeholder:text-[#8B929A] focus:outline-none focus:ring-1 focus:ring-[#0D0E10]/20"
                            />
                            <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                className="w-9 h-9 rounded-full bg-[#F4F5F7] flex items-center justify-center text-[#0D0E10] hover:bg-slate-200/70 transition-colors shrink-0"
                                title="Upload Excel/CSV"
                            >
                                <Plus className="w-4 h-4" />
                            </button>
                            <button
                                type="submit"
                                disabled={isSending}
                                className="w-9 h-9 rounded-full bg-[#0D0E10] flex items-center justify-center text-white hover:bg-neutral-800 transition-colors shrink-0 disabled:opacity-50"
                                title="Send"
                            >
                                <Send className="w-3.5 h-3.5" />
                            </button>
                        </form>
                    </div>
                </div>
            </div>
        </div>
    );
};

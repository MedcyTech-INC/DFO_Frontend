import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import toast from 'react-hot-toast';
import { Bot, Download, Loader2, Send, Sparkles, Trash2, X } from 'lucide-react';
import { useLocation } from 'react-router-dom';

interface ChartPayload {
    type: 'bar' | 'line';
    title: string;
    labels: string[];
    values: number[];
}

interface TablePayload {
    columns: string[];
    rows: Array<Array<string | number | null>>;
}

interface CopilotMessage {
    id: string;
    role: 'user' | 'assistant';
    content: string;
    chart?: ChartPayload;
    table?: TablePayload;
    tools_used?: string[];
}

const RAW_COPILOT_URL = String(import.meta.env.VITE_COPILOT_URL ?? '').trim();
const COPILOT_ENABLED =
    Boolean(RAW_COPILOT_URL) &&
    !['false', 'disabled', 'off', 'none'].includes(RAW_COPILOT_URL.toLowerCase());
const COPILOT_BASE_URL = RAW_COPILOT_URL.replace(/\/+$/, '');

function renderInline(text: string): React.ReactNode {
    const parts = String(text || '').split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
    return parts.map((part, pIdx) => {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
            return <strong key={pIdx} className="font-bold text-slate-900">{part.slice(2, -2)}</strong>;
        }
        if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
            return <code key={pIdx} className="px-1 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-[11px]">{part.slice(1, -1)}</code>;
        }
        if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
            return <em key={pIdx} className="italic">{part.slice(1, -1)}</em>;
        }
        return <React.Fragment key={pIdx}>{part}</React.Fragment>;
    });
}

function isMarkdownTableSeparator(line: string): boolean {
    const t = line.trim();
    return t.startsWith('|') && /^\|[\s:-]+(\|[\s:-]+)*\|?$/.test(t);
}

function parsePipeCells(line: string): string[] {
    return line
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim());
}

function renderFormattedText(text: string, hasStructuredTable = false): React.ReactNode {
    const lines = String(text || '').split('\n');
    const blocks: React.ReactNode[] = [];
    let i = 0;

    while (i < lines.length) {
        const line = lines[i];
        const trimmed = line.trim();

        // Markdown table block
        if (trimmed.startsWith('|') && i + 1 < lines.length && isMarkdownTableSeparator(lines[i + 1])) {
            const headers = parsePipeCells(lines[i]);
            i += 2;
            const rows: string[][] = [];
            while (i < lines.length && lines[i].trim().startsWith('|')) {
                rows.push(parsePipeCells(lines[i]));
                i++;
            }
            if (!hasStructuredTable && headers.length > 0) {
                blocks.push(
                    <div key={`tbl-${i}`} className="my-2 overflow-x-auto border border-slate-200 rounded-lg">
                        <table className="w-full text-[10px] text-left border-collapse">
                            <thead className="bg-slate-100 text-slate-600">
                                <tr>
                                    {headers.map((h, idx) => (
                                        <th key={idx} className="px-2 py-1 font-bold whitespace-nowrap">{renderInline(h)}</th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 bg-white">
                                {rows.map((r, rIdx) => (
                                    <tr key={rIdx}>
                                        {r.map((cell, cIdx) => (
                                            <td key={cIdx} className="px-2 py-1 whitespace-nowrap">{renderInline(cell)}</td>
                                        ))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>,
                );
            }
            continue;
        }

        if (!trimmed) {
            i++;
            continue;
        }

        // Headings
        const headingMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
        if (headingMatch) {
            blocks.push(
                <div key={`h-${i}`} className="font-bold text-slate-900 mt-2 first:mt-0">
                    {renderInline(headingMatch[1])}
                </div>,
            );
            i++;
            continue;
        }

        // Bullet list item (* or -)
        const bulletMatch = trimmed.match(/^[-*]\s+(.+)$/);
        if (bulletMatch) {
            blocks.push(
                <div key={`b-${i}`} className="flex items-start gap-1.5 pl-1 mt-1">
                    <span className="text-emerald-600 font-bold leading-5">•</span>
                    <div className="flex-1 min-w-0">{renderInline(bulletMatch[1])}</div>
                </div>,
            );
            i++;
            continue;
        }

        // Numbered list item
        const numMatch = trimmed.match(/^(\d+\.)\s+(.+)$/);
        if (numMatch) {
            blocks.push(
                <div key={`n-${i}`} className="flex items-start gap-1.5 pl-1 mt-1">
                    <span className="font-bold text-slate-600 shrink-0">{numMatch[1]}</span>
                    <div className="flex-1 min-w-0">{renderInline(numMatch[2])}</div>
                </div>,
            );
            i++;
            continue;
        }

        blocks.push(
            <div key={`p-${i}`} className={blocks.length > 0 ? 'mt-1.5' : undefined}>
                {renderInline(trimmed)}
            </div>,
        );
        i++;
    }

    return blocks;
}

function InlineChart({ chart }: { chart: ChartPayload }) {
    const maxVal = Math.max(1, ...(chart.values || []).map((v) => Math.abs(Number(v) || 0)));
    return (
        <div className="mt-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="text-[11px] font-bold text-slate-700">{chart.title}</div>
            {chart.type === 'line' && chart.values.length > 1 ? (
                <svg viewBox="0 0 260 90" className="w-full h-24 overflow-visible">
                    <polyline
                        fill="none"
                        stroke="#059669"
                        strokeWidth="2.5"
                        points={chart.values
                            .map((val, idx) => {
                                const x = (idx / Math.max(1, chart.values.length - 1)) * 240 + 10;
                                const y = 75 - (Math.max(0, Number(val) || 0) / maxVal) * 60;
                                return `${x},${y}`;
                            })
                            .join(' ')}
                    />
                    {chart.values.map((val, idx) => {
                        const x = (idx / Math.max(1, chart.values.length - 1)) * 240 + 10;
                        const y = 75 - (Math.max(0, Number(val) || 0) / maxVal) * 60;
                        return <circle key={idx} cx={x} cy={y} r="3" fill="#059669" />;
                    })}
                </svg>
            ) : (
                <div className="space-y-1.5">
                    {(chart.labels || []).map((label, idx) => {
                        const val = Number(chart.values?.[idx] || 0);
                        const pct = Math.max(2, Math.round((Math.abs(val) / maxVal) * 100));
                        return (
                            <div key={idx} className="space-y-0.5">
                                <div className="flex justify-between text-[10px] text-slate-600">
                                    <span className="truncate max-w-[140px]">{label}</span>
                                    <span className="font-bold text-slate-800">{val.toLocaleString('en-IN')}</span>
                                </div>
                                <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                                    <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${pct}%` }} />
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

function exportCopilotTable(table: TablePayload) {
    const objects = (table.rows || []).map((row) => {
        const obj: Record<string, any> = {};
        table.columns.forEach((col, idx) => {
            obj[col] = row[idx] ?? '';
        });
        return obj;
    });
    const ws = XLSX.utils.json_to_sheet(objects);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Copilot');
    XLSX.writeFile(wb, `opdesk-v2-copilot-${new Date().toISOString().slice(0, 10)}.xlsx`);
    toast.success('Exported table to .xlsx');
}

export const V2CopilotDrawer: React.FC<{ user: any }> = ({ user }) => {
    if (!COPILOT_ENABLED) return null;

    const location = useLocation();
    const [open, setOpen] = useState(false);
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(false);
    const listEndRef = useRef<HTMLDivElement>(null);

    const activeClinicId = localStorage.getItem('activeClinicId') || user?.clinic_id || 'default';
    const storageKey = useMemo(
        () => `copilot:${user?.id || 'anon'}:${activeClinicId}`,
        [user?.id, activeClinicId],
    );

    const [messages, setMessages] = useState<CopilotMessage[]>(() => {
        try {
            const raw = sessionStorage.getItem(storageKey);
            return raw ? JSON.parse(raw) : [];
        } catch {
            return [];
        }
    });

    useEffect(() => {
        try {
            const raw = sessionStorage.getItem(storageKey);
            setMessages(raw ? JSON.parse(raw) : []);
        } catch {
            setMessages([]);
        }
    }, [storageKey]);

    useEffect(() => {
        try {
            sessionStorage.setItem(storageKey, JSON.stringify(messages));
        } catch {
            // ignore quota issues
        }
        listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, storageKey, open]);

    const sendQuestion = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        const question = input.trim();
        if (!question || loading) return;

        const userMsg: CopilotMessage = {
            id: `${Date.now()}-u`,
            role: 'user',
            content: question,
        };
        const nextMessages = [...messages, userMsg];
        setMessages(nextMessages);
        setInput('');
        setLoading(true);

        try {
            const token = localStorage.getItem('token') || '';
            const res = await fetch(`${COPILOT_BASE_URL}/ask`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify({
                    question,
                    clinic_id: activeClinicId !== 'default' ? activeClinicId : undefined,
                    ui_context: {
                        route: location.pathname,
                        page: location.pathname.replace('/v2/', '') || 'dashboard',
                    },
                    history: messages.slice(-8).map((m) => ({ role: m.role, content: m.content })),
                }),
            });

            const json = await res.json();
            if (!res.ok || !json?.success) {
                throw new Error(json?.error || `HTTP ${res.status}`);
            }

            setMessages((prev) => [
                ...prev,
                {
                    id: `${Date.now()}-a`,
                    role: 'assistant',
                    content: json.answer || 'Done.',
                    chart: json.chart,
                    table: json.table,
                    tools_used: json.tools_used,
                },
            ]);
        } catch (err: any) {
            setMessages((prev) => [
                ...prev,
                {
                    id: `${Date.now()}-err`,
                    role: 'assistant',
                    content: `Error: ${err?.message || 'Could not reach DFO_Copilot'}`,
                },
            ]);
        } finally {
            setLoading(false);
        }
    };

    const clearHistory = () => {
        setMessages([]);
        try {
            sessionStorage.removeItem(storageKey);
        } catch {
            // ignore
        }
    };

    return (
        <>
            {/* Floating Toggle Button */}
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                className="fixed bottom-5 right-5 z-40 flex items-center gap-2 px-4 py-2.5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-lg border border-slate-700"
            >
                <Sparkles size={14} className="text-emerald-400" />
                {open ? 'Close Copilot' : 'OPDESK Copilot'}
            </button>

            {/* Drawer */}
            {open && (
                <div
                    className="fixed bottom-16 right-5 z-50 w-[420px] max-w-[calc(100vw-2rem)] h-[540px] max-h-[calc(100vh-6rem)] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
                    style={{ maxHeight: 'calc(100vh - 6rem)' }}
                >
                    <div className="shrink-0 px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
                        <div className="flex items-center gap-2">
                            <Bot size={16} className="text-emerald-400" />
                            <div>
                                <div className="text-xs font-extrabold leading-tight">OPDESK v2 Copilot</div>
                                <div className="text-[10px] text-slate-400 capitalize">
                                    Read-only · {user?.role || 'Staff'}
                                </div>
                            </div>
                        </div>
                        <div className="flex items-center gap-1">
                            {messages.length > 0 && (
                                <button
                                    type="button"
                                    onClick={clearHistory}
                                    title="Clear chat"
                                    className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
                                >
                                    <Trash2 size={14} />
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => setOpen(false)}
                                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
                            >
                                <X size={15} />
                            </button>
                        </div>
                    </div>

                    <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 space-y-3 bg-slate-50">
                        {messages.length === 0 && (
                            <div className="text-xs text-slate-500 bg-white border border-slate-200 rounded-xl p-3 space-y-1.5">
                                <div className="font-bold text-slate-700">Ask anything allowed for your role:</div>
                                <p>• "What are today's OP visits?"</p>
                                <p>• "Show pending patient dues"</p>
                                <p>• "Compare collections vs expenses this month"</p>
                            </div>
                        )}

                        {messages.map((m) => (
                            <div
                                key={m.id}
                                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                            >
                                <div
                                    className={`max-w-[92%] rounded-2xl px-3 py-2 text-xs break-words ${
                                        m.role === 'user'
                                            ? 'bg-slate-900 text-white whitespace-pre-wrap'
                                            : 'bg-white border border-slate-200 text-slate-800'
                                    }`}
                                >
                                    <div>
                                        {m.role === 'user'
                                            ? m.content
                                            : renderFormattedText(m.content, Boolean(m.table?.rows?.length))}
                                    </div>
                                    {m.chart && <InlineChart chart={m.chart} />}
                                    {m.table && m.table.rows?.length > 0 && (
                                        <div className="mt-2 space-y-1.5">
                                            <div className="flex items-center justify-between">
                                                <span className="text-[10px] font-bold text-slate-500 uppercase">
                                                    {m.table.rows.length} row(s)
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => exportCopilotTable(m.table!)}
                                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[10px] font-bold border border-emerald-200"
                                                >
                                                    <Download size={10} /> .xlsx
                                                </button>
                                            </div>
                                            <div className="overflow-x-auto max-h-40 border border-slate-200 rounded-lg">
                                                <table className="w-full text-[10px] text-left border-collapse">
                                                    <thead className="bg-slate-100 text-slate-600 sticky top-0">
                                                        <tr>
                                                            {m.table.columns.map((c, i) => (
                                                                <th key={i} className="px-2 py-1 font-bold whitespace-nowrap">{c}</th>
                                                            ))}
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y divide-slate-100 bg-white">
                                                        {m.table.rows.slice(0, 15).map((r, rIdx) => (
                                                            <tr key={rIdx}>
                                                                {r.map((cell, cIdx) => (
                                                                    <td key={cIdx} className="px-2 py-1 whitespace-nowrap">{String(cell ?? '')}</td>
                                                                ))}
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        ))}

                        {loading && (
                            <div className="flex items-start">
                                <div className="max-w-[90%] rounded-2xl px-3.5 py-2.5 bg-white border border-slate-200 text-slate-700 text-xs flex items-center gap-2 shadow-xs">
                                    <Loader2 size={14} className="animate-spin text-emerald-600 shrink-0" />
                                    <div>
                                        <div className="font-semibold text-slate-800">Analyzing clinic data...</div>
                                        <div className="text-[10px] text-slate-400">Running read-only RBAC query</div>
                                    </div>
                                </div>
                            </div>
                        )}
                        <div ref={listEndRef} />
                    </div>

                    <form onSubmit={sendQuestion} className="shrink-0 p-2.5 border-t border-slate-200 bg-white flex items-center gap-2">
                        <input
                            type="text"
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            placeholder="Ask OPDESK Copilot..."
                            className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white outline-none"
                        />
                        <button
                            type="submit"
                            disabled={loading || !input.trim()}
                            className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white"
                        >
                            <Send size={14} />
                        </button>
                    </form>
                </div>
            )}
        </>
    );
};

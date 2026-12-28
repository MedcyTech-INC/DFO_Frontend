import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2 } from 'lucide-react';

export interface SearchSelectOption {
    id: string;
    value: string;
    label: string;
    sublabel?: string;
    badge?: string;
    meta?: any;
}

interface SearchSelectInputProps {
    value: string;
    placeholder?: string;
    autoFocus?: boolean;
    className?: string;
    emptyText?: string;
    fetchOptions: (query: string) => Promise<SearchSelectOption[]>;
    onChange: (val: string) => void;
    onSelect: (option: SearchSelectOption) => void;
    onEnter?: () => void;
    onTab?: () => void;
    onEscape?: () => void;
    onBlur?: () => void;
}

export const SearchSelectInput: React.FC<SearchSelectInputProps> = ({
    value,
    placeholder,
    autoFocus,
    className,
    emptyText = 'No matches found',
    fetchOptions,
    onChange,
    onSelect,
    onEnter,
    onTab,
    onEscape,
    onBlur,
}) => {
    const inputRef = useRef<HTMLInputElement>(null);
    const requestSeqRef = useRef(0);
    const selectingRef = useRef(false);
    const [open, setOpen] = useState(false);
    const [options, setOptions] = useState<SearchSelectOption[]>([]);
    const [loading, setLoading] = useState(false);
    const [errorText, setErrorText] = useState<string | null>(null);
    const [activeIdx, setActiveIdx] = useState(-1);
    const [coords, setCoords] = useState<{
        left: number;
        top?: number;
        bottom?: number;
        width: number;
        maxHeight: number;
    } | null>(null);

    const updatePosition = useCallback(() => {
        const el = inputRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const spaceBelow = window.innerHeight - rect.bottom - 12;
        const spaceAbove = rect.top - 12;
        const openUpward = spaceBelow < 220 && spaceAbove > spaceBelow;
        const width = Math.max(rect.width, 280);
        const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));

        if (openUpward) {
            setCoords({
                left,
                bottom: window.innerHeight - rect.top + 4,
                width,
                maxHeight: Math.min(260, Math.max(120, spaceAbove)),
            });
        } else {
            setCoords({
                left,
                top: rect.bottom + 4,
                width,
                maxHeight: Math.min(260, Math.max(120, spaceBelow)),
            });
        }
    }, []);

    useLayoutEffect(() => {
        if (!open) return;
        updatePosition();
        window.addEventListener('scroll', updatePosition, true);
        window.addEventListener('resize', updatePosition);
        return () => {
            window.removeEventListener('scroll', updatePosition, true);
            window.removeEventListener('resize', updatePosition);
        };
    }, [open, updatePosition]);

    useEffect(() => {
        if (!open) return;
        const seq = ++requestSeqRef.current;
        const timer = setTimeout(async () => {
            try {
                setLoading(true);
                setErrorText(null);
                const results = await fetchOptions(value);
                if (requestSeqRef.current !== seq) return;
                setOptions(results);
                setActiveIdx(results.length > 0 ? 0 : -1);
            } catch (err: any) {
                if (requestSeqRef.current !== seq) return;
                setOptions([]);
                setActiveIdx(-1);
                setErrorText(err?.message || 'Search failed');
            } finally {
                if (requestSeqRef.current === seq) {
                    setLoading(false);
                }
            }
        }, 200);
        return () => clearTimeout(timer);
    }, [open, value, fetchOptions]);

    const handleSelect = (opt: SearchSelectOption) => {
        selectingRef.current = true;
        setOpen(false);
        onSelect(opt);
        setTimeout(() => {
            selectingRef.current = false;
        }, 0);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (!open) {
                setOpen(true);
                return;
            }
            if (options.length > 0) {
                setActiveIdx((prev) => (prev + 1) % options.length);
            }
            return;
        }
        if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (!open) {
                setOpen(true);
                return;
            }
            if (options.length > 0) {
                setActiveIdx((prev) => (prev <= 0 ? options.length - 1 : prev - 1));
            }
            return;
        }
        if (e.key === 'Enter') {
            e.preventDefault();
            if (open && activeIdx >= 0 && activeIdx < options.length) {
                handleSelect(options[activeIdx]);
                return;
            }
            setOpen(false);
            onEnter?.();
            return;
        }
        if (e.key === 'Escape') {
            if (open) {
                e.preventDefault();
                setOpen(false);
                return;
            }
            onEscape?.();
            return;
        }
        if (e.key === 'Tab') {
            setOpen(false);
            if (onTab) {
                e.preventDefault();
                onTab();
            }
        }
    };

    return (
        <>
            <input
                ref={inputRef}
                type="text"
                autoFocus={autoFocus}
                placeholder={placeholder}
                value={value}
                autoComplete="off"
                onFocus={() => setOpen(true)}
                onClick={() => setOpen(true)}
                onChange={(e) => {
                    onChange(e.target.value);
                    if (!open) setOpen(true);
                }}
                onKeyDown={handleKeyDown}
                onBlur={() => {
                    if (selectingRef.current) return;
                    setOpen(false);
                    onBlur?.();
                }}
                className={className}
            />
            {open &&
                coords &&
                createPortal(
                    <div
                        style={{
                            position: 'fixed',
                            left: coords.left,
                            top: coords.top,
                            bottom: coords.bottom,
                            width: coords.width,
                            maxHeight: coords.maxHeight,
                            zIndex: 9999,
                        }}
                        className="bg-white border border-slate-200 rounded-xl shadow-xl overflow-y-auto py-1 text-xs"
                    >
                        {loading ? (
                            <div className="px-3 py-2.5 text-slate-500 flex items-center gap-2">
                                <Loader2 size={13} className="animate-spin text-emerald-600" />
                                <span>Searching database...</span>
                            </div>
                        ) : errorText ? (
                            <div className="px-3 py-2.5 text-rose-600">{errorText}</div>
                        ) : options.length === 0 ? (
                            <div className="px-3 py-2.5 text-slate-400">{emptyText}</div>
                        ) : (
                            options.map((opt, idx) => (
                                <button
                                    key={opt.id}
                                    type="button"
                                    onMouseDown={(e) => {
                                        e.preventDefault();
                                        handleSelect(opt);
                                    }}
                                    onMouseEnter={() => setActiveIdx(idx)}
                                    className={`w-full text-left px-3 py-2 flex flex-col gap-0.5 transition-colors ${
                                        idx === activeIdx ? 'bg-emerald-50 text-emerald-950' : 'hover:bg-slate-50 text-slate-800'
                                    }`}
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="font-semibold truncate">{opt.label}</span>
                                        {opt.badge && (
                                            <span className="text-[10px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded shrink-0">
                                                {opt.badge}
                                            </span>
                                        )}
                                    </div>
                                    {opt.sublabel && (
                                        <span className="text-[11px] text-slate-500 truncate">{opt.sublabel}</span>
                                    )}
                                </button>
                            ))
                        )}
                    </div>,
                    document.body,
                )}
        </>
    );
};

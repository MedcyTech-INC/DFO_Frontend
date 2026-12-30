import React, { useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import toast from 'react-hot-toast';
import { ChevronDown, ChevronRight, Download, Plus, RefreshCw, Search, Trash2, Upload } from 'lucide-react';
import { SearchSelectInput, SearchSelectOption } from './SearchSelectInput';

export interface GridSelectOption {
    value: string;
    label: string;
    meta?: any;
}

export interface GridColumn {
    key: string;
    label: string;
    type?: 'text' | 'number' | 'date' | 'select' | 'boolean';
    options?: string[];
    selectOptions?: GridSelectOption[];
    emptyOptionLabel?: string;
    onSelectOption?: (value: string, option: GridSelectOption | undefined) => Record<string, any>;
    readOnly?: boolean;
    required?: boolean;
    min?: number;
    max?: number;
    maxLength?: number;
    exactDigits?: number;
    isEmail?: boolean;
    width?: string;
    placeholder?: string;
    datalistId?: string;
    searchSelect?: {
        fetchOptions: (query: string, row?: Record<string, any>) => Promise<SearchSelectOption[]>;
        onSelect: (option: SearchSelectOption, row?: Record<string, any>) => Record<string, any>;
        onChangeClear?: Record<string, any>;
        emptyText?: string;
    };
}

interface ExcelGridProps {
    title: string;
    subtitle?: string;
    exportFileName: string;
    columns: GridColumn[];
    rows: Record<string, any>[];
    loading?: boolean;
    searchValue?: string;
    onSearchChange?: (val: string) => void;
    onRefresh?: () => void;
    onUpdateCell: (rowId: string, key: string, value: any, row: Record<string, any>) => Promise<void>;
    onUpdateRow?: (rowId: string, patch: Record<string, any>, row: Record<string, any>) => Promise<void>;
    onCreateRow?: (newRow: Record<string, any>) => Promise<void>;
    onDeleteRow?: (rowId: string) => Promise<void>;
    onImportRows?: (rows: Record<string, any>[], overwrite: boolean) => Promise<{ inserted: number; updated: number; skipped: number; errors?: any[] }>;
    onPreviewImportFile?: (rows: Record<string, any>[]) => Promise<void>;
    onDownloadFormat?: () => void;
    datalistOptions?: Record<string, string[]>;
    defaultNewRow?: Record<string, any>;
    computeNewRow?: (row: Record<string, any>) => Record<string, any>;
    extraHeader?: React.ReactNode;
    expandedRowId?: string | null;
    onToggleExpandRow?: (row: Record<string, any>) => void;
    renderExpandedRow?: (row: Record<string, any>) => React.ReactNode;
    getRowExpandBadge?: (row: Record<string, any>) => React.ReactNode;
    expandColumnLabel?: string;
    expandOnRowClick?: boolean;
    renderCell?: (col: GridColumn, row: Record<string, any>, displayVal: string) => React.ReactNode;
    renderNewRowCell?: (
        col: GridColumn,
        newRow: Record<string, any>,
        updateNewRow: (patch: Record<string, any>) => void,
    ) => React.ReactNode | undefined;
    getRowClassName?: (row: Record<string, any>) => string;
    page?: number;
    totalPages?: number;
    totalRows?: number;
    onPageChange?: (nextPage: number) => void;
    onExportRequest?: (requestedLimit: number) => Promise<Record<string, any>[]>;
}

export const ExcelGrid: React.FC<ExcelGridProps> = ({
    title,
    subtitle,
    exportFileName,
    columns,
    rows,
    loading = false,
    searchValue = '',
    onSearchChange,
    onRefresh,
    onUpdateCell,
    onUpdateRow,
    onCreateRow,
    onDeleteRow,
    onImportRows,
    onPreviewImportFile,
    onDownloadFormat,
    datalistOptions = {},
    defaultNewRow = {},
    computeNewRow,
    extraHeader,
    expandedRowId = null,
    onToggleExpandRow,
    renderExpandedRow,
    getRowExpandBadge,
    expandColumnLabel = '',
    expandOnRowClick = false,
    renderCell,
    renderNewRowCell,
    getRowClassName,
    page = 1,
    totalPages = 1,
    totalRows,
    onPageChange,
    onExportRequest,
}) => {
    const [activeCell, setActiveCell] = useState<{ rowIdx: number; colIdx: number } | null>(null);
    const [editValue, setEditValue] = useState<string>('');
    const [newRow, setNewRow] = useState<Record<string, any>>(defaultNewRow);
    const [overwriteImport, setOverwriteImport] = useState(false);
    const [isImporting, setIsImporting] = useState(false);
    const [isSavingNew, setIsSavingNew] = useState(false);
    const [isExporting, setIsExporting] = useState(false);
    const [skipPageInput, setSkipPageInput] = useState('');
    const fileInputRef = useRef<HTMLInputElement>(null);
    const editExtraPatchRef = useRef<Record<string, any>>({});
    const isSubmittingNewRef = useRef(false);

    const startEdit = (rowIdx: number, colIdx: number, val: any) => {
        const col = columns[colIdx];
        if (!col || col.readOnly) return;
        editExtraPatchRef.current = {};
        setActiveCell({ rowIdx, colIdx });
        setEditValue(val === undefined || val === null ? '' : String(val));
    };

    const commitSearchSelectCell = async (rowIdx: number, colIdx: number, opt: SearchSelectOption) => {
        const row = rows[rowIdx];
        const col = columns[colIdx];
        if (!row || !col?.searchSelect) {
            setActiveCell(null);
            return;
        }
        const patch = col.searchSelect.onSelect(opt, row);
        editExtraPatchRef.current = {};
        setActiveCell(null);
        try {
            if (onUpdateRow) {
                await onUpdateRow(row.id, patch, row);
            } else {
                for (const [k, v] of Object.entries(patch)) {
                    await onUpdateCell(row.id, k, v, row);
                }
            }
        } catch (err: any) {
            toast.error(err?.message || 'Failed to save selection');
        }
    };

    const commitEdit = async (rowIdx: number, colIdx: number, moveDir?: 'next' | 'down') => {
        const row = rows[rowIdx];
        const col = columns[colIdx];
        if (!row || !col) {
            editExtraPatchRef.current = {};
            setActiveCell(null);
            return;
        }

        const oldVal = row[col.key] === undefined || row[col.key] === null ? '' : String(row[col.key]);
        let nextVal: any = editValue;
        if (col.type === 'number') {
            nextVal = editValue === '' ? 0 : Number(editValue);
            if (!Number.isFinite(nextVal) || (col.min !== undefined && nextVal < col.min) || (col.max !== undefined && nextVal > col.max)) {
                const rangeMsg = col.min !== undefined && col.max !== undefined
                    ? `between ${col.min} and ${col.max}`
                    : col.min !== undefined
                        ? `>= ${col.min}`
                        : `<= ${col.max}`;
                toast.error(`${col.label} must be ${rangeMsg}`);
                editExtraPatchRef.current = {};
                setActiveCell(null);
                return;
            }
        } else if (col.type === 'boolean') {
            nextVal = editValue.toLowerCase() === 'true' || editValue === '1' || editValue.toLowerCase() === 'yes';
        } else {
            const trimmed = String(nextVal ?? '').trim();
            if (col.exactDigits && trimmed) {
                const digits = trimmed.replace(/\D/g, '');
                if (digits.length !== col.exactDigits || /^0+$/.test(digits)) {
                    toast.error(`${col.label} must be ${col.exactDigits} valid digits`);
                    editExtraPatchRef.current = {};
                    setActiveCell(null);
                    return;
                }
                nextVal = digits;
            }
            if (col.isEmail && trimmed && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
                toast.error(`Invalid ${col.label} format`);
                editExtraPatchRef.current = {};
                setActiveCell(null);
                return;
            }
        }

        const extraPatch = editExtraPatchRef.current;
        editExtraPatchRef.current = {};
        const hasExtra = Object.keys(extraPatch).length > 0;

        if (String(nextVal) !== oldVal) {
            try {
                if (hasExtra && onUpdateRow) {
                    await onUpdateRow(row.id, { ...extraPatch, [col.key]: nextVal }, row);
                } else {
                    await onUpdateCell(row.id, col.key, nextVal, row);
                }
            } catch (err: any) {
                toast.error(err?.message || 'Failed to save cell');
            }
        }

        if (moveDir === 'next') {
            let nextCol = colIdx + 1;
            while (nextCol < columns.length && columns[nextCol].readOnly) nextCol++;
            if (nextCol < columns.length) {
                startEdit(rowIdx, nextCol, row[columns[nextCol].key]);
                return;
            }
        } else if (moveDir === 'down' && rowIdx + 1 < rows.length) {
            startEdit(rowIdx + 1, colIdx, rows[rowIdx + 1][col.key]);
            return;
        }
        setActiveCell(null);
    };

    const updateNewRowState = (updater: (prev: Record<string, any>) => Record<string, any>) => {
        setNewRow((prev) => {
            const next = updater(prev);
            return computeNewRow ? computeNewRow(next) : next;
        });
    };

    const handleAddRowSubmit = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        if (!onCreateRow || isSavingNew || isSubmittingNewRef.current) return;
        const merged = { ...defaultNewRow, ...newRow };
        for (const col of columns) {
            if (col.required) {
                const rawVal = merged[col.key];
                if (rawVal === undefined || rawVal === null || String(rawVal).trim() === '') {
                    toast.error(`${col.label} is required`);
                    return;
                }
            }
            if (col.type === 'number' && merged[col.key] !== undefined && merged[col.key] !== '') {
                const num = Number(merged[col.key]);
                if (!Number.isFinite(num) || (col.min !== undefined && num < col.min) || (col.max !== undefined && num > col.max)) {
                    const rangeMsg = col.min !== undefined && col.max !== undefined
                        ? `between ${col.min} and ${col.max}`
                        : col.min !== undefined
                            ? `>= ${col.min}`
                            : `<= ${col.max}`;
                    toast.error(`${col.label} must be ${rangeMsg}`);
                    return;
                }
            }
            const strVal = String(merged[col.key] ?? '').trim();
            if (col.exactDigits && strVal) {
                const digits = strVal.replace(/\D/g, '');
                if (digits.length !== col.exactDigits || /^0+$/.test(digits)) {
                    toast.error(`${col.label} must be ${col.exactDigits} valid digits`);
                    return;
                }
                merged[col.key] = digits;
            }
            if (col.isEmail && strVal && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(strVal)) {
                toast.error(`Invalid ${col.label} format`);
                return;
            }
        }
        try {
            isSubmittingNewRef.current = true;
            setIsSavingNew(true);
            await onCreateRow(merged);
            setNewRow(defaultNewRow);
            toast.success('Row added');
        } catch (err: any) {
            toast.error(err?.message || 'Failed to add row');
        } finally {
            isSubmittingNewRef.current = false;
            setIsSavingNew(false);
        }
    };

    const handleExportExcel = async () => {
        const knownTotal = totalRows ?? rows.length;
        let targetRows = rows;

        if (onExportRequest) {
            const answer = window.prompt(
                `How many rows do you want to export? (Total matching: ${knownTotal})`,
                String(knownTotal || rows.length),
            );
            if (answer === null) return;
            const parsedLimit = Math.min(5000, Math.max(1, Number(answer) || knownTotal || 500));
            try {
                setIsExporting(true);
                targetRows = await onExportRequest(parsedLimit);
            } catch (err: any) {
                toast.error(err?.message || 'Failed to fetch rows for export');
                setIsExporting(false);
                return;
            } finally {
                setIsExporting(false);
            }
        }

        const exportData = targetRows.map((r) => {
            const obj: Record<string, any> = {};
            for (const c of columns) {
                obj[c.key] = r[c.key] ?? '';
            }
            return obj;
        });
        const ws = XLSX.utils.json_to_sheet(exportData);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Data');
        XLSX.writeFile(wb, `${exportFileName}.xlsx`);
        toast.success(`Exported ${exportData.length} rows`);
    };

    const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || (!onImportRows && !onPreviewImportFile)) return;
        try {
            setIsImporting(true);
            const buf = await file.arrayBuffer();
            const wb = XLSX.read(buf, { type: 'array' });
            const ws = wb.Sheets[wb.SheetNames[0]];
            const parsed = XLSX.utils.sheet_to_json<Record<string, any>>(ws, { defval: '' });
            if (parsed.length === 0) {
                toast.error('Spreadsheet is empty');
                return;
            }
            if (onPreviewImportFile) {
                await onPreviewImportFile(parsed);
                return;
            }
            const res = await onImportRows!(parsed, overwriteImport);
            toast.success(`Imported: ${res.inserted} added, ${res.updated} updated, ${res.skipped} skipped`);
            if (res.errors && res.errors.length > 0) {
                toast.error(`${res.errors.length} row(s) had errors`);
            }
        } catch (err: any) {
            toast.error(err?.message || 'Import failed');
        } finally {
            setIsImporting(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const hasExpandableRows = Boolean(renderExpandedRow && onToggleExpandRow);
    const totalColSpan = 1 + (hasExpandableRows ? 1 : 0) + columns.length + (onDeleteRow ? 1 : 0);

    return (
        <div className="space-y-4">
            {/* Datalists for autocomplete */}
            {Object.entries(datalistOptions).map(([id, opts]) => (
                <datalist key={id} id={id}>
                    {opts.map((o) => (
                        <option key={o} value={o} />
                    ))}
                </datalist>
            ))}

            {/* Toolbar */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
                <div>
                    <h1 className="text-lg font-extrabold text-slate-900">{title}</h1>
                    {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {onSearchChange && (
                        <div className="relative">
                            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                                type="text"
                                value={searchValue}
                                onChange={(e) => onSearchChange(e.target.value)}
                                placeholder="Search..."
                                className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:border-slate-400 outline-none w-48"
                            />
                        </div>
                    )}

                    {onDownloadFormat && (
                        <button
                            type="button"
                            onClick={onDownloadFormat}
                            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                        >
                            <Download size={13} />
                            Format .xlsx
                        </button>
                    )}

                    {(onImportRows || onPreviewImportFile) && (
                        <>
                            {!onPreviewImportFile && (
                                <label className="flex items-center gap-1.5 text-xs text-slate-600 px-2 py-1.5 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer select-none">
                                    <input
                                        type="checkbox"
                                        checked={overwriteImport}
                                        onChange={(e) => setOverwriteImport(e.target.checked)}
                                        className="rounded"
                                    />
                                    <span>Overwrite</span>
                                </label>
                            )}
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept=".xlsx,.xls,.csv"
                                onChange={handleImportFile}
                                className="hidden"
                            />
                            <button
                                type="button"
                                disabled={isImporting}
                                onClick={() => fileInputRef.current?.click()}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                            >
                                <Upload size={13} />
                                {isImporting ? 'Importing...' : 'Import .xlsx'}
                            </button>
                        </>
                    )}

                    <button
                        type="button"
                        disabled={isExporting}
                        onClick={handleExportExcel}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold"
                    >
                        <Download size={13} />
                        {isExporting ? 'Exporting...' : 'Export .xlsx'}
                    </button>

                    {onRefresh && (
                        <button
                            type="button"
                            onClick={onRefresh}
                            className="p-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600"
                            title="Refresh"
                        >
                            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                        </button>
                    )}
                </div>
            </div>

            {extraHeader}

            {/* Spreadsheet Table */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="overflow-x-auto max-h-[70vh]">
                    <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-slate-100 sticky top-0 z-10 border-b border-slate-200">
                            <tr>
                                <th className="px-2.5 py-2 text-[10px] font-bold text-slate-400 border-r border-slate-200 w-10 text-center">#</th>
                                {hasExpandableRows && (
                                    <th className="px-2 py-2 text-[10px] font-bold text-slate-400 border-r border-slate-200 w-16 text-center whitespace-nowrap">
                                        {expandColumnLabel}
                                    </th>
                                )}
                                {columns.map((col) => (
                                    <th
                                        key={col.key}
                                        style={col.width ? { minWidth: col.width } : undefined}
                                        className={`px-2.5 py-2 text-[11px] font-bold uppercase tracking-wider border-r border-slate-200 whitespace-nowrap ${
                                            col.required ? 'text-rose-700 bg-rose-50/70' : 'text-slate-700'
                                        }`}
                                    >
                                        {col.label}
                                        {col.required && <span className="text-rose-600 ml-0.5">*</span>}
                                    </th>
                                ))}
                                {onDeleteRow && (
                                    <th className="px-2 py-2 text-[10px] font-bold text-slate-400 w-10 text-center">Del</th>
                                )}
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {/* Quick Add Row (Pinned at Top) */}
                            {onCreateRow && (
                                <tr className="bg-emerald-50/60 border-b-2 border-emerald-200">
                                    <td className="px-2 py-1.5 text-center">
                                        <button
                                            type="button"
                                            disabled={isSavingNew}
                                            onClick={() => handleAddRowSubmit()}
                                            className="p-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white"
                                            title="Add row"
                                        >
                                            <Plus size={12} />
                                        </button>
                                    </td>
                                    {hasExpandableRows && <td className="border-r border-slate-200" />}
                                    {columns.map((col) => {
                                        const customNewCell = renderNewRowCell
                                            ? renderNewRowCell(col, newRow, (patch) =>
                                                  updateNewRowState((prev) => ({ ...prev, ...patch })),
                                              )
                                            : undefined;
                                        return (
                                        <td key={col.key} className="px-1.5 py-1 border-r border-slate-200">
                                            {customNewCell !== undefined ? (
                                                customNewCell
                                            ) : col.readOnly ? (
                                                <span className="text-[11px] font-semibold text-slate-600">
                                                    {newRow[col.key] !== undefined && newRow[col.key] !== '' ? String(newRow[col.key]) : <span className="text-[10px] text-slate-400 italic">auto</span>}
                                                </span>
                                            ) : col.searchSelect ? (
                                                <SearchSelectInput
                                                    placeholder={col.placeholder || col.label}
                                                    emptyText={col.searchSelect.emptyText}
                                                    value={newRow[col.key] ?? ''}
                                                    fetchOptions={(q) => col.searchSelect!.fetchOptions(q, newRow)}
                                                    onChange={(val) =>
                                                        updateNewRowState((prev) => ({
                                                            ...prev,
                                                            ...(col.searchSelect?.onChangeClear || {}),
                                                            [col.key]: val,
                                                        }))
                                                    }
                                                    onSelect={(opt) =>
                                                        updateNewRowState((prev) => ({
                                                            ...prev,
                                                            ...col.searchSelect!.onSelect(opt, prev),
                                                        }))
                                                    }
                                                    onEnter={() => handleAddRowSubmit()}
                                                    className="w-full px-1.5 py-1 border border-slate-200 rounded bg-white text-xs outline-none focus:border-emerald-500"
                                                />
                                            ) : col.type === 'select' && (col.selectOptions || col.options) ? (
                                                (() => {
                                                    const selectOpts = col.selectOptions
                                                        ? col.selectOptions
                                                        : (col.options || []).map((opt) => ({ value: opt, label: opt }));
                                                    const currentVal =
                                                        col.emptyOptionLabel !== undefined
                                                            ? (newRow[col.key] ?? '')
                                                            : (newRow[col.key] ?? selectOpts[0]?.value ?? '');
                                                    const hasCurrent = !currentVal || selectOpts.some((opt) => opt.value === currentVal);
                                                    return (
                                                        <select
                                                            value={currentVal}
                                                            onChange={(e) => {
                                                                const nextVal = e.target.value;
                                                                if (col.onSelectOption) {
                                                                    const matched = selectOpts.find((o) => o.value === nextVal);
                                                                    updateNewRowState((prev) => ({
                                                                        ...prev,
                                                                        ...col.onSelectOption!(nextVal, matched),
                                                                    }));
                                                                } else {
                                                                    updateNewRowState((prev) => ({ ...prev, [col.key]: nextVal }));
                                                                }
                                                            }}
                                                            className="w-full px-1.5 py-1 border border-slate-200 rounded bg-white text-xs outline-none focus:border-emerald-500"
                                                        >
                                                            {col.emptyOptionLabel !== undefined && (
                                                                <option value="">{col.emptyOptionLabel}</option>
                                                            )}
                                                            {!hasCurrent && (
                                                                <option value={currentVal}>{currentVal}</option>
                                                            )}
                                                            {selectOpts.map((opt) => (
                                                                <option key={opt.value} value={opt.value}>{opt.label}</option>
                                                            ))}
                                                        </select>
                                                    );
                                                })()
                                            ) : (
                                                <input
                                                    type={col.type === 'number' ? 'number' : col.type === 'date' ? 'date' : 'text'}
                                                    min={col.type === 'number' ? col.min : undefined}
                                                    max={col.type === 'number' ? col.max : undefined}
                                                    maxLength={col.maxLength}
                                                    list={col.datalistId}
                                                    placeholder={col.placeholder || (col.required ? `${col.label} *` : col.label)}
                                                    value={newRow[col.key] ?? ''}
                                                    onChange={(e) => updateNewRowState((prev) => ({ ...prev, [col.key]: e.target.value }))}
                                                    onKeyDown={(e) => {
                                                        if (e.key === 'Enter') {
                                                            e.preventDefault();
                                                            handleAddRowSubmit();
                                                        }
                                                    }}
                                                    className={`w-full px-1.5 py-1 border rounded text-xs outline-none ${
                                                        col.required && !String(newRow[col.key] ?? '').trim()
                                                            ? 'border-rose-300 bg-rose-50/60 focus:border-rose-500 placeholder:text-rose-400'
                                                            : 'border-slate-200 bg-white focus:border-emerald-500'
                                                    }`}
                                                />
                                            )}
                                        </td>
                                    )})}
                                    {onDeleteRow && <td />}
                                </tr>
                            )}

                            {rows.map((row, rowIdx) => {
                                const isExpanded = hasExpandableRows && expandedRowId === row.id;
                                const isRowEditing = activeCell?.rowIdx === rowIdx;
                                const customRowClass = getRowClassName ? getRowClassName(row) : '';
                                return (
                                <React.Fragment key={row.id || rowIdx}>
                                <tr
                                    onClick={
                                        hasExpandableRows && expandOnRowClick && !isRowEditing
                                            ? () => onToggleExpandRow!(row)
                                            : undefined
                                    }
                                    className={`${customRowClass || (isExpanded ? 'bg-blue-50/40' : 'hover:bg-blue-50/30')} ${
                                        hasExpandableRows && expandOnRowClick ? 'cursor-pointer' : ''
                                    }`}
                                >
                                    <td className="px-2.5 py-1.5 text-[10px] text-slate-400 border-r border-slate-100 text-center bg-slate-50/60">
                                        {(page - 1) * 100 + rowIdx + 1}
                                    </td>
                                    {hasExpandableRows && (
                                        <td className="px-1.5 py-1 border-r border-slate-100 text-center">
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    onToggleExpandRow!(row);
                                                }}
                                                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-semibold transition-colors ${
                                                    isExpanded
                                                        ? 'bg-emerald-600 text-white'
                                                        : 'bg-slate-100 hover:bg-emerald-50 text-slate-600 hover:text-emerald-700'
                                                }`}
                                                title={isExpanded ? 'Hide payments' : 'Show payments'}
                                            >
                                                {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                                                {getRowExpandBadge?.(row)}
                                            </button>
                                        </td>
                                    )}
                                    {columns.map((col, colIdx) => {
                                        const isEditing = activeCell?.rowIdx === rowIdx && activeCell?.colIdx === colIdx;
                                        const rawVal = row[col.key];
                                        const displayVal = rawVal === undefined || rawVal === null ? '' : String(rawVal);
                                        return (
                                            <td
                                                key={col.key}
                                                onClick={(e) => {
                                                    if (isEditing) {
                                                        e.stopPropagation();
                                                        return;
                                                    }
                                                    if (!expandOnRowClick) {
                                                        startEdit(rowIdx, colIdx, rawVal);
                                                    }
                                                }}
                                                onDoubleClick={(e) => {
                                                    if (!expandOnRowClick || isEditing || col.readOnly) return;
                                                    e.stopPropagation();
                                                    startEdit(rowIdx, colIdx, rawVal);
                                                }}
                                                className={`px-2 py-1 border-r border-slate-100 whitespace-nowrap ${
                                                    col.readOnly
                                                        ? 'bg-slate-50/50 text-slate-400'
                                                        : expandOnRowClick
                                                            ? 'cursor-pointer hover:bg-blue-50/60'
                                                            : 'cursor-cell hover:bg-blue-50/60'
                                                }`}
                                            >
                                                {isEditing ? (
                                                    col.searchSelect ? (
                                                        <SearchSelectInput
                                                            autoFocus
                                                            value={editValue}
                                                            placeholder={col.placeholder || col.label}
                                                            emptyText={col.searchSelect.emptyText}
                                                            fetchOptions={(q) => col.searchSelect!.fetchOptions(q, row)}
                                                            onChange={(val) => {
                                                                setEditValue(val);
                                                                if (col.searchSelect?.onChangeClear) {
                                                                    editExtraPatchRef.current = {
                                                                        ...editExtraPatchRef.current,
                                                                        ...col.searchSelect.onChangeClear,
                                                                    };
                                                                }
                                                            }}
                                                            onSelect={(opt) => commitSearchSelectCell(rowIdx, colIdx, opt)}
                                                            onBlur={() => commitEdit(rowIdx, colIdx)}
                                                            onEnter={() => commitEdit(rowIdx, colIdx, 'down')}
                                                            onTab={() => commitEdit(rowIdx, colIdx, 'next')}
                                                            onEscape={() => {
                                                                editExtraPatchRef.current = {};
                                                                setActiveCell(null);
                                                            }}
                                                            className="w-full px-1.5 py-0.5 border border-blue-500 rounded bg-white outline-none text-xs"
                                                        />
                                                    ) : col.type === 'select' && (col.selectOptions || col.options) ? (
                                                        (() => {
                                                            const selectOpts = col.selectOptions
                                                                ? col.selectOptions
                                                                : (col.options || []).map((opt) => ({ value: opt, label: opt }));
                                                            const hasCurrent = !editValue || selectOpts.some((opt) => opt.value === editValue);
                                                            return (
                                                                <select
                                                                    autoFocus
                                                                    value={editValue}
                                                                    onChange={(e) => {
                                                                        const nextVal = e.target.value;
                                                                        setEditValue(nextVal);
                                                                        if (col.onSelectOption) {
                                                                            const matched = selectOpts.find((o) => o.value === nextVal);
                                                                            editExtraPatchRef.current = {
                                                                                ...editExtraPatchRef.current,
                                                                                ...col.onSelectOption(nextVal, matched),
                                                                            };
                                                                        }
                                                                    }}
                                                                    onBlur={() => commitEdit(rowIdx, colIdx)}
                                                                    onKeyDown={(e) => {
                                                                        if (e.key === 'Enter') { e.preventDefault(); commitEdit(rowIdx, colIdx, 'down'); }
                                                                        if (e.key === 'Tab') { e.preventDefault(); commitEdit(rowIdx, colIdx, 'next'); }
                                                                        if (e.key === 'Escape') {
                                                                            editExtraPatchRef.current = {};
                                                                            setActiveCell(null);
                                                                        }
                                                                    }}
                                                                    className="w-full px-1.5 py-0.5 border border-blue-500 rounded bg-white outline-none text-xs"
                                                                >
                                                                    {col.emptyOptionLabel !== undefined && (
                                                                        <option value="">{col.emptyOptionLabel}</option>
                                                                    )}
                                                                    {!hasCurrent && (
                                                                        <option value={editValue}>{editValue}</option>
                                                                    )}
                                                                    {selectOpts.map((opt) => (
                                                                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                                                                    ))}
                                                                </select>
                                                            );
                                                        })()
                                                    ) : (
                                                        <input
                                                            autoFocus
                                                            type={col.type === 'number' ? 'number' : col.type === 'date' ? 'date' : 'text'}
                                                            min={col.type === 'number' ? col.min : undefined}
                                                            max={col.type === 'number' ? col.max : undefined}
                                                            maxLength={col.maxLength}
                                                            list={col.datalistId}
                                                            value={editValue}
                                                            onChange={(e) => setEditValue(e.target.value)}
                                                            onBlur={() => commitEdit(rowIdx, colIdx)}
                                                            onKeyDown={(e) => {
                                                                if (e.key === 'Enter') { e.preventDefault(); commitEdit(rowIdx, colIdx, 'down'); }
                                                                if (e.key === 'Tab') { e.preventDefault(); commitEdit(rowIdx, colIdx, 'next'); }
                                                                if (e.key === 'Escape') setActiveCell(null);
                                                            }}
                                                            className="w-full px-1.5 py-0.5 border border-blue-500 rounded bg-white outline-none text-xs"
                                                        />
                                                    )
                                                ) : renderCell ? (
                                                    renderCell(col, row, col.type === 'date' && displayVal ? displayVal.slice(0, 10) : displayVal)
                                                ) : (
                                                    <span className="block min-h-[18px] truncate max-w-[240px]">
                                                        {col.type === 'date' && displayVal ? displayVal.slice(0, 10) : displayVal}
                                                    </span>
                                                )}
                                            </td>
                                        );
                                    })}
                                    {onDeleteRow && (
                                        <td className="px-2 py-1 text-center">
                                            <button
                                                type="button"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    onDeleteRow(row.id);
                                                }}
                                                className="text-slate-300 hover:text-rose-600 p-0.5"
                                                title="Delete row"
                                            >
                                                <Trash2 size={13} />
                                            </button>
                                        </td>
                                    )}
                                </tr>
                                {isExpanded && (
                                    <tr className="bg-slate-50/80 border-b border-emerald-200">
                                        <td colSpan={totalColSpan} className="p-0">
                                            {renderExpandedRow!(row)}
                                        </td>
                                    </tr>
                                )}
                                </React.Fragment>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
                    <span>
                        {hasExpandableRows && expandOnRowClick
                            ? 'Click any row to view/add payments · Double-click any cell to edit inline · Tab = next cell · Enter = save & down'
                            : 'Click any cell to edit inline · Tab = next cell · Enter = save & down'}
                        {' · '}
                        <span className="text-rose-600 font-semibold">* Required fields</span>
                    </span>

                    <div className="flex flex-wrap items-center gap-2">
                        {onPageChange && totalPages > 1 && (
                            <>
                                <button
                                    type="button"
                                    disabled={page <= 1}
                                    onClick={() => onPageChange(Math.max(1, page - 1))}
                                    className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 font-semibold text-slate-700"
                                >
                                    Prev
                                </button>
                                <span className="font-semibold text-slate-700">
                                    Page {page} of {totalPages}
                                </span>
                                <button
                                    type="button"
                                    disabled={page >= totalPages}
                                    onClick={() => onPageChange(Math.min(totalPages, page + 1))}
                                    className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 font-semibold text-slate-700"
                                >
                                    Next
                                </button>
                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        const target = Math.min(totalPages, Math.max(1, Number(skipPageInput) || 1));
                                        onPageChange(target);
                                        setSkipPageInput('');
                                    }}
                                    className="flex items-center gap-1 ml-1"
                                >
                                    <span>Go to</span>
                                    <input
                                        type="number"
                                        min={1}
                                        max={totalPages}
                                        value={skipPageInput}
                                        onChange={(e) => setSkipPageInput(e.target.value)}
                                        placeholder={String(page)}
                                        className="w-14 px-1.5 py-0.5 rounded border border-slate-200 bg-white text-center text-xs outline-none focus:border-slate-400"
                                    />
                                    <button
                                        type="submit"
                                        className="px-2 py-0.5 rounded border border-slate-200 bg-white hover:bg-slate-100 font-semibold text-slate-700"
                                    >
                                        Go
                                    </button>
                                </form>
                            </>
                        )}
                        <span className="font-semibold text-slate-600 ml-1">
                            {totalRows !== undefined ? `${rows.length} of ${totalRows} rows` : `${rows.length} rows`}
                        </span>
                    </div>
                </div>
            </div>
        </div>
    );
};

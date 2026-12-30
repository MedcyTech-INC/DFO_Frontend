import React, { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { apiV2, V2Resource } from '../../lib/api-v2';
import { ExcelGrid, GridColumn } from './ExcelGrid';

interface V2ResourceGridPageProps {
    resource: V2Resource;
    title: string;
    subtitle?: string;
    exportFileName: string;
    columns: GridColumn[];
    defaultNewRow?: Record<string, any>;
    datalistOptions?: Record<string, string[]>;
    renderExtraHeader?: (rows: Record<string, any>[]) => React.ReactNode;
    renderCell?: (col: GridColumn, row: Record<string, any>, displayVal: string) => React.ReactNode;
    renderNewRowCell?: (
        col: GridColumn,
        newRow: Record<string, any>,
        updateNewRow: (patch: Record<string, any>) => void,
    ) => React.ReactNode | undefined;
    getRowClassName?: (row: Record<string, any>) => string;
    extraListParams?: {
        conflictsOnly?: boolean;
        doctor_id?: string;
        type?: string;
        status?: string;
        from_date?: string;
        to_date?: string;
    };
    onListResponse?: (res: any) => void;
    onAfterChange?: () => void;
    onCreateRowOverride?: (newRow: Record<string, any>) => Promise<Record<string, any> | null>;
    onPreviewImportFile?: (rows: Record<string, any>[]) => Promise<void>;
    onDownloadFormat?: () => void;
    reloadSignal?: number;
}

export const V2ResourceGridPage: React.FC<V2ResourceGridPageProps> = ({
    resource,
    title,
    subtitle,
    exportFileName,
    columns,
    defaultNewRow,
    datalistOptions,
    renderExtraHeader,
    renderCell,
    renderNewRowCell,
    getRowClassName,
    extraListParams,
    onListResponse,
    onAfterChange,
    onCreateRowOverride,
    onPreviewImportFile,
    onDownloadFormat,
    reloadSignal = 0,
}) => {
    const [rows, setRows] = useState<Record<string, any>[]>([]);
    const [loading, setLoading] = useState(false);
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [totalRows, setTotalRows] = useState(0);
    const [totalPages, setTotalPages] = useState(1);
    const pageSize = 100;

    const loadRows = useCallback(async (q?: string, targetPage = 1) => {
        try {
            setLoading(true);
            const res = await apiV2.list(resource, { page: targetPage, limit: pageSize, search: q, ...extraListParams });
            setRows(res.data || []);
            setTotalRows(res.total ?? (res.data || []).length);
            setTotalPages(res.totalPages ?? Math.max(1, Math.ceil((res.total ?? (res.data || []).length) / pageSize)));
            onListResponse?.(res);
        } catch (err: any) {
            toast.error(err?.message || `Failed to load ${resource}`);
        } finally {
            setLoading(false);
        }
    }, [
        resource,
        extraListParams?.conflictsOnly,
        extraListParams?.doctor_id,
        extraListParams?.type,
        extraListParams?.status,
        extraListParams?.from_date,
        extraListParams?.to_date,
    ]);

    useEffect(() => {
        const timer = setTimeout(() => {
            loadRows(search, page);
        }, 250);
        return () => clearTimeout(timer);
    }, [search, page, loadRows, reloadSignal]);

    const handleUpdateCell = async (rowId: string, key: string, value: any) => {
        const res = await apiV2.update(resource, rowId, { [key]: value });
        setRows((prev) => prev.map((r) => (r.id === rowId ? { ...r, ...res.data } : r)));
        onAfterChange?.();
    };

    const handleUpdateRow = async (rowId: string, patch: Record<string, any>) => {
        const res = await apiV2.update(resource, rowId, patch);
        setRows((prev) => prev.map((r) => (r.id === rowId ? { ...r, ...res.data } : r)));
        onAfterChange?.();
    };

    const handleCreateRow = async (newRow: Record<string, any>) => {
        if (onCreateRowOverride) {
            const created = await onCreateRowOverride(newRow);
            if (created) {
                setRows((prev) => [created, ...prev]);
                setTotalRows((t) => t + 1);
                onAfterChange?.();
            }
            return;
        }
        const res = await apiV2.create(resource, newRow);
        setRows((prev) => [res.data, ...prev]);
        setTotalRows((t) => t + 1);
        onAfterChange?.();
    };

    const handleDeleteRow = async (rowId: string) => {
        if (!window.confirm('Delete this row?')) return;
        await apiV2.remove(resource, rowId);
        setRows((prev) => prev.filter((r) => r.id !== rowId));
        setTotalRows((t) => Math.max(0, t - 1));
        onAfterChange?.();
    };

    const handleImportRows = async (imported: Record<string, any>[], overwrite: boolean) => {
        const res = await apiV2.importRows(resource, imported, overwrite);
        setPage(1);
        await loadRows(search, 1);
        onAfterChange?.();
        return res;
    };

    const handleExportRequest = async (requestedLimit: number) => {
        const res = await apiV2.list(resource, { page: 1, limit: requestedLimit, search });
        return res.data || [];
    };

    return (
        <ExcelGrid
            title={title}
            subtitle={subtitle}
            exportFileName={exportFileName}
            columns={columns}
            rows={rows}
            loading={loading}
            searchValue={search}
            onSearchChange={(val) => {
                setPage(1);
                setSearch(val);
            }}
            onRefresh={() => loadRows(search, page)}
            page={page}
            totalPages={totalPages}
            totalRows={totalRows}
            onPageChange={setPage}
            onExportRequest={handleExportRequest}
            onUpdateCell={handleUpdateCell}
            onUpdateRow={handleUpdateRow}
            onCreateRow={handleCreateRow}
            onDeleteRow={handleDeleteRow}
            onImportRows={handleImportRows}
            onPreviewImportFile={onPreviewImportFile}
            onDownloadFormat={onDownloadFormat}
            defaultNewRow={defaultNewRow}
            datalistOptions={datalistOptions}
            renderCell={renderCell}
            renderNewRowCell={renderNewRowCell}
            getRowClassName={getRowClassName}
            extraHeader={renderExtraHeader ? renderExtraHeader(rows) : undefined}
        />
    );
};

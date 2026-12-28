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
    onAfterChange?: () => void;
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
    onAfterChange,
}) => {
    const [rows, setRows] = useState<Record<string, any>[]>([]);
    const [loading, setLoading] = useState(false);
    const [search, setSearch] = useState('');

    const loadRows = useCallback(async (q?: string) => {
        try {
            setLoading(true);
            const res = await apiV2.list(resource, { limit: 500, search: q });
            setRows(res.data || []);
        } catch (err: any) {
            toast.error(err?.message || `Failed to load ${resource}`);
        } finally {
            setLoading(false);
        }
    }, [resource]);

    useEffect(() => {
        const timer = setTimeout(() => {
            loadRows(search);
        }, 250);
        return () => clearTimeout(timer);
    }, [search, loadRows]);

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
        const res = await apiV2.create(resource, newRow);
        setRows((prev) => [res.data, ...prev]);
        onAfterChange?.();
    };

    const handleDeleteRow = async (rowId: string) => {
        if (!window.confirm('Delete this row?')) return;
        await apiV2.remove(resource, rowId);
        setRows((prev) => prev.filter((r) => r.id !== rowId));
        onAfterChange?.();
    };

    const handleImportRows = async (imported: Record<string, any>[], overwrite: boolean) => {
        const res = await apiV2.importRows(resource, imported, overwrite);
        await loadRows(search);
        onAfterChange?.();
        return res;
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
            onSearchChange={setSearch}
            onRefresh={() => loadRows(search)}
            onUpdateCell={handleUpdateCell}
            onUpdateRow={handleUpdateRow}
            onCreateRow={handleCreateRow}
            onDeleteRow={handleDeleteRow}
            onImportRows={handleImportRows}
            defaultNewRow={defaultNewRow}
            datalistOptions={datalistOptions}
            extraHeader={renderExtraHeader ? renderExtraHeader(rows) : undefined}
        />
    );
};

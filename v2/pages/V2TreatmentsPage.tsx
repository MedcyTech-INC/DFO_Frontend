import React from 'react';
import { GridColumn } from '../components/ExcelGrid';
import { V2ResourceGridPage } from '../components/V2ResourceGridPage';

export const TREATMENT_COLUMNS: GridColumn[] = [
    { key: 'item_kind', label: 'Kind', type: 'select', options: ['service', 'package', 'addon'], width: '110px' },
    { key: 'service_type', label: 'Category', width: '150px', datalistId: 'v2-treatment-categories' },
    { key: 'service_name', label: 'Treatment / Service Name', width: '240px', required: true },
    { key: 'service_cost', label: 'Cost (INR)', type: 'number', min: 0, width: '110px' },
    { key: 'max_discount_pct', label: 'Max Disc %', type: 'number', min: 0, max: 100, width: '100px' },
    { key: 'tax_pct', label: 'Tax %', type: 'number', min: 0, max: 100, width: '80px' },
    { key: 'is_billable', label: 'Billable', type: 'boolean', width: '90px' },
    { key: 'is_active', label: 'Active', type: 'boolean', width: '90px' },
];

export const V2TreatmentsPage: React.FC = () => (
    <V2ResourceGridPage
        resource="treatments"
        title="Treatments & Service Catalog (v2)"
        subtitle="Flat fee, discount, and tax catalog (opdesk_org_service_catalog)"
        exportFileName="opdesk-v2-treatments"
        columns={TREATMENT_COLUMNS}
        datalistOptions={{
            'v2-treatment-categories': ['OPD', 'Andrology / Embryology', 'IVF', 'Scan', 'Lab', 'Procedure', 'Pharmacy'],
        }}
        defaultNewRow={{
            item_kind: 'service',
            service_type: 'OPD',
            max_discount_pct: 15,
            tax_pct: 0,
            is_billable: true,
            is_active: true,
        }}
    />
);

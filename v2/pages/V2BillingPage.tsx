import React from 'react';
import { GridColumn } from '../components/ExcelGrid';
import { V2ResourceGridPage } from '../components/V2ResourceGridPage';

export const BILLING_COLUMNS: GridColumn[] = [
    { key: 'bill_date', label: 'Bill Date', type: 'date', width: '125px' },
    { key: 'invoice_number', label: 'Invoice #', width: '170px', placeholder: 'Auto INV-...' },
    { key: 'patient_name', label: 'Patient Name', width: '170px' },
    { key: 'service_name', label: 'Service / Item', width: '180px' },
    { key: 'category', label: 'Category', width: '120px' },
    { key: 'quantity', label: 'Qty', type: 'number', width: '65px' },
    { key: 'unit_price', label: 'Unit Price', type: 'number', width: '100px' },
    { key: 'discount_pct', label: 'Disc %', type: 'number', width: '75px' },
    { key: 'tax_pct', label: 'Tax %', type: 'number', width: '75px' },
    { key: 'line_total', label: 'Total', type: 'number', width: '100px' },
    { key: 'paid_amount', label: 'Paid', type: 'number', width: '100px' },
    { key: 'status', label: 'Status', type: 'select', options: ['unpaid', 'partial', 'paid', 'void'], width: '100px' },
    { key: 'payment_mode', label: 'Mode', type: 'select', options: ['', 'Cash', 'UPI', 'Card', 'Bank Transfer'], width: '115px' },
    { key: 'notes', label: 'Notes', width: '180px' },
];

export const V2BillingPage: React.FC = () => (
    <V2ResourceGridPage
        resource="billing"
        title="Billing Ledger (v2)"
        subtitle="Direct billing_ledger grid with atomic daily invoice numbers and import_hash deduplication"
        exportFileName="opdesk-v2-billing"
        columns={BILLING_COLUMNS}
        defaultNewRow={{
            bill_date: new Date().toISOString().slice(0, 10),
            quantity: 1,
            discount_pct: 0,
            tax_pct: 0,
            status: 'paid',
            payment_mode: 'Cash',
        }}
    />
);

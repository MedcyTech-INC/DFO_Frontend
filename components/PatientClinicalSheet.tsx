import React, { useState } from 'react';
import { Activity, Layers, Plus, Save, Stethoscope, Trash2, User } from 'lucide-react';
import toast from 'react-hot-toast';
import { Patient } from '../types';
import { api } from '../services/api';

interface SheetRow {
    id: string;
    section: 'Vitals' | 'Demographics' | 'Clinical';
    field: string;
    value: string;
    notes: string;
}

interface PatientClinicalSheetProps {
    patient: Patient;
    dashboardData: any;
    onSaved?: () => void;
}

export const PatientClinicalSheet: React.FC<PatientClinicalSheetProps> = ({
    patient,
    dashboardData,
    onSaved,
}) => {
    const buildInitialRows = (): SheetRow[] => [
        { id: 'v-bp', section: 'Vitals', field: 'Blood Pressure (mmHg)', value: dashboardData?.vitals?.[0]?.vital_value || '', notes: '' },
        { id: 'v-hr', section: 'Vitals', field: 'Heart Rate (bpm)', value: '', notes: '' },
        { id: 'v-temp', section: 'Vitals', field: 'Temperature (°F)', value: '', notes: '' },
        { id: 'v-wt', section: 'Vitals', field: 'Weight (kg)', value: '', notes: '' },
        { id: 'd-name', section: 'Demographics', field: 'Full Legal Name', value: patient.name || '', notes: '' },
        { id: 'd-gender', section: 'Demographics', field: 'Gender', value: patient.gender || '', notes: '' },
        { id: 'd-age', section: 'Demographics', field: 'Age', value: patient.age ? String(patient.age) : '', notes: '' },
        { id: 'd-blood', section: 'Demographics', field: 'Blood Group', value: (patient as any).bloodGroup || '', notes: '' },
        { id: 'd-addr', section: 'Demographics', field: 'Address', value: (patient as any).address || '', notes: '' },
        { id: 'd-ref', section: 'Demographics', field: 'Referral Doctor', value: (patient as any).referralDoctor || '', notes: '' },
        { id: 'c-allergy', section: 'Clinical', field: 'Allergies', value: dashboardData?.allergies?.[0]?.allergen || 'No Known Allergies', notes: '' },
        { id: 'c-cond', section: 'Clinical', field: 'Active Conditions / History', value: dashboardData?.medicalHistory?.[0]?.condition || '', notes: '' },
        { id: 'c-treat', section: 'Clinical', field: 'Ongoing Treatments & Meds', value: dashboardData?.ongoingTreatments?.[0]?.treatment_name || '', notes: '' },
        { id: 'c-note', section: 'Clinical', field: 'Consultation Notes', value: '', notes: '' },
    ];

    const [rows, setRows] = useState<SheetRow[]>(buildInitialRows);
    const [activeSection, setActiveSection] = useState<'Vitals' | 'Demographics' | 'Clinical' | 'All'>('Vitals');
    const [isSaving, setIsSaving] = useState(false);

    const SECTIONS: ('Vitals' | 'Demographics' | 'Clinical' | 'All')[] = ['Vitals', 'Demographics', 'Clinical', 'All'];
    const cycleSection = () => {
        const nextIdx = (SECTIONS.indexOf(activeSection) + 1) % SECTIONS.length;
        setActiveSection(SECTIONS[nextIdx]);
    };
    const visibleRows = activeSection === 'All' ? rows : rows.filter((r) => r.section === activeSection);

    const updateCell = (idx: number, key: keyof SheetRow, val: string) => {
        setRows((prev) => {
            const next = [...prev];
            next[idx] = { ...next[idx], [key]: val };
            return next;
        });
    };

    const addRow = () => {
        setRows((prev) => [
            ...prev,
            { id: `custom-${Date.now()}`, section: 'Clinical', field: '', value: '', notes: '' },
        ]);
    };

    const deleteRow = (idx: number) => {
        setRows((prev) => prev.filter((_, i) => i !== idx));
    };

    const handleSave = async () => {
        setIsSaving(true);
        try {
            const getVal = (id: string) => rows.find((r) => r.id === id)?.value?.trim() || '';
            await api.updatePatient(patient.id, {
                name: getVal('d-name') || patient.name,
                gender: getVal('d-gender') || patient.gender,
                age: Number(getVal('d-age')) || patient.age,
                address: getVal('d-addr'),
            } as any);
            toast.success('Patient sheet saved');
            onSaved?.();
        } catch (err: any) {
            toast.error(err?.message || 'Failed to save sheet');
        } finally {
            setIsSaving(false);
        }
    };

    return (
        <div className="bg-white border border-slate-200/80 rounded-2xl shadow-xs overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 bg-slate-50/70">
                <div>
                    <h3 className="text-sm font-semibold text-slate-900">Patient Clinical &amp; Intake Sheet</h3>
                    <p className="text-xs text-slate-500">Click any cell to fill or update vitals, demographics, and clinical notes.</p>
                </div>
                <div className="flex items-center gap-2">
                    <div className="inline-flex items-center bg-slate-100 p-1 rounded-full border border-slate-200/70">
                        {([
                            { key: 'Vitals', icon: Activity, label: 'Vitals' },
                            { key: 'Demographics', icon: User, label: 'Demographics' },
                            { key: 'Clinical', icon: Stethoscope, label: 'Clinicals' },
                            { key: 'All', icon: Layers, label: 'All' },
                        ] as const).map(({ key, icon: Icon, label }) => {
                            const active = activeSection === key;
                            return (
                                <button
                                    key={key}
                                    type="button"
                                    onClick={() => setActiveSection(key)}
                                    className={`inline-flex items-center justify-center gap-1.5 px-3 h-7 rounded-full text-xs font-medium transition-all ${
                                        active
                                            ? 'bg-white text-slate-900 shadow-sm'
                                            : 'text-slate-500 hover:text-slate-800'
                                    }`}
                                >
                                    <Icon className="w-3.5 h-3.5" />
                                    <span>{label}</span>
                                </button>
                            );
                        })}
                    </div>
                    <button
                        type="button"
                        onClick={addRow}
                        className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50"
                    >
                        <Plus className="w-3.5 h-3.5" /> Add Row
                    </button>
                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={isSaving}
                        className="inline-flex items-center gap-1 text-xs font-medium px-3 py-1.5 rounded-md bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                        <Save className="w-3.5 h-3.5" /> {isSaving ? 'Saving...' : 'Save Sheet'}
                    </button>
                </div>
            </div>

            <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                    <thead className="bg-slate-100 border-b border-slate-200 text-slate-600">
                        <tr>
                            <th className="p-2 border-r border-slate-200 text-left w-32">Section</th>
                            <th className="p-2 border-r border-slate-200 text-left w-64">Field</th>
                            <th className="p-2 border-r border-slate-200 text-left min-w-[240px]">Value</th>
                            <th className="p-2 border-r border-slate-200 text-left min-w-[180px]">Notes</th>
                            <th className="p-2 text-center w-10">Del</th>
                        </tr>
                    </thead>
                    <tbody>
                        {visibleRows.map((row) => {
                            const idx = rows.indexOf(row);
                            return (
                            <tr key={row.id} className="border-b border-slate-100 hover:bg-blue-50/30">
                                <td className="p-0 border-r border-slate-200">
                                    <select
                                        value={row.section}
                                        onChange={(e) => updateCell(idx, 'section', e.target.value)}
                                        className="w-full px-2 py-1.5 bg-transparent font-medium text-slate-700 focus:outline-none"
                                    >
                                        <option value="Vitals">Vitals</option>
                                        <option value="Demographics">Demographics</option>
                                        <option value="Clinical">Clinical</option>
                                    </select>
                                </td>
                                <td className="p-0 border-r border-slate-200">
                                    <input
                                        value={row.field}
                                        onChange={(e) => updateCell(idx, 'field', e.target.value)}
                                        placeholder="Field name..."
                                        className="w-full px-2 py-1.5 bg-transparent font-medium text-slate-800 focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500"
                                    />
                                </td>
                                <td className="p-0 border-r border-slate-200">
                                    <input
                                        value={row.value}
                                        onChange={(e) => updateCell(idx, 'value', e.target.value)}
                                        placeholder="Enter value..."
                                        className="w-full px-2 py-1.5 bg-transparent focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500"
                                    />
                                </td>
                                <td className="p-0 border-r border-slate-200">
                                    <input
                                        value={row.notes}
                                        onChange={(e) => updateCell(idx, 'notes', e.target.value)}
                                        placeholder="Notes..."
                                        className="w-full px-2 py-1.5 bg-transparent text-slate-500 focus:outline-none focus:bg-white focus:ring-1 focus:ring-blue-500"
                                    />
                                </td>
                                <td className="p-1 text-center">
                                    <button
                                        type="button"
                                        onClick={() => deleteRow(idx)}
                                        className="text-slate-400 hover:text-red-600 p-1"
                                    >
                                        <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                </td>
                            </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

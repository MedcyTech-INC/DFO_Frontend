import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { Search, Filter, UserPlus, FileText, Upload, Download, Activity, Users, Calendar, Eye, CalendarPlus, ArrowLeft } from 'lucide-react';
import { Patient, Doctor } from '../types';
import { PatientProfile } from './PatientProfile';
import { BookAppointmentModal } from './AppointmentModals';
import { ClinicRegistrationForm } from './ClinicRegistrationForm';
import { api } from '../services/api';
import { Card } from './ui/Card';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import toast from 'react-hot-toast';
import { Pagination } from './Pagination';
import * as XLSX from 'xlsx';
import { CsvRowFailure, parsePatientCsv } from '../utils/patientCsvParser';
import { getOriginalPatientId } from '../utils/patientIdUtils';
import { ImportPreviewModal } from './ImportPreviewModal';


interface PatientsViewProps {
    onNavigateToLeads: () => void;
    userRole?: string;
}

export const PatientsView: React.FC<PatientsViewProps> = ({ onNavigateToLeads, userRole }) => {
    const isOrgAdmin = (() => {
        try {
            const u = JSON.parse(localStorage.getItem('user') || 'null');
            return Boolean(u?.is_org_admin);
        } catch {
            return false;
        }
    })();
    const [patientPreview, setPatientPreview] = useState<{
        isOpen: boolean;
        fileName: string;
        greenRows: any[];
        yellowRows: any[];
        redRows: any[];
        originalHeaderAoA: any[][];
        originalColCount: number;
    } | null>(null);
    const [isPreviewCommitting, setIsPreviewCommitting] = useState(false);
    const [isParsingImport, setIsParsingImport] = useState(false);
    const [previewProgress, setPreviewProgress] = useState<{ done: number; total: number } | null>(null);
    const location = useLocation();
    const [searchTerm, setSearchTerm] = useState('');
    const [filterStatus, setFilterStatus] = useState('All Patients');
    const [filterGender, setFilterGender] = useState('All Genders');
    const [filterMonth, setFilterMonth] = useState('');
    const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
    const [isNewPatientMode, setIsNewPatientMode] = useState(false);
    const [leadForConversion, setLeadForConversion] = useState<any>(null);
    const [patients, setPatients] = useState<Patient[]>([]);

    // Check if redirected from Leads with leadToConvert data
    useEffect(() => {
        if (location.state && location.state.leadToConvert) {
            setLeadForConversion(location.state.leadToConvert);
            setIsNewPatientMode(true);
            // Clear history state so refresh doesn't reopen modal
            window.history.replaceState({}, document.title);
        }
    }, [location.state]);

    // Pagination & Summary State
    const [currentPage, setCurrentPage] = useState(1);
    const [allBranches, setAllBranches] = useState(false);
    const currentUserInfo = (() => {
        try {
            const raw = localStorage.getItem('user');
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    })();
    const canViewAllBranches = Boolean(
        currentUserInfo?.organization_id ||
        currentUserInfo?.is_org_admin ||
        (currentUserInfo?.branches?.length || 0) > 1
    );
    const [totalPages, setTotalPages] = useState(1);
    const [totalItems, setTotalItems] = useState(0);
    const [summaryMetrics, setSummaryMetrics] = useState<{
        totalPatients: number;
        activeCases: number;
        newThisMonth: number;
    } | null>(null);
    const itemsPerPage = 20;

    const fetchPatients = async () => {
        try {
            const response = await api.getPatients({
                page: currentPage,
                limit: itemsPerPage,
                q: searchTerm,
                status: filterStatus !== 'All Patients' ? filterStatus : undefined,
                gender: filterGender !== 'All Genders' ? filterGender : undefined,
                month: filterMonth || undefined,
                scope: (canViewAllBranches && allBranches) ? 'org' : undefined,
            });

            // Handle pagination metadata
            if (response?.pagination) {
                setTotalPages(Math.max(1, Math.ceil(response.pagination.total / response.pagination.limit)));
                setTotalItems(response.pagination.total);
            }
            if (response?.summary) {
                setSummaryMetrics({
                    totalPatients: Number(response.summary.totalPatients ?? response?.pagination?.total ?? 0),
                    activeCases: Number(response.summary.activeCases ?? 0),
                    newThisMonth: Number(response.summary.newThisMonth ?? 0),
                });
            } else if (response?.pagination?.total !== undefined && !filterStatus && !filterGender && !filterMonth && !searchTerm) {
                setSummaryMetrics((prev) => ({
                    totalPatients: response.pagination.total,
                    activeCases: prev?.activeCases ?? response.pagination.total,
                    newThisMonth: prev?.newThisMonth ?? 0,
                }));
            }

            // Robust data extraction to handle varied API shapes
            let items: any[] = [];
            if (Array.isArray(response)) {
                items = response;
            } else if (response?.data && Array.isArray(response.data)) {
                items = response.data;
            } else if (response?.data?.items && Array.isArray(response.data.items)) {
                items = response.data.items;
            } else if (response?.items && Array.isArray(response.items)) {
                items = response.items;
            }

            // Map API response to Patient interface
            const mapped: Patient[] = items.map((item: any) => ({
                ...item,
                // Ensure mandatory fields exist with defaults
                id: item.id || `temp-${Math.random()}`,
                name: item.name || 'Unknown Patient',
                mobile: item.mobile || item.phone || '-',
                gender: item.gender || 'Female',
                status: item.status || 'Active',
                // Critical: Ensure registrationDate exists for filtering
                registrationDate: item.extra_details?.reg_date || item.registrationDate || item.registration_date || item.date || '--',
                uhid: item.uhid || item.UHID || '-',
                bloodGroup: item.bloodGroup || item.blood_group || '-',
                maritalStatus: item.maritalStatus || item.marital_status || '-',
                referralDoctor: item.referralDoctor || item.referral_doctor || '',
                aadhar: item.aadhar || item.aadhar_id || '-',
                extra_details: item.extra_details || item.extraDetails || undefined,
                originalPatientId: getOriginalPatientId(item),
            }));

            // Sort by latest registration date
            mapped.sort((a, b) => new Date(b.registrationDate).getTime() - new Date(a.registrationDate).getTime());

            setPatients(mapped);
        } catch (error) {
            console.error("Failed to fetch patients", error);
        }
    };

    useEffect(() => {
        const timeoutId = setTimeout(() => {
            fetchPatients();
        }, 300); // Debounce search
        return () => clearTimeout(timeoutId);
    }, [currentPage, searchTerm, filterStatus, filterGender, filterMonth, allBranches]);

    // --- Export Patients to CSV (All Patients, not just current page) ---
    const handleExportCSV = async () => {
        const toastId = toast.loading('Fetching all patients for export...');
        try {
            const allRows: any[] = [];
            let page = 1;
            const limit = 200;
            while (true) {
                const res = await api.getPatients({
                    page,
                    limit,
                    scope: canViewAllBranches ? 'org' : undefined,
                });
                const batch = res?.data || [];
                allRows.push(...batch);
                const total = res?.pagination?.total ?? allRows.length;
                if (batch.length === 0 || allRows.length >= total) break;
                page += 1;
            }
            if (allRows.length === 0) {
                toast.dismiss(toastId);
                toast('No patients to export.');
                return;
            }

            const headers = [
                'OP Desk UHID',
                'Branch',
                'PatientId',
                'Name',
                'Gender',
                'Age',
                'Surrogate',
                'Nationality',
                'Phone',
                'Treatment Doctor',
                'Email',
                'Education',
                'Referred Type',
                'Referred Details',
                'Marketing Person',
                'Reason Of Visit',
                'Area',
                'Reg.At',
                'Reg.By',
                'Status',
            ];

            const sheetRows = allRows.map((p) => {
                const extra = p.extra_details || p.extraDetails || {};
                const uhid = p.uhid || '';
                const branchFromUhid = uhid.includes('-') ? uhid.split('-')[0] : '';
                return [
                    uhid,
                    p.branchCode || p.branch_code || branchFromUhid || '',
                    extra.external_patient_id || p.externalPatientId || '',
                    p.name || '',
                    p.gender || '',
                    p.age ?? '',
                    extra.surrogate || '',
                    extra.nationality || '',
                    p.mobile || p.phone || '',
                    extra.treatment_doctor || '',
                    p.email || extra.email || '',
                    extra.education || '',
                    extra.referred_type || '',
                    p.referral_doctor || p.referralDoctor || extra.referred_details || '',
                    extra.marketing_person || '',
                    extra.reason_of_visit || '',
                    p.area || extra.area || '',
                    p.registrationDate || p.registration_date || extra.reg_date || '',
                    extra.reg_by || '',
                    p.status || 'Active',
                ];
            });

            const ws = XLSX.utils.aoa_to_sheet([headers, ...sheetRows]);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'Patients');
            const dateStr = new Date().toISOString().split('T')[0];
            XLSX.writeFile(wb, `JanmaSethu_Patients_${dateStr}.xlsx`);
            toast.success(`Exported ${allRows.length.toLocaleString()} patients`, { id: toastId });
        } catch (err: any) {
            toast.error(err?.message || 'Failed to export patients', { id: toastId });
        }
    };

    // --- Import Patients from CSV ---
    const fileInputRef = React.useRef<HTMLInputElement>(null);
    const [isImporting, setIsImporting] = useState(false);
    const [importSummary, setImportSummary] = useState<{
        fileName: string;
        totalRows: number;
        processedRows: number;
        currentBatch: number;
        totalBatches: number;
        inserted: number;
        alreadyImported: number;
        failed: number;
        failures: CsvRowFailure[];
        rawHeaders: string[];
        rawCellsByRow: Record<number, string[]>;
        interruptedError?: string;
        completed: boolean;
    } | null>(null);

    const handleImportClick = () => {
        if (isImporting) return;
        if (fileInputRef.current) {
            fileInputRef.current.click();
        }
    };

    const handleDownloadFailureReport = () => {
        if (!importSummary || importSummary.failures.length === 0) return;
        const escapeCsv = (val: unknown) => {
            const s = String(val ?? '');
            return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        };

        const hasSourceHeaders = importSummary.rawHeaders.length > 0;
        const headerLine = hasSourceHeaders
            ? [...importSummary.rawHeaders, 'Rejection Reason'].map(escapeCsv).join(',')
            : ['source_row', 'patient_id', 'name', 'phone', 'Rejection Reason'].map(escapeCsv).join(',');

        const dataLines = importSummary.failures.map((f) => {
            if (!hasSourceHeaders) {
                return [f.row, f.patientId, f.name, f.phone, f.reason].map(escapeCsv).join(',');
            }
            const sourceCells = f.rawCells ?? importSummary.rawCellsByRow[f.row] ?? [];
            const alignedCells = Array.from(
                { length: importSummary.rawHeaders.length },
                (_, idx) => sourceCells[idx] ?? '',
            );
            return [...alignedCells, f.reason].map(escapeCsv).join(',');
        });

        const lines = [headerLine, ...dataLines];
        const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `Patient_Import_Failures_${new Date().toISOString().split('T')[0]}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        setIsParsingImport(true);
        await new Promise((r) => setTimeout(r, 30));
        try {
            const buf = await file.arrayBuffer();
            const wb = XLSX.read(buf, { type: 'array' });
            const targetSheetName =
                wb.SheetNames.find((n) => n.toLowerCase() === 'original data') ||
                wb.SheetNames.find((n) => n.toLowerCase().includes('billing data') || n.toLowerCase().includes('patient')) ||
                wb.SheetNames[0];
            const ws = wb.Sheets[targetSheetName];
            const aoa: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
            if (aoa.length < 2) {
                toast.error('Sheet appears empty');
                if (fileInputRef.current) fileInputRef.current.value = '';
                return;
            }
            const headers = (aoa[0] || []).map((h) => String(h || '').trim());
            const rejectionIdx = headers.findIndex((h) => h.toLowerCase() === 'rejection reason');
            const cleanColCount = rejectionIdx >= 0 ? rejectionIdx : headers.length;
            const cleanHeaders = headers.slice(0, cleanColCount);

            const parsedRows: any[] = [];
            for (let r = 1; r < aoa.length; r++) {
                const rawArr = aoa[r] || [];
                const trimmed = rawArr.slice(0, cleanColCount);
                if (trimmed.every((v) => String(v ?? '').trim() === '')) continue;
                const obj: Record<string, any> = { rowIndex: r + 1, rawAoA: trimmed };
                cleanHeaders.forEach((h, idx) => {
                    if (h) obj[h] = trimmed[idx];
                });
                parsedRows.push(obj);
            }

            if (!parsedRows.length) {
                toast.error('No patient rows found in file');
                if (fileInputRef.current) fileInputRef.current.value = '';
                return;
            }

            setIsImporting(true);
            const previewRes = await api.previewPatientImport(parsedRows);
            setIsImporting(false);
            if (!previewRes.success || !previewRes.data) {
                toast.error((previewRes as any)?.error || 'Preview failed');
                if (fileInputRef.current) fileInputRef.current.value = '';
                return;
            }
            setPatientPreview({
                isOpen: true,
                fileName: file.name,
                greenRows: previewRes.data.green || [],
                yellowRows: previewRes.data.yellow || [],
                redRows: previewRes.data.red || [],
                originalHeaderAoA: [cleanHeaders],
                originalColCount: cleanColCount,
            });
        } catch (err: any) {
            setIsImporting(false);
            toast.error(err?.message || 'Failed to parse patient Excel');
        } finally {
            setIsParsingImport(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
        return;
        const reader = new FileReader();
        reader.onload = async (e) => {
            const text = e.target?.result as string;
            if (!text) {
                if (fileInputRef.current) fileInputRef.current.value = '';
                return;
            }

            const parsed = parsePatientCsv(text);
            if (parsed.headerError) {
                toast.error(parsed.headerError);
                setImportSummary({
                    fileName: file.name,
                    totalRows: parsed.totalInputRows,
                    processedRows: 0,
                    currentBatch: 0,
                    totalBatches: 0,
                    inserted: 0,
                    alreadyImported: 0,
                    failed: 0,
                    failures: [],
                    rawHeaders: parsed.rawHeaders,
                    rawCellsByRow: parsed.rawCellsByRow,
                    interruptedError: parsed.headerError,
                    completed: true,
                });
                if (fileInputRef.current) fileInputRef.current.value = '';
                return;
            }

            const BATCH_SIZE = 250;
            const totalBatches = Math.ceil(parsed.validRows.length / BATCH_SIZE);
            let inserted = 0;
            let alreadyImported = 0;
            let failed = parsed.failures.length;
            let processedRows = parsed.failures.length;
            const allFailures: CsvRowFailure[] = [...parsed.failures];
            let interruptedError: string | undefined;

            setIsImporting(true);
            setImportSummary({
                fileName: file.name,
                totalRows: parsed.totalInputRows,
                processedRows,
                currentBatch: 0,
                totalBatches,
                inserted,
                alreadyImported,
                failed,
                failures: [...allFailures],
                rawHeaders: parsed.rawHeaders,
                rawCellsByRow: parsed.rawCellsByRow,
                completed: false,
            });

            for (let b = 0; b < totalBatches; b++) {
                const batch = parsed.validRows.slice(b * BATCH_SIZE, (b + 1) * BATCH_SIZE);
                try {
                    const res = await api.bulkImportPatients(batch);
                    const batchData = res?.data;
                    inserted += batchData?.inserted ?? 0;
                    alreadyImported += batchData?.alreadyImported ?? 0;
                    failed += batchData?.failed ?? 0;
                    if (Array.isArray(batchData?.failures) && batchData.failures.length > 0) {
                        allFailures.push(
                            ...batchData.failures.map((bf) => ({
                                ...bf,
                                rawCells: parsed.rawCellsByRow[bf.row],
                            })),
                        );
                    }
                    processedRows += batch.length;

                    setImportSummary({
                        fileName: file.name,
                        totalRows: parsed.totalInputRows,
                        processedRows,
                        currentBatch: b + 1,
                        totalBatches,
                        inserted,
                        alreadyImported,
                        failed,
                        failures: [...allFailures],
                        rawHeaders: parsed.rawHeaders,
                        rawCellsByRow: parsed.rawCellsByRow,
                        completed: false,
                    });
                } catch (err: any) {
                    interruptedError = `Upload interrupted at batch ${b + 1} of ${totalBatches}: ${err?.message || 'Request failed'}. Committed batches are preserved; you can safely re-upload this CSV to resume.`;
                    break;
                }
            }

            allFailures.sort((a, b) => a.row - b.row);
            setImportSummary({
                fileName: file.name,
                totalRows: parsed.totalInputRows,
                processedRows,
                currentBatch: totalBatches,
                totalBatches,
                inserted,
                alreadyImported,
                failed,
                failures: allFailures,
                rawHeaders: parsed.rawHeaders,
                rawCellsByRow: parsed.rawCellsByRow,
                interruptedError,
                completed: true,
            });
            setIsImporting(false);

            if (interruptedError) {
                toast.error(`Import interrupted after ${inserted + alreadyImported} rows (${inserted} inserted).`);
            } else if (failed > 0) {
                toast(`Import finished: ${inserted} inserted, ${alreadyImported} already imported, ${failed} failed.`);
            } else {
                toast.success(`Import complete: ${inserted} inserted, ${alreadyImported} already imported.`);
            }

            if (inserted > 0) {
                fetchPatients();
            }
            if (fileInputRef.current) fileInputRef.current.value = '';
        };
        reader.readAsText(file);
    };

    // Booking Modal State
    const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);
    const [patientForBooking, setPatientForBooking] = useState<Patient | null>(null);

    const filteredPatients = patients;

    const handleBookingConfirm = (details: unknown) => {
        console.log('Booking confirmed for:', patientForBooking?.name, details);
        setIsBookingModalOpen(false);
        setPatientForBooking(null);
    };

    // Summary Metrics (clinic-wide totals from backend, with page fallback only before first load)
    // Calculate Summary Metrics
    const currentMonth = new Date().toISOString().substring(0, 7);
    const totalPatients = summaryMetrics ? summaryMetrics.totalPatients : totalItems || patients.length;
    const activePatients = summaryMetrics
        ? summaryMetrics.activeCases
        : patients.filter(p => p.status === 'Active').length;
    const newThisMonth = summaryMetrics
        ? summaryMetrics.newThisMonth
        : patients.filter(p => p.registrationDate && p.registrationDate.startsWith(currentMonth)).length;

    return (
        <div className="flex flex-col min-h-full md:h-full gap-3 sm:gap-4 lg:gap-6 relative w-full max-w-full overflow-x-hidden">

            {/* Summary Metrics (Mint Bento SaaS) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="bg-white border border-[rgba(13,14,16,0.04)] rounded-3xl p-5 flex flex-col justify-between gap-2">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-[#8B929A]">Total patients</span>
                        <div className="w-7 h-7 rounded-full bg-[#F4F5F7] flex items-center justify-center text-[#0D0E10]">
                            <Users size={14} />
                        </div>
                    </div>
                    <h3 className="font-display text-2xl font-bold text-[#0D0E10]">{totalPatients.toLocaleString()}</h3>
                    <div className="flex items-center gap-[3px] w-full overflow-hidden pt-1">
                        {Array.from({ length: 36 }).map((_, idx) => (
                            <span key={idx} className={`w-[2px] rounded-full ${idx === 27 ? 'h-5 bg-[#5EF29A]' : idx < 28 ? 'h-3.5 bg-[#5EF29A]' : 'h-3.5 bg-[#E5E7EB]'}`} />
                        ))}
                    </div>
                </div>
                <div className="bg-white border border-[rgba(13,14,16,0.04)] rounded-3xl p-5 flex flex-col justify-between gap-2">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-[#8B929A]">Recently joined</span>
                        <div className="w-7 h-7 rounded-full bg-[#F4F5F7] flex items-center justify-center text-[#0D0E10]">
                            <Calendar size={14} />
                        </div>
                    </div>
                    <div className="flex items-baseline justify-between">
                        <h3 className="font-display text-2xl font-bold text-[#0D0E10]">{newThisMonth.toLocaleString()}</h3>
                        <span className="text-[11px] text-[#8B929A]">this month</span>
                    </div>
                </div>
                <div className="relative rounded-3xl bg-gradient-to-br from-[#6BF5A3]/85 via-[#8EF8B9]/75 to-[#D4FDE5]/65 backdrop-blur-xl border border-white/60 shadow-[0_12px_32px_rgba(94,242,154,0.18)] p-5 flex flex-col justify-between gap-2">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#0D0E10]">Active patients</span>
                        <div className="w-7 h-7 rounded-full bg-white/50 flex items-center justify-center text-[#0D0E10]">
                            <Activity size={14} />
                        </div>
                    </div>
                    <div className="flex flex-wrap items-baseline gap-2">
                        <h3 className="font-display text-2xl font-bold text-[#0D0E10]">{activePatients.toLocaleString()}</h3>
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-white/60 text-[#0D0E10] whitespace-nowrap">
                            {totalPatients > 0 ? `${Math.round((activePatients / totalPatients) * 100)}% Active` : '0%'}
                        </span>
                    </div>
                </div>
                <div className="bg-white border border-[rgba(13,14,16,0.04)] rounded-3xl p-5 flex flex-col justify-between gap-2">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-medium text-[#8B929A]">Needs review</span>
                        <div className="w-7 h-7 rounded-full bg-[#F4F5F7] flex items-center justify-center text-[#0D0E10]">
                            <FileText size={14} />
                        </div>
                    </div>
                    <h3 className="font-display text-2xl font-bold text-[#0D0E10]">{patients.filter(p => p.status !== 'Active').length}</h3>
                </div>
            </div>

            {/* Content Area - Main List */}
            <div className="flex-none md:flex-1 flex flex-col bg-white rounded-2xl shadow-2xs border border-slate-200/80 md:overflow-hidden min-w-0">
                {/* Top Action Bar */}
                <div className="p-3.5 border-b border-slate-100 bg-white flex flex-col xl:flex-row xl:items-center justify-between gap-3">

                    {/* Pill Filters + Search */}
                    <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto">
                        <div className="inline-flex items-center gap-1.5 mr-2">
                            {[
                                { label: 'ALL', value: 'All Patients' },
                                { label: 'Active', value: 'Active' },
                                { label: 'Inactive', value: 'In Active' },
                            ].map((pill) => {
                                const isActive = filterStatus === pill.value;
                                return (
                                    <button
                                        key={pill.value}
                                        type="button"
                                        onClick={() => {
                                            setCurrentPage(1);
                                            setFilterStatus(pill.value);
                                        }}
                                        className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${isActive
                                            ? 'bg-slate-900 text-white shadow-xs'
                                            : 'text-slate-600 hover:bg-slate-100'
                                            }`}
                                    >
                                        {pill.label}
                                    </button>
                                );
                            })}
                        </div>

                        <div className="flex items-center w-full sm:w-auto sm:min-w-[260px]">
                            <Input
                                placeholder="Search by name, UHID or mobile..."
                                value={searchTerm}
                                onChange={(e) => {
                                    setCurrentPage(1);
                                    setSearchTerm(e.target.value);
                                }}
                                className="w-full text-xs rounded-full"
                            />
                        </div>

                        {canViewAllBranches && (
                            <label className="inline-flex items-center gap-1.5 bg-white border border-brand-border rounded-md px-2.5 py-1.5 text-xs font-semibold text-slate-700 cursor-pointer h-8.5">
                                <input
                                    type="checkbox"
                                    checked={allBranches}
                                    onChange={(e) => {
                                        setCurrentPage(1);
                                        setAllBranches(e.target.checked);
                                    }}
                                    className="rounded border-slate-300 text-brand-primary focus:ring-brand-primary"
                                />
                                All Branches
                            </label>
                        )}

                        <select
                            value={filterGender}
                            onChange={(e) => {
                                setCurrentPage(1);
                                setFilterGender(e.target.value);
                            }}
                            className="bg-white border border-brand-border rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-brand-primary transition-colors shadow-2xs cursor-pointer h-8.5"
                        >
                            <option value="All Genders">All Genders</option>
                            <option value="Female">Female</option>
                            <option value="Male">Male</option>
                            <option value="Other">Other</option>
                        </select>

                        <input
                            type="month"
                            value={filterMonth}
                            onChange={(e) => {
                                setCurrentPage(1);
                                setFilterMonth(e.target.value);
                            }}
                            className="bg-white border border-brand-border rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-brand-primary transition-colors shadow-2xs cursor-pointer h-8.5"
                            title="Filter by Registration Month"
                        />

                        {(searchTerm || filterStatus !== 'All Patients' || filterGender !== 'All Genders' || filterMonth) && (
                            <button
                                onClick={() => {
                                    setCurrentPage(1);
                                    setSearchTerm('');
                                    setFilterStatus('All Patients');
                                    setFilterGender('All Genders');
                                    setFilterMonth('');
                                }}
                                className="text-xs font-semibold text-slate-500 hover:text-rose-600 transition-colors px-2 py-1"
                            >
                                Reset Filters
                            </button>
                        )}
                    </div>

                    {/* Action Buttons */}
                    <div className="flex items-center gap-2 flex-shrink-0 self-end xl:self-auto">
                        <input
                            type="file"
                            ref={fileInputRef}
                            onChange={handleFileChange}
                            accept=".xlsx,.xls,.csv"
                            className="hidden"
                        />
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={handleExportCSV}
                            title="Export to CSV"
                        >
                            <Download size={13} className="mr-1.5" /> Export
                        </Button>
                        {isOrgAdmin && (
                            <>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => {
                                        const headers = [
                                            'PatientId',
                                            'Name',
                                            'Gender/Age',
                                            'Surrogate',
                                            'Nationality',
                                            'Phone',
                                            'Treatment Doctor',
                                            'Email',
                                            'Education',
                                            'Referred Type',
                                            'Referred Details',
                                            'Marketing Person',
                                            'Reason Of Visit',
                                            'Area',
                                            'Reg.At',
                                            'Reg.By',
                                            'Status',
                                        ];
                                        const ws = XLSX.utils.aoa_to_sheet([headers]);
                                        const wb = XLSX.utils.book_new();
                                        XLSX.utils.book_append_sheet(wb, ws, 'Original Data');
                                        XLSX.writeFile(wb, 'Patient_Import_Format.xlsx');
                                    }}
                                    title="Download Empty Patient Import Format (.xlsx)"
                                >
                                    <FileText size={13} className="mr-1.5" /> Format
                                </Button>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={handleImportClick}
                                    disabled={isImporting}
                                    title="Import Patients (Org Admin Only)"
                                >
                                    <Upload size={13} className="mr-1.5" /> {isImporting ? 'Checking...' : 'Import'}
                                </Button>
                            </>
                        )}
                        <Button
                            variant="primary"
                            size="sm"
                            onClick={() => {
                                setLeadForConversion(null);
                                setIsNewPatientMode(true);
                            }}
                        >
                            <UserPlus size={13} className="mr-1.5" /> New Patient
                        </Button>
                    </div>
                </div>

                {/* Import Progress & Summary Banner */}
                {importSummary && (
                    <div className="px-3.5 py-2.5 border-b border-brand-border bg-sky-50/60 flex flex-col gap-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-3">
                                <span className="font-bold text-slate-800">
                                    {isImporting
                                        ? `Importing ${importSummary.fileName} (Batch ${importSummary.currentBatch}/${importSummary.totalBatches})...`
                                        : `Import Summary — ${importSummary.fileName}`}
                                </span>
                                <span className="text-slate-600">Total: <strong>{importSummary.totalRows}</strong></span>
                                <span className="text-emerald-700">Inserted: <strong>{importSummary.inserted}</strong></span>
                                <span className="text-sky-700">Already Imported: <strong>{importSummary.alreadyImported}</strong></span>
                                <span className={importSummary.failed > 0 ? 'text-rose-700' : 'text-slate-600'}>
                                    Failed: <strong>{importSummary.failed}</strong>
                                </span>
                            </div>
                            <div className="flex items-center gap-2">
                                {importSummary.failures.length > 0 && (
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={handleDownloadFailureReport}
                                    >
                                        <Download size={12} className="mr-1" /> Download Failure Report ({importSummary.failures.length})
                                    </Button>
                                )}
                                {!isImporting && (
                                    <button
                                        onClick={() => setImportSummary(null)}
                                        className="text-xs font-semibold text-slate-500 hover:text-slate-800 px-2 py-1"
                                    >
                                        Dismiss
                                    </button>
                                )}
                            </div>
                        </div>
                        {importSummary.totalRows > 0 && (
                            <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                <div
                                    className="h-full bg-brand-primary transition-all duration-200"
                                    style={{ width: `${Math.min(100, Math.round((importSummary.processedRows / importSummary.totalRows) * 100))}%` }}
                                />
                            </div>
                        )}
                        {importSummary.interruptedError && (
                            <p className="text-rose-700 font-medium">{importSummary.interruptedError}</p>
                        )}
                    </div>
                )}

                {/* Mobile Stacked Cards (Zero sideways scroll) */}
                <div className="md:hidden divide-y divide-slate-100 bg-white">
                    {filteredPatients.map((patient) => (
                        <button
                            key={patient.id}
                            type="button"
                            onClick={() => setSelectedPatient(patient)}
                            className="w-full text-left p-3.5 flex flex-col gap-2 active:bg-slate-50"
                        >
                            <div className="flex items-start justify-between gap-2">
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <div className="w-9 h-9 rounded-full bg-[#F4F5F7] text-[#0D0E10] flex items-center justify-center font-bold text-xs shrink-0">
                                        {String(patient.name).charAt(0).toUpperCase()}
                                    </div>
                                    <div className="min-w-0">
                                        <p className="font-bold text-slate-900 text-sm truncate">{patient.name}</p>
                                        <p className="text-xs font-mono text-slate-500 truncate">{patient.uhid}</p>
                                    </div>
                                </div>
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${patient.status === 'Active'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-slate-100 text-slate-600 border-slate-200'
                                    }`}>
                                    {patient.status}
                                </span>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-slate-600">
                                <span>{patient.mobile || '--'}</span>
                                <span>{patient.gender || '--'}</span>
                                <span className="text-slate-400">{patient.registrationDate}</span>
                            </div>
                        </button>
                    ))}
                    {filteredPatients.length === 0 && (
                        <div className="px-6 py-10 text-center text-slate-400">
                            <p className="font-semibold text-xs text-slate-600">No patients found matching current filters.</p>
                        </div>
                    )}
                </div>

                {/* Tablet & Desktop Table */}
                <div className="hidden md:block flex-1 overflow-auto custom-scrollbar">
                    <table className="w-full text-left border-collapse">
                        <thead className="bg-slate-50 sticky top-0 z-20 border-b border-brand-border">
                            <tr>
                                <th className="px-3.5 py-2.5 text-[11px] font-semibold text-slate-500 uppercase tracking-tight">Patient Name / IDs</th>
                                <th className="px-3.5 py-2.5 text-[11px] font-semibold text-slate-500 uppercase tracking-tight">Contact</th>
                                <th className="px-3.5 py-2.5 text-[11px] font-semibold text-slate-500 uppercase tracking-tight">Gender</th>
                                <th className="px-3.5 py-2.5 text-[11px] font-semibold text-slate-500 uppercase tracking-tight">Reg. Date</th>
                                <th className="px-3.5 py-2.5 text-[11px] font-semibold text-slate-500 uppercase tracking-tight">Status</th>
                                <th className="px-3.5 py-2.5 text-[11px] font-semibold text-slate-500 uppercase tracking-tight text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 bg-white">
                            {filteredPatients.map((patient, idx) => (
                                <tr
                                    key={patient.id}
                                    className={`hover:bg-slate-50/80 transition-colors group cursor-pointer ${idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/30'}`}
                                    onClick={() => setSelectedPatient(patient)}
                                >
                                    <td className="px-3.5 py-2.5">
                                        <div className="flex items-center space-x-2.5">
                                            <div className="w-7 h-7 rounded-md bg-sky-50 text-brand-primary flex items-center justify-center font-bold text-xs border border-sky-200">
                                                {String(patient.name).charAt(0).toUpperCase()}
                                            </div>
                                            <div>
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    <p className="font-bold text-slate-900 text-xs group-hover:text-brand-primary transition-colors">{patient.name}</p>
                                                    {(() => {
                                                        const pcid = (patient as any).clinic_id;
                                                        const isOtherBranch = Boolean(pcid && currentUserInfo?.clinic_id && pcid !== currentUserInfo.clinic_id);
                                                        if (!(canViewAllBranches && allBranches) && !isOtherBranch) return null;
                                                        const b = (currentUserInfo?.branches || []).find((x: any) => x.clinic_id === pcid);
                                                        const label = (patient as any).branch_code || b?.branch_code || (patient as any).branch_name || b?.name;
                                                        if (!label) return null;
                                                        return (
                                                            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${isOtherBranch
                                                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                                                : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                                                }`}>
                                                                {label}
                                                            </span>
                                                        );
                                                    })()}
                                                </div>
                                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 mt-0.5">
                                                    <span>OPDesk Patient ID: <span className="font-mono text-slate-600">{patient.uhid}</span></span>
                                                    <span className="text-slate-300">|</span>

                                                </div>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="px-3.5 py-2.5 text-xs text-slate-600 font-medium">{patient.mobile}</td>
                                    <td className="px-3.5 py-2.5 text-xs text-slate-800 font-medium">{patient.gender}</td>
                                    <td className="px-3.5 py-2.5 text-xs text-slate-500">{patient.registrationDate}</td>
                                    <td className="px-3.5 py-2.5">
                                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${patient.status === 'Active' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                                            patient.status === 'Discharged' ? 'bg-sky-50 text-sky-700 border-sky-200' :
                                                'bg-slate-100 text-slate-600 border-slate-200'
                                            }`}>
                                            {patient.status}
                                        </span>
                                    </td>
                                    <td className="px-3.5 py-2.5 text-right">
                                        <div className="flex items-center justify-end space-x-1.5" onClick={(e) => e.stopPropagation()}>
                                            <button
                                                className="px-2.5 py-1 text-xs font-semibold text-slate-600 hover:text-brand-primary bg-white hover:bg-slate-50 border border-slate-200 rounded-md shadow-2xs transition-colors flex items-center gap-1"
                                                onClick={() => setSelectedPatient(patient)}
                                            >
                                                <FileText size={12} />
                                                <span>Profile</span>
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                            {filteredPatients.length === 0 && (
                                <tr>
                                    <td colSpan={6} className="px-6 py-12 text-center text-slate-400">
                                        <div className="flex flex-col items-center justify-center">
                                            <Filter size={24} className="opacity-30 mb-2" />
                                            <p className="font-semibold text-xs text-slate-600">No patients found matching current filters.</p>
                                            <p className="text-[11px] text-slate-400 mt-0.5">Try searching with a different name or clear filters.</p>
                                        </div>
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>

                <div className="pb-2 md:pb-0">
                    <Pagination
                        currentPage={currentPage}
                        totalPages={totalPages}
                        onPageChange={setCurrentPage}
                        totalItems={totalItems}
                        itemsPerPage={itemsPerPage}
                    />
                </div>
            </div>

            {isNewPatientMode && createPortal(
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-6 md:p-10 py-10">
                    <ClinicRegistrationForm
                        initialData={leadForConversion || {}}
                            registerOnly = { true}
                            onSuccess = {(patientId, _apptId, createdPatient) => {
                        setIsNewPatientMode(false);
                    setLeadForConversion(null);
                    fetchPatients();
                    if (createdPatient || patientId) {
                        setSelectedPatient(createdPatient || { id: patientId });
                            }
                        }}
                    onCancel={() => {
                        setIsNewPatientMode(false);
                        setLeadForConversion(null);
                    }}
                    />
                </div>,
                document.body
            )}

            {/* Patient Profile Overlay */}
            {selectedPatient && (
                <PatientProfile
                    patient={selectedPatient}
                    onClose={() => setSelectedPatient(null)}
                    onPatientUpdate={fetchPatients}
                    userRole={userRole}
                />
            )}

            {/* Book Appointment Modal */}
            <BookAppointmentModal
                isOpen={isBookingModalOpen}
                onClose={() => setIsBookingModalOpen(false)}
                onConfirm={handleBookingConfirm}
            />
            {isParsingImport && (
                <div className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 px-8 py-6 max-w-sm w-full text-center space-y-3">
                        <div className="w-10 h-10 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto" />
                        <h4 className="text-base font-bold text-slate-900">Processing Patient Excel...</h4>
                        <p className="text-xs text-slate-600">
                            Reading rows and checking for duplicates. Please wait...
                        </p>
                    </div>
                </div>
            )}
            {patientPreview && (
                <ImportPreviewModal
                    isOpen={patientPreview.isOpen}
                    mode="patient"
                    fileName={patientPreview.fileName}
                    greenRows={patientPreview.greenRows}
                    yellowRows={patientPreview.yellowRows}
                    redRows={patientPreview.redRows}
                    originalHeaderAoA={patientPreview.originalHeaderAoA}
                    originalColCount={patientPreview.originalColCount}
                    isCommitting={isPreviewCommitting}
                    commitProgress={previewProgress}
                    onClose={() => setPatientPreview(null)}
                    onImportAllGreen={async () => {
                        if (!patientPreview.greenRows.length) return;
                        setIsPreviewCommitting(true);
                        const total = patientPreview.greenRows.length;
                        let insertedTotal = 0;
                        try {
                            for (let i = 0; i < total; i += 500) {
                                const chunk = patientPreview.greenRows.slice(i, i + 500);
                                setPreviewProgress({ done: i, total });
                                const res = await api.commitPatientImport(chunk);
                                if (res.success && res.data) {
                                    insertedTotal += res.data.inserted || 0;
                                }
                            }
                            setPreviewProgress({ done: total, total });
                            toast.success(`Imported ${insertedTotal.toLocaleString()} clean patients`);
                            setPatientPreview((prev) => (prev ? { ...prev, greenRows: [] } : null));
                            fetchPatients();
                        } catch (err: any) {
                            toast.error(err?.message || 'Patient import failed');
                        } finally {
                            setIsPreviewCommitting(false);
                            setPreviewProgress(null);
                        }
                    }}
                    onRecheckResolved={async (editedRows) => {
                        setIsPreviewCommitting(true);
                        try {
                            const previewRes = await api.previewPatientImport(editedRows);
                            if (!previewRes.success || !previewRes.data) {
                                toast.error('Re-check failed');
                                return;
                            }
                            const nowGreen = previewRes.data.green || [];
                            const stillYellow = previewRes.data.yellow || [];
                            const stillRed = previewRes.data.red || [];
                            toast.success(`Re-checked: ${nowGreen.length} moved to Green, ${stillYellow.length + stillRed.length} still need review`);
                            setPatientPreview((prev) =>
                                prev
                                    ? {
                                        ...prev,
                                        greenRows: [...prev.greenRows, ...nowGreen],
                                        yellowRows: stillYellow,
                                        redRows: stillRed,
                                    }
                                    : null,
                            );
                        } catch (err: any) {
                            toast.error(err?.message || 'Re-check failed');
                        } finally {
                            setIsPreviewCommitting(false);
                        }
                    }}
                />
            )}
        </div>
    );
};

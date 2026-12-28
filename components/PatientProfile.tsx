import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
    X, Calendar, Phone, Mail, FileText, Activity,
    Clock, CreditCard, Plus, Pill, Stethoscope,
    MessageSquare, Download, Upload, User, AlertCircle, CheckCircle2, Trash2, Eye, RefreshCw, ChevronRight, ArrowLeft,
    Heart, Thermometer, Scale, Sparkles, ExternalLink, Loader2
} from 'lucide-react';
import { Patient, Appointment, FinancialRecord, PatientDocument, UserRole } from '../types';
import { api } from '../services/api';
import { BookAppointmentModal } from './AppointmentModals';
import { TimelineContainer } from './timeline/TimelineContainer';
import { HealthMetricsEntryModal } from './HealthMetricsEntryModal';
import { DynamicTrendChart, ClinicalAlertsWidget, ConditionsWidget, TreatmentsWidget, VitalsHistoryWidget } from './PatientWidgets';
import { useRealtimeVitals } from '../hooks/useRealtimeVitals';
import { DigitalPrescriptionModal, PrescriptionData } from './DigitalPrescriptionModal';
import { UnifiedConsultationPad } from './UnifiedConsultationPad';
import toast from 'react-hot-toast';
import AbhaIntegrationWidget from './AbhaIntegrationWidget';
import { IvfCaseSheetSuite } from './specialties/ivf/IvfCaseSheetSuite';
import { PatientFollowUps } from './PatientFollowUps';
import { PatientClinicalSheet } from './PatientClinicalSheet';
import { OrderTreatmentModal } from './OrderTreatmentModal';
import { billingApi, BillingRow } from '../services/billingApi';
import { getOriginalPatientId } from '../utils/patientIdUtils';


interface PatientProfileProps {
    patient: Patient;
    onClose: () => void;
    userRole?: string;
    onCompleteConsultation?: () => void;
    onPatientUpdate?: () => void;
    initialTab?: string;
}

// MOCK_APPOINTMENTS removed
const MOCK_APPOINTMENTS: Appointment[] = [];
// MOCK_DOCUMENTS removed
const MOCK_DOCUMENTS: PatientDocument[] = [];

export const PatientProfile: React.FC<PatientProfileProps> = ({ patient: initialPatient, onClose, userRole, onCompleteConsultation, onPatientUpdate, initialTab = 'overview' }) => {
    const [patient, setPatient] = useState<Patient>(initialPatient);
    const originalPatientId = getOriginalPatientId(patient);
    const [activeTab, setActiveTab] = useState<string>(initialTab);
    const [isEditing, setIsEditing] = useState(false);
    const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);

    useEffect(() => {
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = 'unset';
        };
    }, []);
    const [isConsultationComplete, setIsConsultationComplete] = useState(false);
    const [patientAppointments, setPatientAppointments] = useState<Appointment[]>([]);
    const [patientDocuments, setPatientDocuments] = useState<PatientDocument[]>([]);
    const [doctors, setDoctors] = useState<any[]>([]);
    const [isAssigningDoctor, setIsAssigningDoctor] = useState(false);
    const [selectedDoctorId, setSelectedDoctorId] = useState('');
    const [isSavingDoctor, setIsSavingDoctor] = useState(false);
    const [isStatusDropdownOpen, setIsStatusDropdownOpen] = useState(false);
    const [isResetPinModalOpen, setIsResetPinModalOpen] = useState(false);
    const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
    const [patientBills, setPatientBills] = useState<BillingRow[]>([]);

    // Vitals Modal & History State
    const [showVitalsHistory, setShowVitalsHistory] = useState(false);
    const [isVitalsModalOpen, setIsVitalsModalOpen] = useState(false);
    const [isOrderTreatmentOpen, setIsOrderTreatmentOpen] = useState(false);
    const [vitalType, setVitalType] = useState('Blood Pressure');
    const [vitalValue, setVitalValue] = useState('');
    const [vitalUnit, setVitalUnit] = useState('mmHg');
    const [savingVitals, setSavingVitals] = useState(false);

    const handleSaveVitals = async (e: React.FormEvent) => {
        e.preventDefault();
        setSavingVitals(true);
        try {
            await api.addPatientVitals(patient.id, {
                vitals: [{
                    vital_type: vitalType,
                    value: vitalValue,
                    unit: vitalUnit,
                    recorded_at: new Date().toISOString()
                }]
            });
            setIsVitalsModalOpen(false);
            setVitalValue('');
            fetchDashboardMetrics();
        } catch (err) {
            console.error("Failed to save vitals", err);
            toast.error("Failed to save vitals");
        } finally {
            setSavingVitals(false);
        }
    };
    const [isDigitalPrescriptionModalOpen, setIsDigitalPrescriptionModalOpen] = useState(false);
    const [consultationNote, setConsultationNote] = useState('');
    const [isSavingNote, setIsSavingNote] = useState(false);
    const [historyNotes, setHistoryNotes] = useState<any[]>([]);

    // Dashboard Data
    const [dashboardData, setDashboardData] = useState<any>(null);
    const [isLoadingDashboard, setIsLoadingDashboard] = useState(false);

    // PIN Reset State
    const [newPinInput, setNewPinInput] = useState('');
    const [isResettingPin, setIsResettingPin] = useState(false);
    const [resetPinSuccess, setResetPinSuccess] = useState<string | null>(null);

    const fileInputRef = React.useRef<HTMLInputElement>(null);
    const [uploadingDoc, setUploadingDoc] = useState(false);
    const [docTypeToUpload, setDocTypeToUpload] = useState('prescription');
    const [previewDoc, setPreviewDoc] = useState<any>(null);

    // Metrics Entry
    const [isMetricsModalOpen, setIsMetricsModalOpen] = useState(false);

    const fetchPatientDocuments = async () => {
        try {
            // Fetch manually uploaded docs
            const response = await api.getPatientDocuments(patient.id);
            const manualDocs = response?.data || (Array.isArray(response) ? response : []);

            // Fetch system-generated docs (prescriptions, summaries)
            let generatedDocs = [];
            try {
                const genResponse = await api.getGeneratedDocuments(patient.id);
                if (Array.isArray(genResponse)) {
                    generatedDocs = genResponse.map(d => ({
                        id: d.id,
                        patientId: patient.id,
                        type: d.type === 'prescription' ? 'Prescription' : d.type,
                        name: d.file_name,
                        url: d.signed_url,
                        uploadDate: d.created_at ? new Date(d.created_at).toLocaleDateString() : 'Just now',
                        status: d.generation_status || 'published',
                        generation_status: d.generation_status
                    }));
                }
            } catch (err) {
                console.warn("Could not fetch generated docs", err);
            }

            const combined = [...(Array.isArray(manualDocs) ? manualDocs : []), ...generatedDocs];

            // Deduplicate by ID, merging properties intelligently
            const uniqueDocsMap = new Map();
            combined.forEach(rawDoc => {
                const docId = rawDoc.id;
                if (!docId) return;
                const existing = uniqueDocsMap.get(docId);
                const merged = {
                    ...existing,
                    ...rawDoc,
                    status: rawDoc.status || existing?.status || rawDoc.generation_status || 'published',
                    uploadDate: rawDoc.uploadDate || existing?.uploadDate || (rawDoc.created_at ? new Date(rawDoc.created_at).toLocaleDateString() : 'Just now'),
                    url: rawDoc.url || existing?.url || null,
                    type: rawDoc.type || existing?.type || 'Prescription'
                };
                uniqueDocsMap.set(docId, merged);
            });
            const deduplicatedDocs = Array.from(uniqueDocsMap.values());

            setPatientDocuments(deduplicatedDocs);

            // Auto-poll if any document is still generating/pending
            const hasPending = deduplicatedDocs.some(d => d.status === 'pending' || d.generation_status === 'pending');
            if (hasPending) {
                setTimeout(() => {
                    fetchPatientDocuments();
                }, 3000);
            }
        } catch (e) {
            console.warn("Failed to fetch documents", e);
        }
    };

    const fetchDashboardMetrics = async () => {
        setIsLoadingDashboard(true);
        try {
            const res = await api.getPatientDashboardData(patient.id);
            if (res?.data) {
                setDashboardData(res.data);
            }
        } catch (e) {
            console.warn("Failed to fetch dashboard metrics", e);
        } finally {
            setIsLoadingDashboard(false);
        }
    };

    useEffect(() => {
        if (activeTab === 'overview') {
            fetchDashboardMetrics();
        }
    }, [activeTab, patient.id]);

    useEffect(() => {
        if (!patient?.name) return;
        billingApi.getLedger({ search: patient.name, scope: 'org', month: 'all' }).then((res) => {
            if (res.success) setPatientBills(res.data || []);
        }).catch(() => { });
    }, [patient.id, patient.name]);

    // Live Supabase Sync for Vitals
    const handleVitalUpdate = React.useCallback((newVital: any) => {
        setDashboardData((prev: any) => {
            if (!prev) return prev;

            // Check if vital already exists (update vs insert)
            const exists = prev.vitals?.find((v: any) => v.id === newVital.id);
            let updatedVitals;
            if (exists) {
                updatedVitals = prev.vitals.map((v: any) => v.id === newVital.id ? newVital : v);
            } else {
                updatedVitals = [newVital, ...(prev.vitals || [])];
                // Optional: sort by created_at desc just in case
                updatedVitals.sort((a: any, b: any) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
            }

            // Cap at 50 records to prevent memory leak
            updatedVitals = updatedVitals.slice(0, 50);

            return {
                ...prev,
                vitals: updatedVitals
            };
        });
    }, []);

    const { isConnected } = useRealtimeVitals(patient.id, handleVitalUpdate, fetchDashboardMetrics);

    const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            const file = e.target.files[0];

            const MAX_FILE_SIZE = 25 * 1024 * 1024; // 25 MB
            if (file.size > MAX_FILE_SIZE) {
                toast('File size exceeds the 25MB limit. Please upload a smaller file.');
                if (fileInputRef.current) fileInputRef.current.value = '';
                return;
            }

            setUploadingDoc(true);

            try {
                // 1. Get Ticket
                const ticketRes = await api.getDocumentUploadTicket(file.name, file.size, docTypeToUpload);
                const { uploadUrl, path } = ticketRes.data;

                // 2. Upload to S3
                const s3Response = await fetch(uploadUrl, {
                    method: 'PUT',
                    body: file,
                    headers: {
                        'Content-Type': file.type || 'application/octet-stream'
                    }
                });

                if (!s3Response.ok) throw new Error('S3 upload failed');

                // 3. Register Document Metadata
                await api.registerDocument({
                    patient_id: patient.id,
                    name: file.name,
                    file_path: path,
                    file_size: file.size,
                    mime_type: file.type || 'application/octet-stream',
                    document_type: docTypeToUpload
                });

                toast("Document uploaded securely!");
                fetchPatientDocuments();
            } catch (err) {
                console.error("Upload failed", err);
                toast.error("Failed to upload document securely.");
            } finally {
                setUploadingDoc(false);
                if (fileInputRef.current) fileInputRef.current.value = '';
            }
        }
    };

    const fetchPatientAppointments = async () => {
        try {
            let items: any[] = [];

            // Fetch doctors if not loaded yet
            let doctorsList = doctors;
            if (doctorsList.length === 0) {
                try {
                    const docRes = await api.getDoctors();
                    doctorsList = docRes?.data || [];
                    setDoctors(doctorsList);
                } catch (e) {
                    console.warn("Failed to fetch doctors list", e);
                }
            }

            // 1. Try Specific Endpoint
            try {
                const response = await api.getPatientAppointments(patient.id);
                if (Array.isArray(response)) items = response;
                else if (response?.data && Array.isArray(response.data)) items = response.data;
                else if (response?.items && Array.isArray(response.items)) items = response.items;
                else if (response?.data?.items && Array.isArray(response.data.items)) items = response.data.items;
                else if (response?.appointments && Array.isArray(response.appointments)) items = response.appointments;
            } catch (e) {
                console.warn("Specific appointment fetch failed, trying fallback", e);
            }

            // 2. Fallback: If empty, try global list and filter client-side
            if (!items || items.length === 0) {
                try {
                    const globalRes = await api.getAppointments();
                    const globalItems = globalRes?.data?.items || (Array.isArray(globalRes) ? globalRes : []);
                    if (Array.isArray(globalItems)) {
                        items = globalItems.filter((a: any) =>
                            a.patient_id === patient.id ||
                            a.patientId === patient.id ||
                            (a.patient_name && a.patient_name.toLowerCase() === patient.name.toLowerCase())
                        );
                    }
                } catch (e) {
                    console.warn("Global appointment fetch failed", e);
                }
            }

            if (Array.isArray(items)) {
                const mapped = items.map((item: any) => {
                    const dId = item.doctor_id || item.doctorId;
                    let dName = item.doctor_name || item.doctorName;

                    if (!dName || dName === 'Unknown') {
                        const found = doctorsList.find(d => d.id === dId);
                        if (found) dName = found.name;
                    }

                    return {
                        id: item.id,
                        patientName: item.patient_name || item.patientName || patient.name,
                        doctorName: dName || 'Unknown',
                        doctorId: dId,
                        time: item.start_time || item.time || item.appointment_time,
                        date: item.appointment_date || item.date,
                        type: item.type || item.visit_reason || 'Consultation',
                        status: item.status,
                        resourceId: item.resource_id
                    };
                });
                // Sort by date descending
                mapped.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
                setPatientAppointments(mapped);
            }
        } catch (error) {
            console.error("Failed to fetch patient appointments", error);
        }
    };

    const fetchClinicalNotes = async () => {
        try {
            const res = await api.getClinicalNotes(patient.id);
            if (Array.isArray(res)) setHistoryNotes(res);
            else if (res?.data && Array.isArray(res.data)) setHistoryNotes(res.data);
            else if (res?.items) setHistoryNotes(res.items);
            else setHistoryNotes([]);
        } catch (e) {
            console.warn("Failed to fetch clinical notes", e);
        }
    };

    const fetchPatientDetails = async () => {
        try {
            const res = await api.getPatientById(patient.id);
            if (res && res.id) {
                setPatient(prev => ({ ...prev, ...res }));
            }
        } catch (e) {
            console.warn("Failed to fetch fresh patient details", e);
        }
    };

    const fetchDoctors = async () => {
        try {
            const res = await api.getDoctors();
            const docs = res?.data || (Array.isArray(res) ? res : []);
            setDoctors(docs);
            return docs;
        } catch (e) {
            console.warn("Failed to fetch doctors list", e);
            return [];
        }
    };

    const handleAssignDoctor = async (doctorIdToAssign: string) => {
        if (!doctorIdToAssign) {
            toast.error("Please select a doctor to assign.");
            return;
        }
        try {
            setIsSavingDoctor(true);
            await api.updatePatient(patient.id, { assigned_doctor_id: doctorIdToAssign });
            const assigned = doctors.find(d => d.id === doctorIdToAssign);
            const docDisplayName = assigned ? (assigned.name || [assigned.first_name, assigned.last_name].filter(Boolean).join(' ')) : 'Doctor';
            setPatient(prev => ({
                ...prev,
                assignedDoctorId: doctorIdToAssign,
                assigned_doctor_id: doctorIdToAssign,
                assignedDoctorName: docDisplayName
            }));
            toast.success(`Assigned to Dr. ${docDisplayName.replace(/^Dr\.?\s*/i, '')}`);
            setIsAssigningDoctor(false);
            if (onPatientUpdate) onPatientUpdate();
        } catch (err) {
            console.error("Failed to assign doctor", err);
            toast.error("Failed to assign primary doctor.");
        } finally {
            setIsSavingDoctor(false);
        }
    };

    useEffect(() => {
        fetchDoctors();
        fetchPatientDetails();
        fetchPatientAppointments();
        fetchPatientDocuments();
        fetchClinicalNotes();
    }, [patient.id]);

    const handleBookAppointment = async (formData: any) => {
        try {
            const selectedDoc = doctors.find(d => d.name === formData.consultant);
            const doctorId = selectedDoc ? selectedDoc.id : null;
            const doctorName = formData.consultant || '';

            // Determine if this is today (walk-in) or future
            const today = new Date();
            const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
            const isWalkIn = formData.date === todayStr;

            if (isWalkIn && doctorId) {
                // WALK-IN: Use QMS endpoint for immediate token
                const currentTime = today.getHours().toString().padStart(2, '0') + ':' + today.getMinutes().toString().padStart(2, '0');
                const qmsRes = await api.qmsWalkIn({
                    doctor_id: doctorId,
                    date: todayStr,
                    time: formData.time || currentTime,
                    mobile: patient.phone || patient.mobile || '',
                    name: patient.name || patient.fullname || '',
                    patient_id: patient.id,
                    doctor_name_snapshot: doctorName,
                    type: 'Consultation',
                    visit_reason: formData.visitReason || formData.notes || 'Consultation'
                });

                const newApptId = qmsRes?.appointment_id || qmsRes?.data?.appointment_id || `apt-${Date.now()}`;
                const token = qmsRes?.token_number || qmsRes?.data?.token_number;

                const newApt: Appointment = {
                    id: newApptId,
                    patientName: patient.name,
                    doctorName: doctorName,
                    doctorId: doctorId,
                    time: formData.time || currentTime,
                    date: todayStr,
                    type: 'Consultation',
                    status: 'Checked-In'
                };
                setPatientAppointments(prev => [newApt, ...prev]);

                if (token) {
                    toast.success(`Walk-in registered! Token: ${token}`);
                } else {
                    toast.success('Walk-in registered and checked in!');
                }
            } else {
                // FUTURE BOOKING: Use appointments endpoint
                const payload = {
                    patient_id: patient.id,
                    doctor_id: doctorId,
                    doctor_name_snapshot: doctorName,
                    appointment_date: formData.date,
                    start_time: formData.time,
                    type: 'Consultation',
                    status: 'Scheduled',
                    visit_reason: formData.visitReason || formData.notes || 'Consultation'
                };
                const response = await api.createAppointment(payload);
                let newId = `temp-${Date.now()}`;
                if (response && (response.id || (response.data && response.data.id))) {
                    newId = response.id || response.data.id;
                }

                const newApt: Appointment = {
                    id: newId,
                    patientName: patient.name,
                    doctorName: doctorName,
                    doctorId: doctorId,
                    time: formData.time,
                    date: formData.date,
                    type: 'Consultation',
                    status: 'Scheduled'
                };
                setPatientAppointments(prev => [newApt, ...prev]);
                toast.success('Appointment booked successfully!');
            }

            setIsBookingModalOpen(false);
            setTimeout(fetchPatientAppointments, 1000);

        } catch (error: any) {
            console.error("Failed to book appointment", error);
            toast.error(error?.message || error?.error || "Failed to book appointment.");
        }
    };

    const handleSaveDemographics = async () => {
        try {
            // Collect data from inputs using getElementById (simple for now)
            const getVal = (id: string) => (document.getElementById(id) as HTMLInputElement)?.value;

            const payload = {
                name: getVal('edit-name'),
                relation: getVal('edit-relation'),
                dob: getVal('edit-dob'),
                gender: getVal('edit-gender'),
                // Backend likely expects snake_case for these fields
                blood_group: getVal('edit-bloodGroup'),
                marital_status: getVal('edit-maritalStatus'),
                referral_doctor: getVal('edit-referralDoctor'),
                registration_date: getVal('edit-registrationDate'),
                uhid: getVal('edit-uhid'),
                aadhar: getVal('edit-aadhar'),

                // Keeping camelCase just in case the backend uses specific DTOs
                maritalStatus: getVal('edit-maritalStatus'),
                referralDoctor: getVal('edit-referralDoctor'),
                registrationDate: getVal('edit-registrationDate'),
            };

            const storedUser = (() => {
                try { return JSON.parse(localStorage.getItem('user') || 'null'); } catch { return null; }
            })();
            const patientClinicId = (patient as any).clinic_id;
            if (patientClinicId && storedUser?.clinic_id && patientClinicId !== storedUser.clinic_id) {
                const originBranch = (storedUser.branches || []).find((b: any) => b.clinic_id === patientClinicId);
                const originLabel = originBranch ? `${originBranch.branch_code ? `[${originBranch.branch_code}] ` : ''}${originBranch.name}` : 'another branch';
                if (!window.confirm(`This patient was registered at ${originLabel}. Confirm you want to update their record from your current branch?`)) {
                    return;
                }
            }

            await api.updatePatient(patient.id, payload);
            toast.success('Patient details updated successfully!');
            setIsEditing(false);
            if (onPatientUpdate) {
                onPatientUpdate();
            }
            onClose(); // Close to refresh external view, or we could refetch here
        } catch (error) {
            console.error("Failed to update patient", error);
            toast.error("Failed to update patient details.");
        }
    };

    const handleComplete = () => {
        setIsConsultationComplete(true);
    };

    const handleCloseAfterComplete = () => {
        if (onCompleteConsultation) onCompleteConsultation();
        else onClose();
    };

    const handleResetPin = async () => {
        setIsResettingPin(true);
        try {
            const res = await api.resetPatientPin(patient.id, newPinInput || undefined);
            setResetPinSuccess(res.newPin);
            setNewPinInput('');
        } catch (error: any) {
            toast.error(error.message || 'Failed to reset PIN');
        } finally {
            setIsResettingPin(false);
        }
    };

    // Determine tabs based on role
    const isClinical = userRole === UserRole.DOCTOR || userRole === UserRole.NURSE || userRole === 'Receptionist' || userRole === UserRole.ADMIN;

    // Determine if clinic is IVF/Fertility
    const userObj = JSON.parse(localStorage.getItem('user') || '{}');
    const clinicName = userObj.clinic_name || '';
    const specialization = userObj.specialization || '';
    const clinicSpecialty = userObj.clinic_specialty || '';

    // Show IVF tab if clinic is IVF/Fertility, or if it's the Medcy demo clinic, or if doctor specializes in IVF
    const isIvfClinic = String(clinicName).toLowerCase().includes('ivf') ||
        String(clinicName).toLowerCase().includes('fertility') ||
        String(clinicName).toLowerCase().includes('medcy') ||
        String(specialization).toLowerCase().includes('ivf') ||
        String(clinicSpecialty).toUpperCase() === 'IVF';

    const tabs = [
        { id: 'overview', label: 'Overview', shortLabel: 'Info' },
        ...(isIvfClinic ? [{ id: 'ivf', label: 'IVF Case Sheet', shortLabel: 'IVF' }] : []),
        { id: 'timeline', label: 'Timeline', shortLabel: 'Timeline' },
        { id: 'consultation', label: 'Consultation Notes', shortLabel: 'Notes' },
        { id: 'appointments', label: 'Appointments', shortLabel: 'Appts' },
        { id: 'followups', label: 'Follow-Ups', shortLabel: 'Follow-Ups' },
        { id: 'documents', label: 'Documents', shortLabel: 'Docs' },
    ];

    return createPortal(
        <div className="fixed inset-0 bg-brand-bg/90 z-50 flex flex-col animate-fade-in">
            <div className="w-full h-full bg-brand-surface shadow-none flex flex-col border-0 overflow-hidden">

                {/* Header */}
                <div className="px-6 py-4 border-b border-brand-border flex justify-between items-center bg-white shadow-2xs gap-4">
                    <div className="flex items-center space-x-4 min-w-0 flex-1">
                        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500 to-blue-600 text-white flex items-center justify-center text-lg font-black shadow-sm flex-shrink-0">
                            {patient.name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-3 flex-wrap">
                                <h2 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight truncate">{patient.name}</h2>
                                {(() => {
                                    try {
                                        const su = JSON.parse(localStorage.getItem('user') || 'null');
                                        const pcid = (patient as any).clinic_id;
                                        if (pcid && su?.clinic_id && pcid !== su.clinic_id) {
                                            const b = (su.branches || []).find((x: any) => x.clinic_id === pcid);
                                            const label = b ? `${b.branch_code ? `[${b.branch_code}] ` : ''}${b.name}` : 'Other Branch';
                                            return (
                                                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                                                    Home Branch: {label}
                                                </span>
                                            );
                                        }
                                    } catch { }
                                    return null;
                                })()}
                            </div>
                            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3.5 text-xs text-slate-500 mt-1">
                                <span className="flex items-center font-medium text-slate-700"><Phone size={12} className="mr-1 text-slate-400 flex-shrink-0" /> {patient.mobile}</span>
                                {patient.email && <span className="hidden md:flex items-center font-medium text-slate-700"><Mail size={12} className="mr-1 text-slate-400 flex-shrink-0" /> {patient.email}</span>}
                                <span className="px-2 py-0.5 bg-slate-100 rounded-md text-[11px] font-mono font-bold text-slate-700 border border-slate-200">ID: {patient.id.slice(0, 8)}</span>
                                <span className="px-2 py-0.5 bg-slate-100 rounded-md text-[11px] font-mono font-bold text-slate-700 border border-slate-200">OPDesk Patient ID: {patient.uhid || '—'}</span>

                                {patient.gender && <span className="px-2 py-0.5 bg-sky-50 text-sky-700 border border-sky-200 rounded-md font-bold text-xs">{patient.gender}</span>}
                                {patient.age && <span className="px-2 py-0.5 bg-sky-50 text-sky-700 border border-sky-200 rounded-md font-bold text-xs">{patient.age} Yrs</span>}
                                {patient.bloodGroup && <span className="px-2 py-0.5 bg-rose-50 text-rose-700 border border-rose-200 rounded-md text-xs font-bold">{patient.bloodGroup}</span>}
                            </div>
                        </div>
                    </div>
                    <div className="flex items-center space-x-2 flex-shrink-0">
                        {onCompleteConsultation && !isConsultationComplete && (
                            <button
                                onClick={handleComplete}
                                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-xs flex items-center transition-all active:scale-95 text-xs gap-1.5"
                            >
                                <CheckCircle2 size={14} /> Done
                            </button>
                        )}
                        <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-xl text-slate-400 hover:text-slate-800 transition-colors ml-1" title="Close">
                            <X size={20} />
                        </button>
                    </div>
                </div>

                {/* Tabs */}
                <div className="px-4 sm:px-6 border-b border-brand-border flex overflow-x-auto custom-scrollbar bg-brand-surface gap-1">
                    {tabs.map((tab) => (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id)}
                            className={`py-2.5 sm:py-3 px-3 sm:px-4 text-xs font-bold border-b-2 transition-all whitespace-nowrap flex-shrink-0 flex items-center gap-1.5 ${activeTab === tab.id
                                ? 'border-brand-primary text-brand-primary'
                                : 'border-transparent text-brand-textSecondary hover:text-brand-textPrimary hover:border-slate-300'
                                }`}
                        >
                            <span className="hidden sm:inline">{tab.label}</span>
                            <span className="sm:hidden">{tab.shortLabel}</span>
                        </button>
                    ))}
                </div>

                {/* Content */}
                {activeTab === 'ivf' ? (
                    <div className="flex-1 overflow-hidden flex flex-col bg-slate-50">
                        <IvfCaseSheetSuite
                            patientId={patient.id}
                            patientName={patient.name}
                            patientAge={patient.age?.toString() || ''}
                            patientGender={patient.gender || ''}
                        />
                    </div>
                ) : (
                    <div className="flex-1 overflow-y-auto overscroll-contain transform-gpu p-4 sm:p-6 lg:p-8 bg-brand-bg/30 custom-scrollbar">

                        {isConsultationComplete ? (
                            <div className="flex flex-col items-center justify-center h-full space-y-6 animate-fade-in">
                                <div className="w-24 h-24 bg-green-100 rounded-full flex items-center justify-center text-green-600 mb-4 shadow-sm">
                                    <CheckCircle2 size={48} />
                                </div>
                                <h2 className="text-3xl font-bold text-brand-textPrimary">Consultation Completed!</h2>
                                <p className="text-brand-textSecondary text-lg max-w-md text-center">
                                    You have successfully completed the consultation for <span className="font-bold text-brand-textPrimary">{patient.name}</span>.
                                </p>
                                <div className="flex space-x-4 mt-8">
                                    <button
                                        onClick={() => setIsConsultationComplete(false)}
                                        className="px-6 py-3 bg-brand-surface border border-brand-border text-brand-textPrimary font-bold rounded-xl hover:bg-brand-bg transition-colors"
                                    >
                                        Back to Profile
                                    </button>
                                    <button
                                        onClick={handleCloseAfterComplete}
                                        className="px-8 py-3 bg-brand-primary text-brand-bg font-bold rounded-xl shadow-lg shadow-brand-primary/20 hover:bg-brand-secondary transition-all active:scale-95"
                                    >
                                        Return to Dashboard
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <>

                                {activeTab === 'timeline' && (
                                    <TimelineContainer patientId={patient.id} />
                                )}

                                {activeTab === 'followups' && (
                                    <PatientFollowUps patientId={patient.id} />
                                )}

                                {activeTab === 'overview' && (
                                    (() => {
                                        const getLatest = (typeKey: string) => {
                                            if (!dashboardData?.vitals || !Array.isArray(dashboardData.vitals)) return null;
                                            return dashboardData.vitals.find((v: any) => {
                                                const t = (v.vital_type || v.vital_name || v.type || '').toLowerCase();
                                                if (typeKey === 'bp') return t.includes('blood') || t.includes('bp');
                                                if (typeKey === 'hr') return t.includes('heart') || t.includes('pulse') || t.includes('hr');
                                                if (typeKey === 'temp') return t.includes('temp');
                                                if (typeKey === 'weight') return t.includes('weight') || t.includes('wt');
                                                return false;
                                            });
                                        };

                                        const latestBp = getLatest('bp');
                                        const latestHr = getLatest('hr');
                                        const latestTemp = getLatest('temp');
                                        const latestWeight = getLatest('weight');

                                        const bpDisplay = latestBp ? `${latestBp.vital_value || latestBp.value} ${latestBp.unit || 'mmHg'}` : '110/80 mmHg';
                                        const hrDisplay = latestHr ? `${latestHr.vital_value || latestHr.value} ${latestHr.unit || 'bpm'}` : '87 bpm';
                                        const tempDisplay = latestTemp ? `${latestTemp.vital_value || latestTemp.value} ${latestTemp.unit || '°F'}` : '99 °F';
                                        const weightDisplay = latestWeight ? `${latestWeight.vital_value || latestWeight.value} ${latestWeight.unit || 'kg'}` : '70 kg';

                                        const nextAppt = patientAppointments[0];
                                        const conditionsList = dashboardData?.medicalHistory || [];
                                        const allergiesList = dashboardData?.allergies || [];
                                        const medsList = dashboardData?.ongoingTreatments || [];

                                        return (
                                            <div className="max-w-[1600px] mx-auto w-full space-y-5">
                                                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                                                    <div className="lg:col-span-9 bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
                                                        <div className="flex items-start justify-between gap-3">
                                                            <div>
                                                                <p className="text-xs font-medium text-sky-600">
                                                                    {(patient as any).uhid || (patient as any).patient_uid || patient.id}
                                                                </p>
                                                                <h2 className="text-2xl font-bold text-slate-900 mt-0.5">{patient.name}</h2>
                                                            </div>
                                                            <span className="px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                                                                {patient.status || 'Active'}
                                                            </span>
                                                        </div>

                                                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-slate-100 my-3">
                                                            <div>
                                                                <p className="text-[11px] text-slate-400">Gender</p>
                                                                <p className="text-sm font-semibold text-slate-900 mt-0.5">{patient.gender || 'N/A'}</p>
                                                            </div>
                                                            <div>
                                                                <p className="text-[11px] text-slate-400">Age</p>
                                                                <p className="text-sm font-semibold text-slate-900 mt-0.5">{patient.age ? `${patient.age}` : 'N/A'}</p>
                                                            </div>
                                                            <div>
                                                                <p className="text-[11px] text-slate-400">Referral Doctor</p>
                                                                <p className="text-sm font-semibold text-slate-900 mt-0.5 truncate">
                                                                    {(patient as any).referralDoctor || (patient as any).referral_doctor || 'Direct'}
                                                                </p>
                                                            </div>
                                                            <div>
                                                                <p className="text-[11px] text-slate-400">Last Visit</p>
                                                                <p className="text-sm font-semibold text-slate-900 mt-0.5">
                                                                    {nextAppt?.date || (patient.registrationDate ? new Date(patient.registrationDate).toLocaleDateString() : 'N/A')}
                                                                </p>
                                                            </div>
                                                        </div>

                                                        <div
                                                            onClick={() => {
                                                                const next = !isHistoryModalOpen;
                                                                setIsHistoryModalOpen(next);
                                                                if (next) {
                                                                    billingApi.getLedger({ search: patient.name }).then((res) => {
                                                                        if (res.success) setPatientBills(res.data || []);
                                                                    }).catch(() => { });
                                                                }
                                                            }}
                                                            className="bg-slate-50 hover:bg-slate-100 rounded-xl px-3.5 py-2.5 text-xs text-slate-600 flex items-center justify-between cursor-pointer transition-colors"
                                                        >
                                                            <span className="truncate">
                                                                {conditionsList[0]?.condition
                                                                    ? `Active note: ${conditionsList[0].condition}`
                                                                    : `Registered on ${((patient as any)?.extra_details?.reg_date || patient.registrationDate) ? new Date((patient as any)?.extra_details?.reg_date || patient.registrationDate).toLocaleDateString() : 'clinic record'}`}
                                                            </span>
                                                            <ChevronRight className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${isHistoryModalOpen ? 'rotate-90' : ''}`} />
                                                        </div>


                                                        <div className="mt-3 pt-3 border-t border-slate-100 space-y-4 text-xs">
                                                            {(() => {
                                                                const apptDates = new Set(
                                                                    patientAppointments.map((a: any) => (a.date ? String(a.date).slice(0, 10) : '')).filter(Boolean)
                                                                );
                                                                const billingVisitsMap = new Map<string, any>();
                                                                patientBills.forEach((b) => {
                                                                    const isImportedBill = Boolean(b.import_hash) || /\[BILL_DATE:\d{4}-\d{2}-\d{2}\]/.test(String(b.notes || ''));
                                                                    if (!isImportedBill) return;
                                                                    const d = b.bill_date ? String(b.bill_date).slice(0, 10) : '';
                                                                    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || apptDates.has(d)) return;
                                                                    const amt = Number(b.line_total ?? b.unit_price ?? 0);
                                                                    const existing = billingVisitsMap.get(d);
                                                                    if (!existing) {
                                                                        billingVisitsMap.set(d, {
                                                                            id: `billing-op-${d}`,
                                                                            date: d,
                                                                            time: '09:00',
                                                                            type: 'OP Consultation',
                                                                            status: 'Completed',
                                                                            billCount: 1,
                                                                            totalAmount: amt,
                                                                            service: b.service_name || b.category || 'OP Billing',
                                                                        });
                                                                    } else {
                                                                        existing.billCount += 1;
                                                                        existing.totalAmount += amt;
                                                                    }
                                                                });
                                                                const mergedOpVisits = [
                                                                    ...patientAppointments,
                                                                    ...Array.from(billingVisitsMap.values()),
                                                                ].sort((a: any, b: any) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());

                                                                return (
                                                            <div>
                                                                <h4 className="font-semibold text-slate-800 mb-1.5">OP Visits &amp; Appointments ({mergedOpVisits.length})</h4>
                                                                {mergedOpVisits.length === 0 ? (
                                                                    <p className="text-slate-400">No OP visits recorded.</p>
                                                                ) : (
                                                                    <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                                                                        {mergedOpVisits.map((a: any, i: number) => (
                                                                            <div key={a.id || i} className="px-3 py-2 flex items-center justify-between">
                                                                                <div>
                                                                                    <p className="font-medium text-slate-800">
                                                                                        {a.type || a.reason || 'OP Consultation'}
                                                                                        {a.billCount ? ` (${a.billCount} bill${a.billCount > 1 ? 's' : ''} • ₹${Number(a.totalAmount || 0).toLocaleString('en-IN')})` : ''}
                                                                                    </p>
                                                                                    <p className="text-slate-500">{a.date ? String(a.date).slice(0, 10) : ''} {a.time || ''}</p>
                                                                                </div>
                                                                                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
                                                                                    {a.status || 'Scheduled'}
                                                                                </span>
                                                                            </div>
                                                                        ))}
                                                                    </div>
                                                                )}
                                                            </div>
                                                                );
                                                            })()}
                                                            <div>
                                                                <h4 className="font-semibold text-slate-800 mb-1.5">Billing History ({patientBills.length})</h4>
                                                                {patientBills.length === 0 ? (
                                                                    <p className="text-slate-400">No billing records found for this patient.</p>
                                                                ) : (
                                                                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                                                                        <table className="w-full text-left">
                                                                            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                                                                                <tr>
                                                                                    <th className="p-2">Service</th>
                                                                                    <th className="p-2 text-right">Total</th>
                                                                                    <th className="p-2 text-right">Paid</th>
                                                                                    <th className="p-2 text-right">Due</th>
                                                                                    <th className="p-2">Status</th>
                                                                                    <th className="p-2">Mode</th>
                                                                                </tr>
                                                                            </thead>
                                                                            <tbody className="divide-y divide-slate-100">
                                                                                {patientBills.map((b, i) => {
                                                                                    const totalAmt = Number(b.line_total || 0);
                                                                                    const paidAmt = b.status === 'void' ? 0 : (Number(b.paid_amount || 0) > 0 ? Number(b.paid_amount || 0) : (b.status === 'paid' ? totalAmt : 0));
                                                                                    const dueAmt = b.status === 'void' ? 0 : Math.max(0, totalAmt - paidAmt);
                                                                                    return (
                                                                                        <tr key={b.id || i}>
                                                                                            <td className="p-2 font-medium text-slate-800">{b.service_name}</td>
                                                                                            <td className="p-2 text-right font-semibold">{totalAmt.toFixed(2)}</td>
                                                                                            <td className="p-2 text-right text-emerald-700 font-medium">{paidAmt.toFixed(2)}</td>
                                                                                            <td className={`p-2 text-right font-semibold ${dueAmt > 0 ? 'text-amber-700' : 'text-slate-400'}`}>{dueAmt.toFixed(2)}</td>
                                                                                            <td className="p-2 capitalize">{b.status}</td>
                                                                                            <td className="p-2 uppercase">{b.payment_mode || '--'}</td>
                                                                                        </tr>
                                                                                    );
                                                                                })}
                                                                            </tbody>
                                                                        </table>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <div className="lg:col-span-3 bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs flex flex-col justify-between">
                                                        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                                                            <Calendar className="w-4 h-4 text-slate-500" />
                                                            <span>Upcoming Appointment</span>
                                                        </div>
                                                        {nextAppt ? (
                                                            <div className="my-3 space-y-2">
                                                                <div className="flex items-center justify-between text-xs">
                                                                    <span className="text-slate-500">{nextAppt.date}</span>
                                                                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-medium">
                                                                        {nextAppt.status || 'Confirmed'}
                                                                    </span>
                                                                </div>
                                                                <p className="text-lg font-bold text-slate-900">{nextAppt.time || 'Scheduled'}</p>
                                                                <p className="text-xs text-slate-600">{nextAppt.type || nextAppt.reason || 'Consultation'}</p>
                                                            </div>
                                                        ) : (
                                                            <div className="my-4 text-xs text-slate-400">No upcoming appointment scheduled.</div>
                                                        )}
                                                        <button
                                                            type="button"
                                                            onClick={() => setIsBookingModalOpen(true)}
                                                            className="w-full py-2 rounded-full bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800"
                                                        >
                                                            {nextAppt ? 'Reschedule' : 'Book Appointment'}
                                                        </button>
                                                    </div>
                                                </div>


                                                <PatientClinicalSheet
                                                    patient={patient}
                                                    dashboardData={dashboardData}
                                                    onSaved={onPatientUpdate}
                                                />

                                                {/* Ongoing Treatments & Packages (Order + Complete w/ Cascade Toast) */}
                                                <div className="space-y-2">
                                                    {(() => {
                                                        const r = String(userRole || '').toLowerCase();
                                                        const canEditTreatments = r === 'doctor' || r.includes('nurse') || r.includes('lab');
                                                        return (
                                                            <>
                                                                {canEditTreatments && (
                                                                    <div className="flex justify-end">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => setIsOrderTreatmentOpen(true)}
                                                                            className="px-3.5 py-2 rounded-xl bg-brand-primary hover:bg-sky-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
                                                                        >
                                                                            <Plus size={14} /> Order Package / Treatment / Add-On
                                                                        </button>
                                                                    </div>
                                                                )}
                                                                <TreatmentsWidget
                                                                    treatments={dashboardData?.ongoingTreatments}
                                                                    completedTreatments={dashboardData?.completedTreatments}
                                                                    patientId={patient.id}
                                                                    canEdit={canEditTreatments}
                                                                    onTreatmentUpdated={fetchDashboardMetrics}
                                                                />
                                                            </>
                                                        );
                                                    })()}
                                                </div>

                                                <OrderTreatmentModal
                                                    isOpen={isOrderTreatmentOpen}
                                                    onClose={() => setIsOrderTreatmentOpen(false)}
                                                    patientId={patient.id}
                                                    patientName={patient.name}
                                                    existingTreatments={dashboardData?.ongoingTreatments || []}
                                                    onCreated={fetchDashboardMetrics}
                                                />

                                            </div>
                                        );
                                    })()
                                )}

                                {activeTab === 'consultation' && (
                                    <UnifiedConsultationPad
                                        patientId={patient.id}
                                        userRole={userRole}
                                        existingNote={consultationNote}
                                        historyNotes={historyNotes}
                                        onSaveComplete={() => {
                                            // Refresh notes list
                                            api.getClinicalNotes(patient.id).then((res: any) => {
                                                setHistoryNotes(res?.data || []);
                                            }).catch(() => { });
                                            // Auto-refresh documents list after a short delay 
                                            // (PDF generation is async, give it a few seconds)
                                            fetchPatientDocuments();
                                            setTimeout(() => fetchPatientDocuments(), 3000);
                                            setTimeout(() => fetchPatientDocuments(), 8000);
                                        }}
                                        onConsultationComplete={onCompleteConsultation}
                                    />
                                )}







                                {activeTab === 'appointments' && (
                                    <div className="bg-brand-surface p-6 rounded-2xl border border-brand-border shadow-sm">
                                        <div className="flex justify-between items-center mb-6">
                                            <h3 className="font-bold text-brand-textPrimary flex items-center">
                                                <Calendar size={18} className="mr-2 text-brand-primary" /> Appointment History
                                            </h3>
                                            <button
                                                onClick={() => setIsBookingModalOpen(true)}
                                                className="px-4 py-2 bg-brand-primary text-brand-bg text-xs font-bold rounded-lg hover:bg-brand-secondary transition-colors flex items-center shadow-sm"
                                            >
                                                <Plus size={14} className="mr-1" /> Book New
                                            </button>
                                        </div>
                                        <div className="space-y-4">
                                            {patientAppointments.map((appt) => (
                                                <div key={appt.id} className="flex items-center justify-between p-4 border border-brand-border rounded-xl hover:bg-brand-bg transition-colors">
                                                    <div className="flex items-center space-x-4">
                                                        <div className={`w-12 h-12 rounded-xl flex flex-col items-center justify-center border ${appt.status === 'Scheduled' ? 'bg-brand-primary/10 border-brand-primary/20 text-brand-primary' : 'bg-brand-bg border-brand-border text-brand-textSecondary'}`}>
                                                            <span className="text-xs font-bold uppercase">{new Date(appt.date!).toLocaleString('default', { month: 'short' })}</span>
                                                            <span className="text-lg font-bold">{new Date(appt.date!).getDate()}</span>
                                                        </div>
                                                        <div>
                                                            <p className="font-bold text-brand-textPrimary">{appt.type}</p>
                                                            <p className="text-xs text-brand-textSecondary flex items-center mt-1">
                                                                <Clock size={12} className="mr-1" /> {appt.time} • {appt.doctorName}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center space-x-4">
                                                        <span className={`px-3 py-1 rounded-full text-xs font-bold ${appt.status === 'Scheduled' ? 'bg-brand-primary/10 text-brand-primary border border-brand-primary/20' :
                                                            appt.status === 'Canceled' ? 'bg-red-50 text-red-500 border border-red-100' :
                                                                'bg-brand-success/10 text-brand-success border border-brand-success/20'
                                                            }`}>
                                                            {appt.status}
                                                        </span>
                                                        {appt.status === 'Scheduled' && (
                                                            <button className="text-brand-textSecondary hover:text-brand-error transition-colors">
                                                                <X size={18} />
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}



                                {activeTab === 'documents' && (
                                    <div className="bg-brand-surface p-6 rounded-2xl border border-brand-border shadow-sm">
                                        <div className="flex justify-between items-center mb-6">
                                            <h3 className="font-bold text-brand-textPrimary flex items-center">
                                                <FileText size={18} className="mr-2 text-brand-primary" /> Patient Documents
                                            </h3>
                                            <div className="flex items-center space-x-3">
                                                <select
                                                    value={docTypeToUpload}
                                                    onChange={(e) => setDocTypeToUpload(e.target.value)}
                                                    className="text-sm border border-brand-border rounded-lg px-3 py-2 outline-none focus:border-brand-primary"
                                                    disabled={uploadingDoc}
                                                >
                                                    <option value="prescription">Prescription</option>
                                                    <option value="lab-report">Lab Report</option>
                                                    <option value="scan-imaging">Scan/Imaging</option>
                                                    <option value="clinical-note">Clinical Note</option>
                                                    <option value="consent-form">Consent Form</option>
                                                    <option value="other">Other</option>
                                                </select>
                                                <input
                                                    type="file"
                                                    ref={fileInputRef}
                                                    hidden
                                                    onChange={handleFileSelect}
                                                    accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                                                />
                                                <button
                                                    onClick={() => fileInputRef.current?.click()}
                                                    disabled={uploadingDoc}
                                                    className="px-4 py-2 bg-brand-primary text-brand-bg text-xs font-bold rounded-lg hover:bg-brand-secondary transition-colors flex items-center shadow-sm disabled:opacity-50"
                                                >
                                                    <Upload size={14} className="mr-1" /> {uploadingDoc ? 'Uploading...' : 'Upload Document'}
                                                </button>
                                            </div>
                                        </div>
                                        <div className="space-y-6 mt-4">
                                            {patientDocuments.length === 0 && (
                                                <div className="col-span-2 text-center py-8 text-brand-textSecondary text-sm">
                                                    No documents uploaded yet.
                                                </div>
                                            )}
                                            {(() => {
                                                const groupedDocuments = patientDocuments.reduce((acc, doc) => {
                                                    const type = doc.type || 'Other';
                                                    if (!acc[type]) acc[type] = [];
                                                    acc[type].push(doc);
                                                    return acc;
                                                }, {} as Record<string, any[]>);

                                                return Object.entries(groupedDocuments).map(([type, docs]: [string, any[]]) => (
                                                    <div key={type} className="mb-6">
                                                        <h4 className="text-sm font-bold text-brand-textPrimary mb-3 uppercase tracking-wider flex items-center gap-2">
                                                            {type.toLowerCase().includes('prescription') ? <Pill size={16} className="text-brand-primary" /> :
                                                                type.toLowerCase().includes('report') ? <FileText size={16} className="text-brand-primary" /> :
                                                                    <FileText size={16} className="text-brand-textSecondary" />}
                                                            {type}
                                                        </h4>
                                                        <div className="grid grid-cols-2 gap-4">
                                                            {docs.map((doc: any) => (
                                                                <div key={doc.id} className="p-4 border border-brand-border rounded-xl hover:bg-brand-bg transition-colors flex items-center justify-between group">
                                                                    <div className="flex items-center space-x-3">
                                                                        <div className="w-10 h-10 rounded-lg bg-brand-primary/10 text-brand-primary flex items-center justify-center border border-brand-primary/20">
                                                                            <FileText size={20} />
                                                                        </div>
                                                                        <div>
                                                                            <div className="flex items-center gap-2">
                                                                                <p className="text-sm font-bold text-brand-textPrimary truncate max-w-[150px]">{doc.name}</p>
                                                                                {(doc.status === 'pending' || doc.generation_status === 'pending') && (
                                                                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold bg-amber-100 text-amber-800 rounded-full animate-pulse">
                                                                                        <Loader2 size={10} className="animate-spin" />
                                                                                        Generating...
                                                                                    </span>
                                                                                )}
                                                                            </div>
                                                                            <p className="text-xs text-brand-textSecondary">{doc.uploadDate}</p>
                                                                        </div>
                                                                    </div>
                                                                    <div className="flex space-x-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                                                        <button
                                                                            onClick={async () => {
                                                                                const isPending = doc.status === 'pending' || doc.generation_status === 'pending';
                                                                                if (isPending) {
                                                                                    toast('Document is still being generated. Please give it a few moments...');
                                                                                    fetchPatientDocuments();
                                                                                    return;
                                                                                }

                                                                                let url = doc.url;
                                                                                try {
                                                                                    const res = await api.getSecureAssetUrl(doc.id);
                                                                                    if (res.success && res.data?.url) {
                                                                                        url = res.data.url;
                                                                                    } else if ((res as any)?.pending) {
                                                                                        toast('Document is being prepared in storage. Please wait a moment...');
                                                                                        setTimeout(fetchPatientDocuments, 2500);
                                                                                        return;
                                                                                    }
                                                                                } catch (e) { }

                                                                                if (url && url !== '#') {
                                                                                    setPreviewDoc({ ...doc, url });
                                                                                } else {
                                                                                    toast('Preview not available. Document may still be generating.');
                                                                                    setTimeout(fetchPatientDocuments, 2000);
                                                                                }
                                                                            }}
                                                                            className="px-3 py-1.5 bg-brand-primary/10 text-brand-primary text-xs font-bold rounded-lg hover:bg-brand-primary hover:text-white transition-colors"
                                                                            title="Open Document"
                                                                        >
                                                                            Open
                                                                        </button>
                                                                        <button
                                                                            onClick={async () => {
                                                                                const isPending = doc.status === 'pending' || doc.generation_status === 'pending';
                                                                                if (isPending) {
                                                                                    toast('Document is still being generated. Please give it a few moments...');
                                                                                    fetchPatientDocuments();
                                                                                    return;
                                                                                }

                                                                                let url = doc.url;
                                                                                try {
                                                                                    const res = await api.getSecureAssetUrl(doc.id);
                                                                                    if (res.success && res.data?.url) {
                                                                                        url = res.data.url;
                                                                                    } else if ((res as any)?.pending) {
                                                                                        toast('Document is being prepared in storage. Please wait a moment...');
                                                                                        setTimeout(fetchPatientDocuments, 2500);
                                                                                        return;
                                                                                    }
                                                                                } catch (e) { }

                                                                                if (url && url !== '#') {
                                                                                    window.open(url, '_blank');
                                                                                } else {
                                                                                    toast('Download not available for this document.');
                                                                                }
                                                                            }}
                                                                            className="p-2 text-brand-textSecondary hover:text-brand-primary transition-colors"
                                                                            title="View/Download"
                                                                        >
                                                                            <Download size={18} />
                                                                        </button>
                                                                        <button
                                                                            onClick={async () => {
                                                                                const reason = prompt('Please enter a reason for unlinking this document (e.g., "Assigned to wrong patient"):');
                                                                                if (reason === null) return; // User cancelled
                                                                                if (reason.trim() === '') {
                                                                                    toast.error('A reason is required to unlink a document.');
                                                                                    return;
                                                                                }

                                                                                if (confirm('Are you sure you want to remove this document from the patient? It will be sent back to Pending Files.')) {
                                                                                    try {
                                                                                        await api.unlinkDocument(doc.id, reason);
                                                                                        toast.success('Document unlinked successfully.');
                                                                                        fetchPatientDocuments(); // refresh list
                                                                                    } catch (err: any) {
                                                                                        toast.error(err.message || 'Failed to unlink document.');
                                                                                    }
                                                                                }
                                                                            }}
                                                                            className="p-2 text-brand-textSecondary hover:text-brand-warning transition-colors"
                                                                            title="Remove from Patient:opdesk_Patient (Unlink)"
                                                                        >
                                                                            <X size={18} />
                                                                        </button>
                                                                        <button
                                                                            onClick={async () => {
                                                                                if (confirm('WARNING: Are you sure you want to permanently delete this document? This cannot be undone.')) {
                                                                                    try {
                                                                                        await api.deleteDocument(doc.id);
                                                                                        toast.success('Document deleted successfully.');
                                                                                        fetchPatientDocuments(); // refresh list
                                                                                    } catch (err: any) {
                                                                                        toast.error(err.message || 'Failed to delete document.');
                                                                                    }
                                                                                }
                                                                            }}
                                                                            className="p-2 text-brand-textSecondary hover:text-brand-error transition-colors"
                                                                            title="Delete Permanently"
                                                                        >
                                                                            <Trash2 size={18} />
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            ))}
                                                        </div>
                                                    </div>
                                                ));
                                            })()}
                                        </div>
                                    </div>
                                )}

                            </>
                        )}
                    </div>
                )}
            </div>

            {/* Appointment Modal */}
            <BookAppointmentModal
                isOpen={isBookingModalOpen}
                onClose={() => setIsBookingModalOpen(false)}
                onConfirm={handleBookAppointment}
                initialTab="existing"
                initialData={{
                    name: patient.name,
                    phone: patient.mobile,
                    email: patient.email,
                    age: patient.age ? String(patient.age) : undefined,
                    sex: patient.gender,
                    patientId: patient.id
                }}
                doctors={doctors}
            />

            {/* Health Metrics Modal */}
            {(isMetricsModalOpen || isVitalsModalOpen) && (
                <HealthMetricsEntryModal
                    patientId={patient.id}
                    onClose={() => {
                        setIsMetricsModalOpen(false);
                        setIsVitalsModalOpen(false);
                    }}
                    onSuccess={() => {
                        setIsMetricsModalOpen(false);
                        setIsVitalsModalOpen(false);
                        fetchDashboardMetrics();
                    }}
                />
            )}

            {/* Reset PIN Modal */}
            {isResetPinModalOpen && (
                <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm animate-fade-in">
                    <div className="bg-brand-surface w-full max-w-sm rounded-2xl p-6 shadow-xl border border-brand-border animate-scale-in">
                        <div className="flex justify-between items-center mb-4">
                            <h3 className="font-bold text-brand-textPrimary text-lg">Reset Portal Access PIN</h3>
                            <button onClick={() => { setIsResetPinModalOpen(false); setResetPinSuccess(null); }} className="text-brand-textSecondary hover:text-red-600 hover:bg-red-100 p-1 rounded-full transition-colors">
                                <X size={20} />
                            </button>
                        </div>

                        {!resetPinSuccess ? (
                            <div className="space-y-4">
                                <p className="text-sm text-brand-textSecondary">
                                    Generate a new 4-digit PIN for {patient.name}'s portal access.
                                </p>
                                <div>
                                    <label className="text-xs font-bold text-brand-textSecondary uppercase block mb-1">Custom PIN (Optional)</label>
                                    <input
                                        type="text"
                                        maxLength={4}
                                        placeholder="Leave blank to auto-generate"
                                        value={newPinInput}
                                        onChange={(e) => setNewPinInput(e.target.value.replace(/\D/g, ''))}
                                        className="w-full text-sm font-bold text-brand-textPrimary border border-brand-border rounded-lg px-3 py-2 outline-none focus:border-brand-primary"
                                    />
                                </div>
                                <button
                                    onClick={handleResetPin}
                                    disabled={isResettingPin}
                                    className={`w-full py-2.5 bg-brand-primary text-white font-bold rounded-lg shadow-sm hover:bg-brand-secondary transition-all active:scale-95 ${isResettingPin ? 'opacity-50 cursor-not-allowed' : ''}`}
                                >
                                    {isResettingPin ? 'Resetting...' : 'Reset PIN'}
                                </button>
                            </div>
                        ) : (
                            <div className="text-center space-y-4 animate-fade-in">
                                <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center text-green-600 mx-auto">
                                    <CheckCircle2 size={32} />
                                </div>
                                <div>
                                    <h4 className="font-bold text-brand-textPrimary text-lg">PIN Reset Successful</h4>
                                    <p className="text-sm text-brand-textSecondary mt-1">Please share this new PIN with the patient securely.</p>
                                </div>
                                <div className="bg-brand-bg border border-brand-border rounded-xl p-4 mt-4">
                                    <p className="text-xs font-bold text-brand-textSecondary uppercase mb-1">New Portal PIN</p>
                                    <p className="text-3xl font-black text-brand-primary tracking-widest">{resetPinSuccess}</p>
                                </div>
                                <button
                                    onClick={() => { setIsResetPinModalOpen(false); setResetPinSuccess(null); }}
                                    className="w-full py-2.5 bg-brand-surface border border-brand-border text-brand-textPrimary font-bold rounded-lg hover:bg-brand-bg transition-colors mt-4"
                                >
                                    Close
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Document Preview Modal */}
            {previewDoc && (
                <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-fade-in">
                    <div className="bg-brand-surface w-full max-w-4xl h-[90vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-scale-in">
                        <div className="p-4 border-b border-brand-border flex justify-between items-center bg-brand-bg/50">
                            <h3 className="font-bold text-brand-textPrimary text-lg flex items-center gap-2">
                                <FileText size={20} className="text-brand-primary" />
                                {previewDoc.name}
                            </h3>
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={() => window.open(previewDoc.url, '_blank')}
                                    className="p-2 text-brand-textSecondary hover:text-brand-primary bg-brand-surface border border-brand-border rounded-lg transition-colors"
                                    title="Open in New Tab"
                                >
                                    <Download size={18} />
                                </button>
                                <button
                                    onClick={() => setPreviewDoc(null)}
                                    className="p-2 text-brand-textSecondary hover:text-red-600 hover:bg-red-100 rounded-lg transition-colors"
                                >
                                    <X size={20} />
                                </button>
                            </div>
                        </div>
                        <div className="flex-1 bg-brand-bg p-4 flex items-center justify-center overflow-auto">
                            {previewDoc.url.toLowerCase().match(/\.(jpeg|jpg|gif|png)$/) != null ? (
                                <img src={previewDoc.url} alt={previewDoc.name} className="max-w-full max-h-full object-contain shadow-md rounded-lg" />
                            ) : (
                                <iframe src={previewDoc.url} title={previewDoc.name} className="w-full h-full bg-white rounded-lg shadow-md border-0" />
                            )}
                        </div>
                    </div>
                </div>
            )}

            <DigitalPrescriptionModal
                isOpen={isDigitalPrescriptionModalOpen}
                onClose={() => setIsDigitalPrescriptionModalOpen(false)}
                onSave={async (data) => {
                    try {
                        await api.addPrescription({
                            ...data,
                            patient_id: patient.id
                        } as any);
                        toast.success("Prescription generation started! Preparing PDF...");

                        // Immediate fetch to show pending document in list, followed by staged checks
                        setTimeout(fetchPatientDocuments, 1200);
                        setTimeout(fetchPatientDocuments, 4000);
                        setTimeout(fetchPatientDocuments, 7500);
                    } catch (err: any) {
                        toast.error(err?.message || "Failed to generate prescription");
                    }
                }}
            />
        </div >,
        document.body
    );
};

import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, Calendar, Clock, User, MapPin, Phone, Mail, Stethoscope, FileText, CheckCircle2, Search, AlertCircle } from 'lucide-react';
import { Appointment } from '../types';
import { api } from '../services/api';
import { useDoctors } from '../hooks/useDoctors';
import toast from 'react-hot-toast';

export const getLocalDateString = (d: Date = new Date()): string => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
};

interface BookAppointmentModalProps {
    isOpen: boolean;
    onClose: () => void;
    onConfirm: (appointment: any) => void;
    initialDate?: Date;
    initialTime?: number;
    initialTab?: 'new' | 'existing';
    initialData?: {
        name?: string;
        phone?: string;
        age?: string;
        sex?: string;
        email?: string;
        patientId?: string;
    };
    doctors?: any[];
    patients?: any[];
}

// Debounce hook
function useDebounce<T>(value: T, delay: number): T {
    const [debouncedValue, setDebouncedValue] = useState<T>(value);
    useEffect(() => {
        const handler = setTimeout(() => {
            setDebouncedValue(value);
        }, delay);
        return () => {
            clearTimeout(handler);
        };
    }, [value, delay]);
    return debouncedValue;
}

export const BookAppointmentModal: React.FC<BookAppointmentModalProps> = ({ isOpen, onClose, onConfirm, initialDate, initialTime, initialTab, initialData, doctors: passedDoctors, patients: initialPatients }) => {
    const { doctors: fetchedDoctors } = useDoctors();
    const doctors = passedDoctors || fetchedDoctors;
    const [selectedSpecialty, setSelectedSpecialty] = useState<string>('All Specialties');
    const [isDoctorOnLeave, setIsDoctorOnLeave] = useState<boolean>(false);
    const [leaveReason, setLeaveReason] = useState<string>('');
    const [capacitySlots, setCapacitySlots] = useState<Array<{
        id?: string;
        start_time: string;
        end_time: string;
        capacity: number;
        booked_count: number;
        status: string;
        isFull: boolean;
    }>>([]);
    const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
    const [idempotencyKey, setIdempotencyKey] = useState<string>(() => crypto.randomUUID());

    const [formData, setFormData] = useState({
        name: '',
        date: initialDate ? getLocalDateString(initialDate) : getLocalDateString(),
        time: initialTime ? (initialTime < 10 ? `0${initialTime}:00` : `${initialTime}:00`) : '',
        dob: '',
        age: '',
        sex: '',
        maritalStatus: '',
        address: '',
        pin: '',
        email: '',
        phone: '',
        consultant: '',
        doctorId: '',
        speciality: 'Consultation',
        visitReason: '',
        referralDoctor: '',
        referralDoctorMobile: '',
        source: 'Walk-In',
        patientId: ''
    });

    // Curated & Dynamic Clinical Specialties List
    const clinicalSpecialties = React.useMemo(() => {
        const set = new Set<string>();
        set.add('Obstetrics & Gynaecology');
        set.add('Fertility & IVF');
        set.add('General Medicine');
        set.add('Paediatrics');
        set.add('Cardiology');
        set.add('Dermatology');
        set.add('Orthopaedics');
        set.add('General Surgery');
        set.add('Radiology');

        (doctors || []).forEach((d: any) => {
            const spec = d.speciality || d.specialization;
            if (spec && spec !== 'Consultant' && spec !== 'General' && spec !== 'Hospital') {
                set.add(spec);
            }
        });

        return ['All Specialties', ...Array.from(set)];
    }, [doctors]);

    // Filter Eligible Doctors by Selected Specialty
    const eligibleDoctors = React.useMemo(() => {
        if (!selectedSpecialty || selectedSpecialty === 'All Specialties') return doctors || [];
        return (doctors || []).filter((d: any) => {
            const spec = (d.speciality || d.specialization || '').toLowerCase();
            return spec.includes(selectedSpecialty.toLowerCase());
        });
    }, [doctors, selectedSpecialty]);

    const [activeTab, setActiveTab] = useState<'new' | 'existing'>(initialTab || 'new');
    const [searchQuery, setSearchQuery] = useState('');
    const [showResults, setShowResults] = useState(false);
    const [searchResults, setSearchResults] = useState<any[]>([]);
    const [isSearching, setIsSearching] = useState(false);

    const [doctorSchedules, setDoctorSchedules] = useState<any[]>([]);
    const [availableTimeSlots, setAvailableTimeSlots] = useState<string[]>([]);
    const [bookedSlots, setBookedSlots] = useState<string[]>([]);
    const [isFetchingSlots, setIsFetchingSlots] = useState(false);

    const debouncedSearchQuery = useDebounce(searchQuery, 400);
    const requestSeqRef = useRef<number>(0);

    React.useEffect(() => {
        if (isOpen) {
            setIdempotencyKey(crypto.randomUUID());
            setIsSubmitting(false);
            setIsDoctorOnLeave(false);
            setLeaveReason('');
            setFormData(prev => {
                const updates: any = {};

                // Sync Date (Fix: Use local date to avoid UTC shifts)
                if (initialDate) {
                    updates.date = getLocalDateString(initialDate);
                }

                // Sync Time
                if (initialTime !== undefined) {
                    updates.time = initialTime < 10 ? `0${initialTime}:00` : `${initialTime}:00`;
                }

                // Sync Initial Data (if provided)
                if (initialData) {
                    updates.name = initialData.name || '';
                    updates.phone = initialData.phone || '';
                    updates.age = initialData.age || '';
                    updates.sex = initialData.sex || 'Female';
                    updates.email = initialData.email || '';
                    updates.patientId = initialData.patientId || '';
                }

                return { ...prev, ...updates };
            });
            // Also reset active tab if reopen
            if (initialTab) setActiveTab(initialTab);
        }
    }, [isOpen, initialDate, initialTime, initialData, initialTab]);

    React.useEffect(() => {
        if (isOpen) {
            document.body.style.overflow = 'hidden';
        } else {
            document.body.style.overflow = 'unset';
            setSearchQuery('');
            setShowResults(false);
            setSearchResults([]);
        }
        return () => {
            document.body.style.overflow = 'unset';
        };
    }, [isOpen]);

    // Effect for Server-Side Search
    useEffect(() => {
        const performSearch = async () => {
            if (!debouncedSearchQuery || debouncedSearchQuery.length < 2) {
                setSearchResults([]);
                return;
            }

            setIsSearching(true);
            try {
                const response = await api.searchPatients(debouncedSearchQuery);
                let items: any[] = [];
                // Handle various response shapes
                if (Array.isArray(response)) {
                    items = response;
                } else if (response?.data && Array.isArray(response.data)) {
                    items = response.data;
                } else if (response?.items && Array.isArray(response.items)) {
                    items = response.items;
                }
                setSearchResults(items.slice(0, 10)); // Limit to 10
            } catch (error) {
                console.warn('Patient search failed', error);
                // Fallback to client side filtering of passed patients if available
                if (initialPatients) {
                    const fallback = initialPatients.filter(p =>
                    (p.name?.toLowerCase().includes(debouncedSearchQuery.toLowerCase()) ||
                        p.phone?.includes(debouncedSearchQuery) ||
                        p.uhid?.toLowerCase().includes(debouncedSearchQuery.toLowerCase()))
                    ).slice(0, 5);
                    setSearchResults(fallback);
                }
            } finally {
                setIsSearching(false);
            }
        };

        performSearch();
    }, [debouncedSearchQuery, initialPatients]);

    // Fetch doctor schedules when doctorId changes
    useEffect(() => {
        const fetchSchedules = async () => {
            if (!formData.doctorId) {
                setDoctorSchedules([]);
                return;
            }
            try {
                const res = await api.getSchedules(formData.doctorId);
                if (Array.isArray(res)) {
                    setDoctorSchedules(res);
                } else {
                    setDoctorSchedules([]);
                }
            } catch (error) {
                console.error("Failed to fetch doctor schedules", error);
                setDoctorSchedules([]);
            }
        };
        fetchSchedules();
    }, [formData.doctorId]);

    // Validate Doctor Leaves and Fetch Real Capacity-Aware Availability Slots from DB
    // Strict concurrency guard: Monotonic sequence ref + AbortController prevents stale out-of-order responses
    useEffect(() => {
        const seq = ++requestSeqRef.current;
        const abortController = new AbortController();

        if (!formData.doctorId || !formData.date) {
            setCapacitySlots([]);
            setAvailableTimeSlots([]);
            setBookedSlots([]);
            setIsDoctorOnLeave(false);
            setLeaveReason('');
            setIsFetchingSlots(false);
            return;
        }

        const fetchDoctorAvailability = async () => {
            setIsFetchingSlots(true);
            try {
                // 1. Fetch Approved Doctor Leaves
                const leavesRes = await api.getDoctorLeaves(formData.doctorId, formData.date, formData.date);
                if (seq !== requestSeqRef.current || abortController.signal.aborted) return;

                const leavesList = Array.isArray(leavesRes) ? leavesRes : (leavesRes?.data || []);
                const activeLeave = leavesList.find((l: any) => {
                    const lDate = l.leave_date ? l.leave_date.split('T')[0] : '';
                    return lDate === formData.date;
                });

                if (activeLeave) {
                    if (seq !== requestSeqRef.current) return;
                    setIsDoctorOnLeave(true);
                    setLeaveReason(activeLeave.reason || 'Doctor is on approved leave');
                    setCapacitySlots([]);
                    setAvailableTimeSlots([]);
                    setBookedSlots([]);
                    setFormData(prev => ({ ...prev, time: '' }));
                    return;
                } else {
                    setIsDoctorOnLeave(false);
                    setLeaveReason('');
                }

                // 2. Fetch Availability Slots with capacity from DB
                const slotsRes = await api.getDoctorSlots(formData.doctorId, formData.date, formData.date);
                if (seq !== requestSeqRef.current || abortController.signal.aborted) return;

                const rawSlots = Array.isArray(slotsRes) ? slotsRes : (slotsRes?.data || []);

                if (rawSlots.length > 0) {
                    const mappedSlots = rawSlots.map((s: any) => {
                        const startTime = s.start_time?.slice(0, 5) || s.start_time;
                        const endTime = s.end_time?.slice(0, 5) || s.end_time;
                        const cap = Number(s.capacity) || 1;
                        const booked = Number(s.booked_count) || 0;
                        // Strict validation: Only status === 'AVAILABLE' AND booked < cap is selectable
                        const isAvailableStatus = s.status === 'AVAILABLE';
                        const hasCapacity = booked < cap;
                        const isSelectable = isAvailableStatus && hasCapacity;
                        const isFull = !isSelectable;
                        return {
                            id: s.id,
                            start_time: startTime,
                            end_time: endTime,
                            capacity: cap,
                            booked_count: booked,
                            status: s.status || (isFull ? 'BOOKED' : 'AVAILABLE'),
                            isFull
                        };
                    });
                    setCapacitySlots(mappedSlots);
                    setAvailableTimeSlots(mappedSlots.filter(s => !s.isFull).map(s => s.start_time));
                    setBookedSlots(mappedSlots.filter(s => s.isFull).map(s => s.start_time));
                } else {
                    // Strictly NO hardcoded fallback: empty state when DB has no slots
                    setCapacitySlots([]);
                    setAvailableTimeSlots([]);
                    setBookedSlots([]);
                    setFormData(prev => ({ ...prev, time: '' }));
                }
            } catch (e) {
                if (seq === requestSeqRef.current) {
                    console.error("Failed to fetch doctor availability", e);
                    setCapacitySlots([]);
                    setAvailableTimeSlots([]);
                    setBookedSlots([]);
                }
            } finally {
                if (seq === requestSeqRef.current) {
                    setIsFetchingSlots(false);
                }
            }
        };

        fetchDoctorAvailability();

        return () => {
            abortController.abort();
        };
    }, [formData.date, formData.doctorId]);

    const handlePatientSelect = (patient: any) => {
        setFormData(prev => ({
            ...prev,
            name: patient.name,
            phone: patient.phone || patient.mobile || '',
            age: patient.age ? String(patient.age) : '25', // Default if missing
            sex: (patient.gender === 'Male' || patient.gender === 'Female') ? patient.gender : 'Female',
            email: patient.email || '',
            patientId: patient.id
        }));
        setIdempotencyKey(crypto.randomUUID());
        setSearchQuery('');
        setShowResults(false);
    };

    if (!isOpen) return null;

    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        const { name, value } = e.target;
        setFormData(prev => ({ ...prev, [name]: value }));
        // Every change to user-entered booking data constitutes a new booking attempt and receives a fresh key:
        setIdempotencyKey(crypto.randomUUID());
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isDoctorOnLeave) {
            toast.error(`Cannot book: Dr. ${formData.consultant} is on approved leave on ${formData.date}.`);
            return;
        }
        if (!formData.doctorId) {
            toast.error('Please select a doctor.');
            return;
        }
        if (!formData.time) {
            toast.error('Please select an available time slot.');
            return;
        }

        const chosenSlot = capacitySlots.find(s => s.start_time === formData.time);
        if (!chosenSlot || chosenSlot.isFull) {
            toast.error('The selected time slot is full or unavailable. Please choose another time.');
            return;
        }

        setIsSubmitting(true);
        try {
            await onConfirm({
                ...formData,
                doctorId: formData.doctorId,
                doctor_name_snapshot: formData.consultant,
                endTime: chosenSlot?.end_time,
                idempotencyKey: idempotencyKey,
                slotId: chosenSlot?.id
            });
            onClose();
        } catch (err: any) {
            // CRITICAL: Do NOT regenerate idempotencyKey here!
            // A retry of the same request after error/timeout must reuse the identical idempotency key.
            toast.error(err?.message || err?.error || 'Booking failed. Please try again.');
        } finally {
            setIsSubmitting(false);
        }
    };

    return createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-brand-bg/80 backdrop-blur-md transition-opacity" onClick={onClose} />

            <div className="relative bg-brand-surface w-full max-w-6xl rounded-2xl shadow-2xl animate-scale-in overflow-hidden border border-brand-border h-[85vh] flex flex-col">
                <div className="bg-brand-bg p-6 flex justify-between items-center border-b border-brand-border flex-shrink-0">
                    <div>
                        <h3 className="text-brand-textPrimary text-xl font-bold">Book Appointment</h3>
                        <p className="text-brand-textSecondary text-sm">
                            {activeTab === 'new' ? 'Register new patient and book slot.' : 'Search existing patient and book slot.'}
                        </p>
                    </div>
                        <button onClick={onClose} className="text-brand-textSecondary hover:text-red-600 hover:bg-red-100 p-1 rounded-full transition-colors">
                            <X size={24} />
                        </button>
                </div>

                {/* Tabs */}
                <div className="flex border-b border-brand-border bg-brand-bg px-8">
                    <button
                        type="button"
                        onClick={() => setActiveTab('new')}
                        className={`pb-3 pt-2 text-sm font-bold border-b-2 transition-colors mr-6 ${activeTab === 'new' ? 'border-brand-primary text-brand-primary' : 'border-transparent text-brand-textSecondary hover:text-brand-textPrimary'}`}
                    >
                        New Patient
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveTab('existing')}
                        className={`pb-3 pt-2 text-sm font-bold border-b-2 transition-colors ${activeTab === 'existing' ? 'border-brand-primary text-brand-primary' : 'border-transparent text-brand-textSecondary hover:text-brand-textPrimary'}`}
                    >
                        Existing Patient
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
                    <div className="overflow-y-auto custom-scrollbar flex-1 p-8">
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">

                            {/* Existing Patient Search UI */}
                            {activeTab === 'existing' && (
                                <div className="col-span-1 lg:col-span-2 space-y-4 mb-2">
                                    <div className="bg-brand-primary/5 p-6 rounded-xl border border-brand-primary/10 relative">
                                        <label className="text-xs font-bold text-brand-textSecondary uppercase ml-1 mb-2 block">Search Patient</label>
                                        <div className="relative flex items-center">
                                            <Search className="absolute left-4 text-brand-textSecondary" size={20} />
                                            <input
                                                type="text"
                                                value={searchQuery}
                                                onChange={(e) => {
                                                    setSearchQuery(e.target.value);
                                                    setShowResults(true);
                                                }}
                                                placeholder="Search by Patient Name, Mobile Number or UHID..."
                                                className="w-full pl-12 pr-4 py-3 bg-brand-surface border border-brand-border rounded-xl text-sm font-medium text-brand-textPrimary outline-none focus:border-brand-primary focus:ring-4 focus:ring-brand-primary/10 transition-all shadow-sm"
                                                autoFocus
                                            />
                                        </div>

                                        {/* Search Results Dropdown */}
                                        {showResults && searchQuery && (
                                            <div className="absolute top-full left-0 right-0 mt-2 bg-brand-surface rounded-xl shadow-xl border border-brand-border z-50 overflow-hidden max-h-60 overflow-y-auto">
                                                {searchResults.length > 0 ? (
                                                    searchResults.map((p: any) => (
                                                        <div
                                                            key={p.id}
                                                            onClick={() => handlePatientSelect(p)}
                                                            className="p-3 hover:bg-brand-bg cursor-pointer border-b border-brand-border last:border-0 flex justify-between items-center"
                                                        >
                                                            <div>
                                                                <p className="text-sm font-bold text-brand-textPrimary">{p.name}</p>
                                                                {/* User requested to remove misleading UHID/Date string */}
                                                                <p className="text-xs text-brand-textSecondary">{p.phone || p.mobile}</p>
                                                            </div>
                                                            <div className="text-xs font-bold text-brand-primary bg-brand-primary/10 px-2 py-1 rounded">
                                                                Select
                                                            </div>
                                                        </div>
                                                    ))
                                                ) : (
                                                    <div className="p-4 text-center text-sm text-brand-textSecondary">
                                                        {isSearching ? (
                                                            <span className="text-sm text-brand-textSecondary">Searching...</span>
                                                        ) : (
                                                            <div className="space-y-2">
                                                                <p className="text-sm text-brand-textSecondary">No patients found.</p>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setFormData(prev => ({ ...prev, phone: searchQuery }));
                                                                        setActiveTab('new');
                                                                        setSearchQuery('');
                                                                        setShowResults(false);
                                                                    }}
                                                                    className="w-full py-2.5 bg-brand-primary/10 text-brand-primary text-sm font-bold rounded-lg hover:bg-brand-primary/20 transition-colors"
                                                                >
                                                                    + Register new patient with {searchQuery}
                                                                </button>
                                                            </div>
                                                        )}
                                                    </div>
                                                )}
                                                {/* Register family member button */}
                                                {searchResults.length > 0 && !isSearching && (
                                                    <div className="p-3 border-t border-brand-border bg-brand-bg/50">
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setFormData(prev => ({ ...prev, phone: searchQuery }));
                                                                setActiveTab('new');
                                                                setSearchQuery('');
                                                                setShowResults(false);
                                                            }}
                                                            className="w-full py-2 text-brand-primary text-xs font-bold rounded-lg hover:bg-brand-primary/10 transition-colors"
                                                        >
                                                            + Register new family member with this number
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        {/* Selected Patient Feedback */}
                                        {formData.name && (formData as any).patientId && (
                                            <div className="mt-4 p-4 bg-brand-surface border border-brand-success/30 rounded-xl flex items-center justify-between text-brand-success">
                                                <div className="flex items-center">
                                                    <CheckCircle2 size={20} className="mr-2" />
                                                    <div>
                                                        <p className="text-xs font-bold uppercase">Patient Selected</p>
                                                        <p className="text-sm font-bold">{formData.name}</p>
                                                    </div>
                                                </div>
                                                <button
                                                    type="button"
                                                    onClick={() => setFormData(prev => ({ ...prev, patientId: '', name: '', phone: '', email: '' }))}
                                                    className="text-brand-textSecondary hover:text-brand-textPrimary p-2"
                                                >
                                                    <X size={16} />
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}

                            {/* Section 1: Personal & Contact Details (New Patient Only) */}
                            {activeTab === 'new' && (
                                <div className="space-y-6">
                                    <h4 className="text-sm font-bold text-brand-primary uppercase tracking-wider border-b border-brand-border pb-2 mb-4">Patient Information</h4>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                        <div>
                                            <label className="text-xs font-bold text-brand-textSecondary uppercase ml-1 block mb-1">Patient Name</label>
                                            <input name="name" value={formData.name} onChange={handleChange} className="w-full bg-brand-bg border border-brand-border rounded-lg py-2.5 px-3 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-all" required placeholder="Full Name" />
                                        </div>
                                        <div>
                                            <label className="text-xs font-bold text-brand-textSecondary uppercase ml-1 block mb-1">Phone Number</label>
                                            <input name="phone" value={formData.phone} onChange={handleChange} className="w-full bg-brand-bg border border-brand-border rounded-lg py-2.5 px-3 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-all" required placeholder="10-digit Mobile" />
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                        <div>
                                            <label className="text-xs font-bold text-brand-textSecondary uppercase ml-1 block mb-1">Age</label>
                                            <input type="number" name="age" value={(formData as any).age || ''} onChange={handleChange} className="w-full bg-brand-bg border border-brand-border rounded-lg py-2.5 px-3 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-all" placeholder="Years" />
                                        </div>
                                        <div>
                                            <label className="text-xs font-bold text-brand-textSecondary uppercase ml-1 block mb-1">Sex</label>
                                            <select name="sex" value={formData.sex} onChange={handleChange} className="w-full bg-brand-bg border border-brand-border rounded-lg py-2.5 px-3 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-all">
                                                <option value="">Select</option>
                                                <option value="Male">Male</option>
                                                <option value="Female">Female</option>
                                                <option value="Other">Other</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label className="text-xs font-bold text-brand-textSecondary uppercase ml-1 block mb-1">Marital Status</label>
                                            <select name="maritalStatus" value={formData.maritalStatus} onChange={handleChange} className="w-full bg-brand-bg border border-brand-border rounded-lg py-2.5 px-3 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-all">
                                                <option value="">Select</option>
                                                <option value="Single">Single</option>
                                                <option value="Married">Married</option>
                                                <option value="Divorced">Divorced</option>
                                                <option value="Widowed">Widowed</option>
                                            </select>
                                        </div>
                                    </div>

                                    <div>
                                        <label className="text-xs font-bold text-brand-textSecondary uppercase ml-1 block mb-1">Email (Optional)</label>
                                        <input type="email" name="email" value={formData.email} onChange={handleChange} className="w-full bg-brand-bg border border-brand-border rounded-lg py-2.5 px-3 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-all" placeholder="patient@example.com" />
                                    </div>

                                    <div>
                                        <label className="text-xs font-bold text-brand-textSecondary uppercase ml-1 block mb-1">Source</label>
                                        <select name="source" value={(formData as any).source} onChange={handleChange} className="w-full bg-brand-bg border border-brand-border rounded-lg py-2.5 px-3 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-all">
                                            <option value="Walk-In">Walk-In</option>
                                            <option value="WhatsApp">WhatsApp</option>
                                            <option value="Social Media">Social Media</option>
                                            <option value="Google">Google</option>
                                            <option value="Referral">Referral</option>
                                            <option value="Camp">Camp</option>
                                        </select>
                                    </div>
                                </div>
                            )}

                            {/* Section 2: Specialty-Aware Appointment Details */}
                            <div className="space-y-6">
                                <h4 className="text-sm font-bold text-brand-primary uppercase tracking-wider border-b border-brand-border pb-2 mb-4">
                                    Appointment Details & Doctor Availability
                                </h4>

                                {/* Step 1 & 2: Specialty First -> Eligible Doctors */}
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div>
                                        <label className="text-xs font-bold text-brand-textSecondary uppercase ml-1 block mb-1">
                                            1. Select Specialty First *
                                        </label>
                                        <select
                                            value={selectedSpecialty}
                                            onChange={(e) => {
                                                const newSpec = e.target.value;
                                                setSelectedSpecialty(newSpec);
                                                // If current doctor doesn't belong to new specialty, reset doctor & slots
                                                const currentDoc = (doctors || []).find((d: any) => d.id === formData.doctorId);
                                                const stillEligible = currentDoc && (newSpec === 'All Specialties' || (currentDoc.speciality || currentDoc.specialization || '').toLowerCase().includes(newSpec.toLowerCase()));
                                                if (!stillEligible) {
                                                    setFormData(prev => ({ ...prev, doctorId: '', consultant: '', time: '' }));
                                                    setCapacitySlots([]);
                                                    setAvailableTimeSlots([]);
                                                    setBookedSlots([]);
                                                    setIsDoctorOnLeave(false);
                                                    setLeaveReason('');
                                                    setIdempotencyKey(crypto.randomUUID());
                                                } else if (newSpec !== 'All Specialties') {
                                                    setFormData(prev => ({ ...prev, speciality: newSpec }));
                                                }
                                            }}
                                            className="w-full bg-brand-bg border border-brand-border rounded-lg py-2.5 px-3 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-all font-medium"
                                        >
                                            {clinicalSpecialties.map((spec) => (
                                                <option key={spec} value={spec}>{spec}</option>
                                            ))}
                                        </select>
                                    </div>

                                    <div>
                                        <label className="text-xs font-bold text-brand-textSecondary uppercase ml-1 block mb-1">
                                            2. Eligible Consultant / Doctor *
                                        </label>
                                        <select
                                            name="doctorId"
                                            value={formData.doctorId}
                                            onChange={(e) => {
                                                const newDoctorId = e.target.value;
                                                const selectedDoc = (doctors || []).find((d: any) => d.id === newDoctorId);
                                                setFormData(prev => ({
                                                    ...prev,
                                                    doctorId: newDoctorId,
                                                    consultant: selectedDoc?.name || '',
                                                    speciality: selectedDoc?.speciality || selectedDoc?.specialization || (selectedSpecialty !== 'All Specialties' ? selectedSpecialty : prev.speciality),
                                                    time: ''
                                                }));
                                                setIdempotencyKey(crypto.randomUUID());
                                            }}
                                            className="w-full bg-brand-bg border border-brand-border rounded-lg py-2.5 px-3 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-all font-medium"
                                            required
                                        >
                                            <option value="">
                                                {eligibleDoctors.length === 0 ? 'No doctors found for this specialty' : 'Select Doctor'}
                                            </option>
                                            {eligibleDoctors.map((doc: any) => (
                                                <option key={doc.id} value={doc.id}>
                                                    {doc.name} ({doc.speciality || doc.specialization || 'Consultant'})
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                </div>

                                {/* Step 3 & 4: Date Selection -> Live Capacity Slots */}
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div>
                                        <label className="text-xs font-bold text-brand-textSecondary uppercase ml-1 block mb-1">
                                            3. Appointment Date *
                                        </label>
                                        <input 
                                            type="date" 
                                            name="date" 
                                            value={formData.date} 
                                            min={getLocalDateString()}
                                            onChange={handleChange} 
                                            className="w-full bg-brand-bg border border-brand-border rounded-lg py-2.5 px-3 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-all font-medium" 
                                            required 
                                        />
                                    </div>

                                    <div>
                                        <label className="text-xs font-bold text-brand-textSecondary uppercase ml-1 block mb-1">
                                            4. Available Slot & Capacity *
                                        </label>
                                        <select 
                                            name="time" 
                                            value={formData.time} 
                                            onChange={handleChange} 
                                            className="w-full bg-brand-bg border border-brand-border rounded-lg py-2.5 px-3 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-all font-medium" 
                                            required 
                                            disabled={!formData.doctorId || !formData.date || isFetchingSlots || isDoctorOnLeave || capacitySlots.length === 0}
                                        >
                                            <option value="">
                                                {isDoctorOnLeave
                                                    ? 'Doctor on leave (unavailable)'
                                                    : isFetchingSlots
                                                    ? 'Checking live slot capacity...'
                                                    : !formData.doctorId
                                                    ? 'Select doctor first'
                                                    : !formData.date
                                                    ? 'Select date first'
                                                    : capacitySlots.length === 0
                                                    ? 'No slots configured for this date'
                                                    : 'Select Time Slot'}
                                            </option>
                                            {capacitySlots.map(slot => {
                                                const [h, m] = slot.start_time.split(':').map(Number);
                                                const ampm = h >= 12 ? 'PM' : 'AM';
                                                const h12 = h % 12 || 12;
                                                const displaySlot = `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
                                                const remaining = Math.max(0, slot.capacity - slot.booked_count);
                                                let label = `${displaySlot} (${remaining} of ${slot.capacity} available)`;
                                                if (slot.status === 'BLOCKED') {
                                                    label = `${displaySlot} (BLOCKED)`;
                                                } else if (slot.status === 'LEAVE') {
                                                    label = `${displaySlot} (ON LEAVE)`;
                                                } else if (slot.status === 'BOOKED' || slot.booked_count >= slot.capacity) {
                                                    label = `${displaySlot} (FULL - 0/${slot.capacity} spots)`;
                                                } else if (slot.status !== 'AVAILABLE') {
                                                    label = `${displaySlot} (${slot.status || 'UNAVAILABLE'})`;
                                                }

                                                return (
                                                    <option key={slot.id || slot.start_time} value={slot.start_time} disabled={slot.isFull}>
                                                        {label}
                                                    </option>
                                                );
                                            })}
                                        </select>
                                    </div>
                                </div>

                                {/* Approved Doctor Leave Alert Banner */}
                                {isDoctorOnLeave && (
                                    <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2.5 text-amber-900 text-xs animate-fade-in">
                                        <AlertCircle size={18} className="text-amber-600 shrink-0 mt-0.5" />
                                        <div>
                                            <p className="font-bold">Doctor is on approved leave</p>
                                            <p className="text-amber-800 mt-0.5">
                                                Dr. {formData.consultant} is on approved leave on {formData.date} ({leaveReason}). Please select another date.
                                            </p>
                                        </div>
                                    </div>
                                )}

                                <div>
                                    <label className="text-xs font-bold text-brand-textSecondary uppercase ml-1 block mb-1">
                                        Visit Reason / Clinical Notes
                                    </label>
                                    <textarea 
                                        name="visitReason" 
                                        value={(formData as any).visitReason || ''} 
                                        onChange={handleChange} 
                                        rows={2} 
                                        className="w-full bg-brand-bg border border-brand-border rounded-lg py-2.5 px-3 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-all resize-none" 
                                        placeholder="e.g. Regular Follow-up, Routine Scan Review, Initial Infertility Evaluation" 
                                    />
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="p-6 border-t border-brand-border bg-brand-bg flex-shrink-0 flex justify-end space-x-4">
                        <button 
                            type="button" 
                            onClick={onClose} 
                            disabled={isSubmitting}
                            className="px-6 py-2.5 text-sm font-bold text-brand-textSecondary hover:bg-brand-bg rounded-lg transition-colors disabled:opacity-50"
                        >
                            Cancel
                        </button>
                        <button 
                            type="submit" 
                            disabled={isSubmitting || isDoctorOnLeave || !formData.time || !formData.doctorId || capacitySlots.length === 0}
                            className="px-8 py-2.5 bg-brand-primary hover:bg-brand-secondary text-white text-sm font-bold rounded-lg shadow-lg shadow-brand-primary/20 transform active:scale-95 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                        >
                            {isSubmitting ? (
                                <>
                                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                                    Securing Atomic Slot...
                                </>
                            ) : (
                                'Book Appointment'
                            )}
                        </button>
                    </div>
                </form>
            </div>
        </div>,
        document.body
    );
};


interface AppointmentActionCardProps {
    isOpen?: boolean;
    appointment: Appointment;
    onClose: () => void;
    onCancel: () => void;
    onReschedule?: () => void;
    onCheckIn?: () => void;
    doctors?: any[];
}

export const AppointmentActionCard: React.FC<AppointmentActionCardProps> = ({ appointment, onClose, onCancel, onReschedule, onCheckIn, doctors: passedDoctors }) => {
    const { doctors: fetchedDoctors } = useDoctors();
    const doctors = passedDoctors || fetchedDoctors;

    React.useEffect(() => {
        document.body.style.overflow = 'hidden';
        return () => {
            document.body.style.overflow = 'unset';
        };
    }, []);

    // Robust Name Resolution
    // 1. Try direct name from appointment (if valid and not an ID)
    // 2. Try lookup by ID from passed doctors list
    // 3. Try lookup by ID from MOCK_DOCTORS (import needed if not passed)
    // 4. Fallback to Unknown

    // 4. Fallback to Unknown

    // Removed Local Mock, using global DOCTORS if needed or passed doctors


    let doctorName = appointment.doctorName;

    // Check if doctorName looks like an ID (e.g. 'dr3') or is missing
    const isIdLike = (name: string) => name && (name.startsWith('dr') || name.length < 5); // Heuristic

    if (!doctorName || doctorName === 'Unknown' || isIdLike(doctorName)) {
        // Try to find by ID first (Pass explicit ID if you have it, or try to use the name as ID if it looks like one)
        const targetId = appointment.doctorId || (isIdLike(doctorName) ? doctorName : undefined);

        const found = doctors?.find(d => d.id === targetId) || fetchedDoctors.find(d => d.id === targetId);
        if (found) {
            doctorName = found.name;
        } else if (isIdLike(doctorName)) {
            const foundInGlobal = fetchedDoctors.find(d => d.id === doctorName);
            if (foundInGlobal) doctorName = foundInGlobal.name;
        }
    }

    return createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-brand-bg/80 backdrop-blur-md transition-opacity" onClick={onClose} />
            <div className="relative bg-brand-surface w-full max-w-md rounded-2xl shadow-2xl animate-scale-in overflow-hidden border border-brand-border">

                {/* Status Bar */}
                <div className={`h-2 w-full ${appointment.status === 'Arrived' ? 'bg-green-500' :
                    appointment.status === 'Checked-In' ? 'bg-blue-500' :
                        appointment.status === 'Canceled' ? 'bg-red-500' :
                            'bg-brand-primary'
                    }`} />

                <div className="p-6">
                    <div className="flex justify-between items-start mb-6">
                        <div>
                            <h3 className="text-xl font-bold text-brand-textPrimary">{appointment.patientName}</h3>
                            <p className="text-brand-textSecondary text-sm mt-1 flex items-center">
                                <Clock size={14} className="mr-1" /> {appointment.time} • {appointment.type}
                            </p>
                        </div>
                        <button onClick={onClose} className="text-brand-textSecondary hover:text-red-600 hover:bg-red-100 p-1 rounded-full transition-colors">
                            <X size={20} />
                        </button>
                    </div>

                    <div className="space-y-3 mb-8">
                        <div className="flex items-center p-3 bg-brand-bg rounded-xl border border-brand-border">
                            <Stethoscope size={18} className="text-brand-primary mr-3" />
                            <div>
                                <p className="text-xs font-bold text-brand-textSecondary uppercase">Doctor</p>
                                <p className="text-sm font-bold text-brand-textPrimary">{doctorName}</p>
                            </div>
                        </div>
                        <div className="flex items-center p-3 bg-brand-bg rounded-xl border border-brand-border">
                            <CheckCircle2 size={18} className="text-brand-primary mr-3" />
                            <div>
                                <p className="text-xs font-bold text-brand-textSecondary uppercase">Status</p>
                                <p className="text-sm font-bold text-brand-textPrimary">{appointment.status}</p>
                            </div>
                        </div>
                    </div>

                                        <div className="grid grid-cols-1 gap-3">
                        {appointment.status !== 'Canceled' && (
                            <>
                                {onCheckIn && (appointment.status === 'Scheduled' || appointment.status === 'Expected') && (
                                    <button
                                        onClick={onCheckIn}
                                        className="w-full py-3 bg-brand-primary text-white font-bold rounded-xl transition-all hover:bg-brand-secondary shadow-md"
                                    >
                                        Check In Patient
                                    </button>
                                )}
                                {onReschedule && (
                                    <button
                                        onClick={onReschedule}
                                        className="w-full py-3 border border-brand-border text-brand-textSecondary hover:bg-brand-bg font-bold rounded-xl transition-all"
                                    >
                                        Reschedule
                                    </button>
                                )}
                                <button
                                    onClick={onCancel}
                                    className="w-full py-3 border border-red-200 text-red-500 hover:bg-red-50 font-bold rounded-xl transition-all"
                                >
                                    Cancel Appointment
                                </button>
                            </>
                        )}
                    </div>
                </div>
            </div>
        </div>,
        document.body
    );
};





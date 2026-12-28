import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Calendar, Clock, CheckCircle } from 'lucide-react';
import { useDoctors } from '../hooks/useDoctors';
import { api } from '../services/api';
import toast from 'react-hot-toast';

interface RescheduleModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (date: string, time: string) => void;
  patientName: string;
  doctorName?: string;
  doctors?: any[];
}

export const RescheduleModal: React.FC<RescheduleModalProps> = ({ isOpen, onClose, onConfirm, patientName, doctorName, doctors: passedDoctors }) => {
  const { doctors: fetchedDoctors } = useDoctors();
  const doctors = passedDoctors || fetchedDoctors;
  
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');

  const [doctorSchedules, setDoctorSchedules] = useState<any[]>([]);
  const [availableTimeSlots, setAvailableTimeSlots] = useState<string[]>([]);
  const [bookedSlots, setBookedSlots] = useState<string[]>([]);
  const [isFetchingSlots, setIsFetchingSlots] = useState(false);

  React.useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);

  useEffect(() => {
        const fetchSchedules = async () => {
            if (!doctorName) {
                setDoctorSchedules([]);
                return;
            }
            const selectedDoc = doctors?.find(d => d.name === doctorName);
            if (selectedDoc?.id) {
                try {
                    const res = await api.getSchedules(selectedDoc.id);
                    if (Array.isArray(res)) {
                        setDoctorSchedules(res);
                    } else {
                        setDoctorSchedules([]);
                    }
                } catch (error) {
                    console.error("Failed to fetch doctor schedules", error);
                    setDoctorSchedules([]);
                }
            }
        };
        fetchSchedules();
    }, [doctorName, doctors]);

    useEffect(() => {
        const validateDateAndGenerateSlots = async () => {
            if (!date || !doctorName) {
                setAvailableTimeSlots([]);
                return;
            }

            const [y, m, d] = date.split('-').map(Number);
            const selectedDate = new Date(y, m - 1, d);
            const dayOfWeek = selectedDate.getDay();

            if (doctorSchedules.length > 0) {
                const shiftsForDay = doctorSchedules.filter(s => s.day_of_week === dayOfWeek && s.is_active !== false);
                
                if (shiftsForDay.length === 0) {
                    toast.error(`${doctorName} is not available on ${selectedDate.toLocaleDateString('en-US', { weekday: 'long' })}s.`);
                    setDate('');
                    setTime('');
                    setAvailableTimeSlots([]);
                    return;
                }

                const slotSet = new Set<string>();
                const parseTime = (t: string) => {
                    const [h, m2] = t.split(':').map(Number);
                    return h * 60 + m2;
                };

                for (const shift of shiftsForDay) {
                    let currentMinutes = parseTime(shift.start_time);
                    const endMinutes = parseTime(shift.end_time);
                    const duration = shift.slot_duration_minutes || 15;

                    while (currentMinutes + duration <= endMinutes) {
                        const h = Math.floor(currentMinutes / 60);
                        const m2 = currentMinutes % 60;
                        const formattedTime = `${String(h).padStart(2, '0')}:${String(m2).padStart(2, '0')}`;
                        slotSet.add(formattedTime);
                        currentMinutes += duration;
                    }
                }

                const slots = Array.from(slotSet).sort();
                setAvailableTimeSlots(slots);
                
                try {
                    setIsFetchingSlots(true);
                    const selectedDoc = doctors?.find(doc => doc.name === doctorName);
                    if (selectedDoc?.id) {
                        const apptsRes = await api.getAppointments({ date, doctor_id: selectedDoc.id });
                        if (Array.isArray(apptsRes)) {
                            const taken = apptsRes.filter(a => a.status !== 'Canceled').map(a => {
                                let timeStr = a.time || '00:00';
                                if (timeStr.includes('AM') || timeStr.includes('PM')) {
                                    const [timeStrPart, ampm] = timeStr.split(' ');
                                    let [th, tm] = timeStrPart.split(':').map(Number);
                                    if (ampm === 'PM' && th < 12) th += 12;
                                    if (ampm === 'AM' && th === 12) th = 0;
                                    return `${String(th).padStart(2, '0')}:${String(tm).padStart(2, '0')}`;
                                }
                                return timeStr.substring(0, 5);
                            });
                            setBookedSlots(taken);
                        } else {
                            setBookedSlots([]);
                        }
                    }
                } catch (e) {
                    console.error("Failed to fetch existing appointments", e);
                } finally {
                    setIsFetchingSlots(false);
                }
            } else {
                setAvailableTimeSlots(['09:00', '09:15', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30']);
            }
        };

        validateDateAndGenerateSlots();
    }, [date, doctorSchedules, doctorName, doctors]);

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-brand-bg/80 backdrop-blur-md transition-opacity"
        onClick={onClose}
      />

      {/* Modal Content */}
      <div className="relative bg-brand-surface w-full max-w-lg rounded-2xl shadow-2xl animate-slide-down overflow-hidden border border-brand-border">
        <div className="bg-brand-bg p-6 flex justify-between items-center border-b border-brand-border">
          <div>
            <h3 className="text-brand-textPrimary text-lg font-bold">Reschedule Appointment</h3>
            <p className="text-brand-textSecondary text-xs">Patient: <span className="text-brand-primary">{patientName}</span></p>
          </div>
          <button onClick={onClose} className="text-brand-textSecondary hover:text-brand-textPrimary transition-colors">
            <X size={20} />
          </button>
        </div>

        <div className="p-8 space-y-6">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-xs font-bold text-brand-textSecondary uppercase tracking-wide">Select Date</label>
              <div className="relative">
                <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-textSecondary" size={16} />
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full pl-10 pr-4 py-3 bg-brand-bg border border-brand-border rounded-lg text-sm font-medium text-brand-textPrimary focus:border-brand-primary focus:ring-1 focus:ring-brand-primary outline-none"
                />
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-xs font-bold text-brand-textSecondary uppercase tracking-wide">Select Time</label>
              <div className="relative">
                <Clock className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-textSecondary" size={16} />
                <select
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="w-full pl-10 pr-4 py-3 bg-brand-bg border border-brand-border rounded-lg text-sm font-medium text-brand-textPrimary focus:border-brand-primary focus:ring-1 focus:ring-brand-primary outline-none appearance-none"
                  disabled={!doctorName || !date || isFetchingSlots}
                >
                  <option value="">{isFetchingSlots ? 'Loading slots...' : 'Select Time'}</option>
                  {availableTimeSlots.map(slot => {
                    const isBooked = bookedSlots.includes(slot);
                    // Convert 24h slot to 12h format for display
                    const [h, m] = slot.split(':').map(Number);
                    const ampm = h >= 12 ? 'PM' : 'AM';
                    const h12 = h % 12 || 12;
                    const displaySlot = `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
                    return (
                        <option key={slot} value={slot} disabled={isBooked}>
                            {displaySlot} {isBooked ? '(Booked)' : ''}
                        </option>
                    );
                  })}
                </select>
              </div>
            </div>
          </div>

          <div className="pt-4 flex justify-end space-x-3">
            <button
              onClick={onClose}
              className="px-6 py-2.5 text-sm font-bold text-brand-textSecondary hover:bg-brand-bg rounded-lg transition-colors border border-transparent hover:border-brand-border"
            >
              Cancel
            </button>
            <button
              onClick={() => {
                if (date && time) onConfirm(date, time);
              }}
              className="px-8 py-2.5 bg-brand-primary hover:bg-brand-secondary text-brand-bg text-sm font-bold rounded-lg shadow-lg shadow-brand-primary/20 transform active:scale-95 transition-all"
            >
              Confirm Change
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

interface ToastProps {
  message: string;
  show: boolean;
  onClose: () => void;
}

export const Toast: React.FC<ToastProps> = ({ message, show, onClose }) => {
  if (!show) return null;

  return createPortal(
    <div className="fixed top-6 right-6 z-[110] animate-slide-in-left">
      <div className="bg-brand-surface text-brand-textPrimary px-6 py-4 rounded-xl shadow-2xl border-l-4 border-brand-success flex items-center space-x-4 border-y border-r border-brand-border">
        <div className="bg-brand-success/10 p-1 rounded-full border border-brand-success/20">
          <CheckCircle size={16} className="text-brand-success" />
        </div>
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-brand-textSecondary">Notification</p>
          <p className="text-sm font-semibold">{message}</p>
        </div>
        <button onClick={onClose} className="text-brand-textSecondary hover:text-brand-textPrimary ml-4">
          <X size={14} />
        </button>
      </div>
    </div>,
    document.body
  );
};

interface CheckInModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (data: { visitType: string; remarks: string }) => void;
  patientName: string;
}

export const CheckInModal: React.FC<CheckInModalProps> = ({ isOpen, onClose, onConfirm, patientName }) => {
  const [visitType, setVisitType] = useState('Consultation');
  const [remarks, setRemarks] = useState('');

  React.useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-brand-bg/80 backdrop-blur-md transition-opacity" onClick={onClose} />
      <div className="relative bg-brand-surface w-full max-w-md rounded-2xl shadow-2xl animate-slide-down overflow-hidden border border-brand-border">
        <div className="bg-brand-bg p-6 flex justify-between items-center border-b border-brand-border">
          <div>
            <h3 className="text-brand-textPrimary text-lg font-bold">Patient Check-In</h3>
            <p className="text-brand-textSecondary text-xs">Patient: <span className="text-brand-primary">{patientName}</span></p>
          </div>
          <button onClick={onClose} className="text-brand-textSecondary hover:text-brand-textPrimary transition-colors">
            <X size={20} />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div>
            <label className="text-xs font-bold text-brand-textSecondary uppercase tracking-wide block mb-2">Visit Type</label>
            <select
              value={visitType}
              onChange={(e) => setVisitType(e.target.value)}
              className="w-full px-4 py-3 bg-brand-bg border border-brand-border rounded-lg text-sm font-medium text-brand-textPrimary focus:border-brand-primary focus:ring-1 focus:ring-brand-primary outline-none"
            >
              <option value="Consultation">Consultation</option>
              <option value="Procedure">Procedure</option>
              <option value="Follow-up">Follow-up</option>
              <option value="Lab Test">Lab Test</option>
              <option value="Scan">Scan</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-bold text-brand-textSecondary uppercase tracking-wide block mb-2">Remarks / Notes</label>
            <textarea
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Enter any specific notes for the doctor or nurse..."
              className="w-full px-4 py-3 bg-brand-bg border border-brand-border rounded-lg text-sm font-medium text-brand-textPrimary focus:border-brand-primary focus:ring-1 focus:ring-brand-primary outline-none h-24 resize-none"
            />
          </div>

          <div className="pt-4 flex justify-end space-x-3">
            <button onClick={onClose} className="px-6 py-2.5 text-sm font-bold text-brand-textSecondary hover:bg-brand-bg rounded-lg transition-colors border border-transparent hover:border-brand-border">
              Cancel
            </button>
            <button
              onClick={() => {
                onConfirm({ visitType, remarks });
                onClose();
              }}
              className="px-8 py-2.5 bg-brand-primary hover:bg-brand-secondary text-brand-bg text-sm font-bold rounded-lg shadow-lg shadow-brand-primary/20 transform active:scale-95 transition-all"
            >
              Confirm Check-In
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

interface AddLeadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (data: {
    name: string;
    phone: string;
    source: string;
    referralRequired: 'Yes' | 'No'; // New
    alternativePhoneNumber: string; // New
    location: string; // New
    age: string;
    gender: 'Male' | 'Female' | 'Other';
    problem: string;
    treatmentDoctor: string;
    treatmentSuggested: string;
  }) => void;
}

export const AddLeadModal: React.FC<AddLeadModalProps> = ({ isOpen, onClose, onConfirm }) => {
  const { doctors } = useDoctors();
  const [data, setData] = useState({
    name: '',
    phone: '',
    source: 'Walk-In',
    referralRequired: 'No' as 'Yes' | 'No', // Default
    alternativePhoneNumber: '',
    location: '',
    age: '',
    gender: '' as 'Male' | 'Female' | 'Other' | '',
    problem: '',
    treatmentDoctor: '',
    treatmentSuggested: ''
  });

  React.useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm(data);
    onClose();
    setData({
      name: '',
      phone: '',
      source: 'Walk-In',
      referralRequired: 'No',
      alternativePhoneNumber: '',
      location: '',
      age: '',
      gender: '' as any,
      problem: '',
      treatmentDoctor: '',
      treatmentSuggested: ''
    });
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-brand-bg/80 backdrop-blur-md transition-opacity" onClick={onClose} />
      <div className="relative bg-brand-surface w-full max-w-2xl rounded-2xl shadow-2xl animate-scale-in overflow-hidden border border-brand-border flex flex-col max-h-[90vh]">
        <div className="p-6 border-b border-brand-border flex justify-between items-center bg-brand-bg flex-shrink-0">
          <h3 className="text-lg font-bold text-brand-textPrimary">Add New Lead</h3>
          <button onClick={onClose} className="text-brand-textSecondary hover:text-red-600 hover:bg-red-100 p-1 rounded-full transition-colors">
            <X size={20} />
          </button>
        </div>
        <div className="overflow-y-auto custom-scrollbar flex-1">
          <form onSubmit={handleSubmit} className="p-6 space-y-6">
            <div className="grid grid-cols-2 gap-6">
              {/* Personal Info */}
              <div className="col-span-2 md:col-span-1 space-y-4">
                <h4 className="text-xs font-bold text-brand-primary uppercase tracking-wider border-b border-brand-border pb-2">Personal Details</h4>
                <div>
                  <label htmlFor="lead-name" className="block text-xs font-bold text-brand-textSecondary uppercase mb-1">Full Name</label>
                  <input id="lead-name"
                    required
                    value={data.name}
                    onChange={e => setData({ ...data, name: e.target.value })}
                    className="w-full bg-brand-bg border border-brand-border rounded-lg px-3 py-2 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-colors"
                    placeholder="Enter name"
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="lead-age" className="block text-xs font-bold text-brand-textSecondary uppercase mb-1">Age</label>
                    <input id="lead-age" min="0" max="120"
                      type="number"
                      value={data.age}
                      onChange={e => setData({ ...data, age: e.target.value })}
                      className="w-full bg-brand-bg border border-brand-border rounded-lg px-3 py-2 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-colors"
                      placeholder="Age"
                    />
                  </div>
                  <div>
                    <label htmlFor="lead-gender" className="block text-xs font-bold text-brand-textSecondary uppercase mb-1">Gender</label>
                    <select id="lead-gender" required value={data.gender}
                      onChange={e => setData({ ...data, gender: e.target.value as 'Male' | 'Female' | 'Other' })}
                      className="w-full bg-brand-bg border border-brand-border rounded-lg px-3 py-2 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-colors"
                    >
                      <option value="" disabled>Select Gender</option>
                      <option value="Female">Female</option>
                      <option value="Male">Male</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="lead-location" className="block text-xs font-bold text-brand-textSecondary uppercase mb-1">City / Location</label>
                  <input id="lead-location"
                    value={data.location}
                    onChange={e => setData({ ...data, location: e.target.value })}
                    className="w-full bg-brand-bg border border-brand-border rounded-lg px-3 py-2 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-colors"
                    placeholder="Enter city/location"
                  />
                </div>

                <div>
                  <label htmlFor="lead-phone" className="block text-xs font-bold text-brand-textSecondary uppercase mb-1">Phone Number</label>
                  <input id="lead-phone" type="tel" maxLength={10} pattern="[0-9]{10}" required
                    value={data.phone}
                    onChange={e => setData({ ...data, phone: e.target.value })}
                    className="w-full bg-brand-bg border border-brand-border rounded-lg px-3 py-2 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-colors"
                    placeholder="Enter phone"
                  />
                </div>
                <div>
                  <label htmlFor="lead-alt-phone" className="block text-xs font-bold text-brand-textSecondary uppercase mb-1">Alternative Phone Number</label>
                  <input id="lead-alt-phone" type="tel" maxLength={10} pattern="[0-9]{10}"
                    value={data.alternativePhoneNumber}
                    onChange={e => setData({ ...data, alternativePhoneNumber: e.target.value })}
                    className="w-full bg-brand-bg border border-brand-border rounded-lg px-3 py-2 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-colors"
                    placeholder="Enter alt phone"
                  />
                </div>
              </div>

              {/* Clinical / Camp Info */}
              <div className="col-span-2 md:col-span-1 space-y-4">
                <h4 className="text-xs font-bold text-brand-primary uppercase tracking-wider border-b border-brand-border pb-2">Camp / Clinical Info</h4>
                <div>
                  <label htmlFor="lead-problem" className="block text-xs font-bold text-brand-textSecondary uppercase mb-1">Presenting Problem</label>
                  <textarea id="lead-problem"
                    value={data.problem}
                    onChange={e => setData({ ...data, problem: e.target.value })}
                    className="w-full bg-brand-bg border border-brand-border rounded-lg px-3 py-2 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-colors h-20 resize-none"
                    placeholder="Describe the main complaint..."
                  />
                </div>
                <div>
                  <label htmlFor="lead-doctor" className="block text-xs font-bold text-brand-textSecondary uppercase mb-1">Treatment Doctor:opdesk_Doctor (Camp) <span className="text-brand-textSecondary/50 normal-case">(Optional)</span></label>
                  <select id="lead-doctor"
                    value={data.treatmentDoctor}
                    onChange={e => {
                      const selected = doctors.find(d => d.name === e.target.value);
                      setData({
                        ...data,
                        treatmentDoctor: e.target.value,
                        treatmentSuggested: selected?.specialization || selected?.speciality || data.treatmentSuggested // Auto-suggest speciality
                      });
                    }}
                    className="w-full bg-brand-bg border border-brand-border rounded-lg px-3 py-2 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-colors"
                  >
                    <option value="">Select Doctor:opdesk_Doctor (Optional)</option>
                    {doctors.map(doc => (
                      <option key={doc.id} value={doc.name}>{doc.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="lead-treatment" className="block text-xs font-bold text-brand-textSecondary uppercase mb-1">Suggested Treatment <span className="text-brand-textSecondary/50 normal-case">(Optional)</span></label>
                  <input id="lead-treatment"
                    value={data.treatmentSuggested}
                    onChange={e => setData({ ...data, treatmentSuggested: e.target.value })}
                    className="w-full bg-brand-bg border border-brand-border rounded-lg px-3 py-2 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-colors"
                    placeholder="e.g. IVF, IUI, Scan"
                  />
                </div>
              </div>
            </div>

            {/* Source & Inquiry */}
            <div className="grid grid-cols-2 gap-6 pt-4 border-t border-brand-border">
              <div>
                <label htmlFor="lead-source" className="block text-xs font-bold text-brand-textSecondary uppercase mb-1">Source</label>
                <select id="lead-source"
                  value={data.source}
                  onChange={e => setData({ ...data, source: e.target.value })}
                  className="w-full bg-brand-bg border border-brand-border rounded-lg px-3 py-2 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-colors"
                >
                  <option>Walk-In</option>
                  <option>Camp</option>
                  <option>Referral</option>
                  <option>Website</option>
                  <option>Social Media</option>
                  <option>WhatsApp</option>
                </select>
              </div>
              <div>
                <label htmlFor="lead-referral" className="block text-xs font-bold text-brand-textSecondary uppercase mb-1">Referral Required</label>
                <select id="lead-referral"
                  value={data.referralRequired} // Cleaned up from Inquiry Type
                  onChange={e => setData({ ...data, referralRequired: e.target.value as 'Yes' | 'No' })}
                  className="w-full bg-brand-bg border border-brand-border rounded-lg px-3 py-2 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-colors"
                >
                  <option value="No">No</option>
                  <option value="Yes">Yes</option>
                </select>
              </div>
            </div>

            <div className="pt-4">
              <button type="submit" className="w-full py-3 bg-brand-primary hover:bg-brand-secondary text-brand-bg font-bold rounded-xl shadow-lg shadow-brand-primary/20 transition-all active:scale-95">
                Create Lead
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>,
    document.body
  );
};

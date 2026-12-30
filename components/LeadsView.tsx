import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
    Search, UserPlus, Phone, MessageSquare,
    ChevronRight, CheckCircle2, X,
    FileText, History, Ban, RefreshCw, Calendar, Download, Upload
} from 'lucide-react';
import { api } from '../services/api';
import { Lead } from '../types';
import { useDoctors } from '../hooks/useDoctors';
import { Card } from './ui/Card';
import { Pagination } from './Pagination';
import { Button } from './ui/Button';
import { Input } from './ui/Input';import toast from 'react-hot-toast';


interface LeadsViewProps {
    leads: Lead[];
    onUpdateLead: (lead: Lead) => void;
    onOpenAddModal: () => void;
    initialFilter?: string;
    onRefresh?: () => void;
}

export const LeadsView: React.FC<LeadsViewProps> = ({ leads, onUpdateLead, onOpenAddModal, initialFilter = 'All', onRefresh }) => {
    const navigate = useNavigate();
    const { doctors } = useDoctors();
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null); // Store ID, not object
    const [activeTab, setActiveTab] = useState<'intake' | 'comms' | 'retention'>('intake');
    const [filterStatus, setFilterStatus] = useState<string>(initialFilter);
    const [editFormData, setEditFormData] = useState<Partial<Lead>>({});
    const [isEditing, setIsEditing] = useState(false);
    const [showAllBranches, setShowAllBranches] = useState(false);
    const [orgLeads, setOrgLeads] = useState<Lead[] | null>(null);

    const canViewAllBranches = (() => {
        try {
            const u = JSON.parse(localStorage.getItem('user') || 'null');
            return Boolean(u?.is_org_admin && (u?.branches?.length || 0) > 1);
        } catch {
            return false;
        }
    })();

    React.useEffect(() => {
        if (!showAllBranches) {
            setOrgLeads(null);
            return;
        }
        api.getLeads({ scope: 'org', limit: 200 })
            .then((res: any) => {
                const items = res?.data?.items || res?.data || [];
                setOrgLeads(Array.isArray(items) ? items : []);
            })
            .catch(() => toast.error('Failed to load org-wide leads'));
    }, [showAllBranches]);

    const activeLeads = showAllBranches && orgLeads ? orgLeads : leads;

    // Derived state ensures we always have the latest data from props
    const selectedLead = activeLeads.find(l => l.id === selectedLeadId) || null;

    // Check for deep link to specific lead via navigation state
    const location = useLocation();
    React.useEffect(() => {
        if (location.state && location.state.selectedLeadId) {
            setSelectedLeadId(location.state.selectedLeadId);
            // Clear state so it doesn't persist on refresh/back if desired (optional)
            // window.history.replaceState({}, document.title);
        }
    }, [location.state]);

    React.useEffect(() => {
        if (selectedLead) {
            setEditFormData(selectedLead);
        }
    }, [selectedLead]);

    const handleInputChange = (field: keyof Lead, value: string) => {
        setEditFormData(prev => ({ ...prev, [field]: value }));
    };

    const handleExtraDetailChange = (field: string, value: string) => {
        setEditFormData(prev => ({
            ...prev,
            extra_details: {
                ...(prev.extra_details || {}),
                [field]: value,
            },
        }));
    };

    const handleSaveChanges = (): boolean => {
        if (selectedLead && editFormData) {
            if (editFormData.phone) {
                const isValidPhone = /^\+?[1-9]\d{9,14}$/.test(editFormData.phone.trim());
                if (!isValidPhone) {
                    toast.error('Invalid phone number format. Must be a valid 10-15 digit number.');
                    return false;
                }
            }
            if (editFormData.alternativePhoneNumber && editFormData.alternativePhoneNumber.trim()) {
                const isValidAlt = /^\+?[1-9]\d{9,14}$/.test(editFormData.alternativePhoneNumber.trim());
                if (!isValidAlt) {
                    toast.error('Invalid alternate phone number format.');
                    return false;
                }
            }
            if (editFormData.age !== undefined && editFormData.age !== '' && editFormData.age !== null) {
                const ageNum = Number(editFormData.age);
                if (!Number.isFinite(ageNum) || ageNum < 0 || ageNum > 120) {
                    toast.error('Age must be between 0 and 120.');
                    return false;
                }
            }
            const extra = editFormData.extra_details || {};
            if (extra.aadhar && extra.aadhar.trim()) {
                const aadharDigits = extra.aadhar.replace(/\D/g, '');
                if (aadharDigits.length !== 12 || /^0+$/.test(aadharDigits)) {
                    toast.error('Aadhaar must be 12 valid digits.');
                    return false;
                }
            }
            if (extra.email && extra.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(extra.email.trim())) {
                toast.error('Invalid email format.');
                return false;
            }
            if (extra.emergency_contact_phone && extra.emergency_contact_phone.trim()) {
                const kinDigits = extra.emergency_contact_phone.replace(/\D/g, '');
                if (kinDigits.length !== 10 || /^0+$/.test(kinDigits)) {
                    toast.error('Kin Contact must be 10 valid digits.');
                    return false;
                }
            }
            // Create a complete Lead object by merging selectedLead with editFormData
            const updatedLead = { ...selectedLead, ...editFormData } as Lead;
            onUpdateLead(updatedLead);
            return true;
        }
        return false;
    };
    // Pagination State
    const [currentPage, setCurrentPage] = useState(1);
    const itemsPerPage = 20;

    const filteredLeads = activeLeads.filter(lead =>
        (filterStatus === 'All' || lead.status === filterStatus) &&
        (lead.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            lead.phone.includes(searchTerm))
    );

    const handleConvert = (lead: Lead) => {
        // Navigate to patients page and pass the lead data in state
        navigate('/dashboard/patients', { state: { leadToConvert: lead } });
    };

    // --- Export Feature ---
    const handleExportCSV = () => {
        if (filteredLeads.length === 0) {
            toast('No leads to export.');
            return;
        }

        const headers = ['Name', 'Phone', 'Status', 'Source', 'Gender', 'Age', 'Problem', 'Date Added'];
        const csvRows = [
            headers.join(','),
            ...filteredLeads.map(lead => [
                `"${lead.name || ''}"`,
                `"${lead.phone || ''}"`,
                `"${lead.status || ''}"`,
                `"${lead.source || ''}"`,
                `"${lead.gender || ''}"`,
                `"${lead.age || ''}"`,
                `"${lead.problem || ''}"`,
                `"${lead.dateAdded || ''}"`
            ].join(','))
        ];

        const csvString = csvRows.join('\n');
        const blob = new Blob([csvString], { type: 'text/csv' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;

        // Include filter status in filename
        const dateStr = new Date().toISOString().split('T')[0];
        const statusLabel = filterStatus === 'All' ? 'All_Leads' : filterStatus.replace(/ /g, '_');
        
          let clinicPrefix = 'Clinic';
          try {
              const userStr = localStorage.getItem('user');
              if (userStr) {
                  const userObj = JSON.parse(userStr);
                  if (userObj.clinic_name) {
                      clinicPrefix = userObj.clinic_name;
                  } else if (userObj.hospital_name) {
                      clinicPrefix = userObj.hospital_name;
                  }
              }
          } catch(e) {}
          const safeClinicName = clinicPrefix.replace(/[^a-zA-Z0-9_-]/g, '_');
          a.download = `${safeClinicName}_Leads_${statusLabel}_${dateStr}.csv`;


        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    // --- Import Feature ---
    const fileInputRef = React.useRef<HTMLInputElement>(null);

    const handleImportClick = () => {
        if (fileInputRef.current) {
            fileInputRef.current.click();
        }
    };

    const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = async (e) => {
            const text = e.target?.result as string;
            if (!text) return;

            const rows = text.split('\n').map(row => row.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/));
            // CSV columns match export: Name, Phone, Status, Source, Gender, Age, Problem, Date Added
            // Skipping header if detected
            const startIndex = rows[0][0].toLowerCase().includes('name') ? 1 : 0;

            let successCount = 0;
            let errorCount = 0;

            for (let i = startIndex; i < rows.length; i++) {
                const cols = rows[i].map(c => c.trim().replace(/^"|"$/g, ''));
                if (cols.length < 2 || !cols[0]) continue; // Skip empty rows

                // Match export column order: Name, Phone, Status, Source, Gender, Age, Problem, Date Added
                const [name, phone, _status, source, gender, age, problem, dateAddedStr] = cols;

                // Basic validation
                if (!name || !phone) {
                    errorCount++;
                    continue;
                }
                
                const cleanPhone = phone.replace(/[\s\-()]/g, '').trim();
                const isValidPhone = /^\+?[1-9]\d{9,14}$/.test(cleanPhone);
                if (!isValidPhone) {
                    console.error('Invalid phone number format:', phone);
                    errorCount++;
                    continue;
                }

                try {
                    // Create lead with all CSV fields properly mapped
                    // Note: We trim values and keep them as strings - the backend will handle empty strings
                    const genderVal = gender ? gender.trim() : '';
                    const ageVal = age ? age.trim() : '';
                    const problemVal = problem ? problem.trim() : '';

                    let parsedDate = new Date().toISOString();
                    if (dateAddedStr && dateAddedStr.trim()) {
                        const d = new Date(dateAddedStr.trim());
                        if (!isNaN(d.getTime())) {
                            parsedDate = d.toISOString();
                        }
                    }

                    const leadData: Record<string, any> = {
                        name,
                        phone: cleanPhone,
                        source: source ? source.trim() : 'Bulk Import',
                        // Always set status to 'New Inquiry' for imported leads
                        status: 'New Inquiry',
                        inquiry: 'Bulk Import',
                        date_added: parsedDate
                    };

                    // Only add these fields if they have actual values
                    if (genderVal) leadData.gender = genderVal;
                    if (ageVal) leadData.age = ageVal;
                    if (problemVal) leadData.problem = problemVal;

                    console.log('Importing lead:', name, leadData);
                    await api.createLead(leadData);
                    successCount++;
                } catch (err) {
                    console.error('Failed to import lead:', name, err);
                    errorCount++;
                }
            }

            toast.error(`Import Complete!\nSuccess: ${successCount}\nFailed: ${errorCount}`);
            if (onRefresh && successCount > 0) {
                onRefresh();
            }
            if (fileInputRef.current) fileInputRef.current.value = ''; // Reset
        };
        reader.readAsText(file);
    };

    return (
        <div className="flex flex-col lg:flex-row h-full gap-4 lg:gap-6 relative">
            {/* Main Table Area */}
            <div className={`flex-1 flex flex-col h-full transition-all duration-300 min-w-0 ${selectedLead ? 'lg:w-2/3' : 'w-full'}`}>

                {/* Toolbar */}
                <div className="p-3 sm:p-3.5 border-b border-brand-border flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-2.5 bg-slate-50/70">
                    <div className="flex items-center w-full sm:w-auto sm:max-w-xs lg:w-80">
                        <Input
                            placeholder="Search Leads by name, phone..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full"
                        />
                    </div>

                    <div className="flex flex-wrap gap-2 items-center">
                        <input
                            type="file"
                            ref={fileInputRef}
                            onChange={handleFileChange}
                            accept=".csv"
                            className="hidden"
                        />
                        <Button
                            variant="outline"
                            onClick={handleExportCSV}
                            title="Export to CSV"
                        >
                            <Download size={14} className="sm:mr-1.5" /> <span className="hidden sm:inline">Export</span>
                        </Button>
                        <Button
                            variant="outline"
                            onClick={handleImportClick}
                            title="Import from CSV"
                        >
                            <Upload size={14} className="sm:mr-1.5" /> <span className="hidden sm:inline">Import</span>
                        </Button>

                        {canViewAllBranches && (
                            <button
                                type="button"
                                onClick={() => setShowAllBranches(prev => !prev)}
                                className={`px-2.5 py-1 rounded-md text-xs font-bold border transition-all cursor-pointer h-8.5 ${
                                    showAllBranches
                                        ? 'bg-brand-primary text-white border-brand-primary shadow-2xs'
                                        : 'bg-white text-slate-700 border-brand-border hover:bg-slate-50'
                                }`}
                            >
                                {showAllBranches ? 'All Branches: ON' : 'All Branches'}
                            </button>
                        )}
                        <select
                            value={filterStatus}
                            onChange={(e) => setFilterStatus(e.target.value)}
                            className="px-2.5 py-1 bg-white border border-brand-border text-brand-textPrimary font-semibold rounded-md hover:bg-slate-50 flex items-center text-xs outline-none focus:border-brand-primary h-8.5 shadow-2xs cursor-pointer"
                        >
                            <option value="All">All Leads</option>
                            <option value="New Inquiry">New Inquiries</option>
                            <option value="In Progress">In Progress</option>
                            <option value="Stalling - Sent to CRO">CRO Queue</option>
                            <option value="Converted">Converted</option>
                            <option value="Lost">Dropped / Lost</option>
                        </select>
                        <Button
                            variant="primary"
                            onClick={onOpenAddModal}
                        >
                            <UserPlus size={14} className="mr-1 sm:mr-1.5" /> <span className="hidden sm:inline">Add Lead</span><span className="sm:hidden">Add</span>
                        </Button>
                    </div>
                </div>

                {/* Table */}
                <div className="flex-1 overflow-auto custom-scrollbar">
                    <table className="w-full text-left border-collapse">
                        <thead className="bg-slate-50 sticky top-0 z-10 shadow-2xs border-b border-brand-border">
                            <tr>
                                <th className="py-2.5 px-3.5 text-[11px] font-bold text-slate-600 uppercase tracking-wider">Name</th>
                                <th className="py-2.5 px-3.5 text-[11px] font-bold text-slate-600 uppercase tracking-wider">Status</th>
                                <th className="py-2.5 px-3.5 text-[11px] font-bold text-slate-600 uppercase tracking-wider hidden md:table-cell">Source</th>
                                <th className="py-2.5 px-3.5 text-[11px] font-bold text-slate-600 uppercase tracking-wider hidden lg:table-cell">Staff</th>
                                <th className="py-2.5 px-3.5 text-[11px] font-bold text-slate-600 uppercase tracking-wider hidden md:table-cell">Time</th>
                                <th className="py-2.5 px-3.5 text-[11px] font-bold text-slate-600 uppercase tracking-wider">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-brand-border">
                            {filteredLeads.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage).map(lead => (
                                <tr
                                    key={lead.id}
                                    onClick={() => setSelectedLeadId(lead.id)}
                                    className={`hover:bg-slate-50/80 transition-colors cursor-pointer group ${selectedLead?.id === lead.id ? 'bg-brand-primary/5 border-l-2 border-brand-primary' : ''}`}
                                >
                                    <td className="py-2.5 px-3.5">
                                        <div className="flex items-center space-x-2.5">
                                            <div className="w-7 h-7 rounded-md bg-slate-100 flex items-center justify-center text-slate-700 font-bold text-xs border border-slate-200 flex-shrink-0">
                                                {lead.name.charAt(0)}
                                            </div>
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-1.5 flex-wrap">
                                                    <p className="font-bold text-slate-900 text-xs truncate max-w-[120px] sm:max-w-none">{lead.name}</p>
                                                    {showAllBranches && (lead as any).branch_code && (
                                                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200">
                                                            {(lead as any).branch_code}
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-[11px] text-slate-500 truncate">{lead.phone}</p>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="py-2.5 px-3.5">
                                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border whitespace-nowrap inline-flex items-center ${lead.status === 'New Inquiry' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                                            lead.status === 'Contacted' || lead.status === 'Follow-up' || lead.status === 'Follow Up' ? 'bg-blue-50 text-blue-700 border-blue-200' :
                                                lead.status === 'Converted' || lead.status === 'Converted - Active Patient' ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                                                    'bg-red-50 text-red-700 border-red-200'
                                            }`}>
                                            <span className="hidden sm:inline">{lead.status}</span>
                                            <span className="sm:hidden">{lead.status.split(' ')[0]}</span>
                                        </span>
                                    </td>
                                    <td className="py-2.5 px-3.5 text-xs text-slate-600 font-medium hidden md:table-cell">{lead.source}</td>
                                    <td className="py-2.5 px-3.5 text-xs text-slate-600 font-medium hidden lg:table-cell">
                                        {lead.status.includes('CRO') ? 'CRO Anjali' : 'Front Desk'}
                                    </td>
                                    <td className="py-2.5 px-3.5 text-[11px] text-slate-500 font-medium hidden md:table-cell">
                                        {lead.dateAdded.includes('Days') ? lead.dateAdded : 'Today'}
                                    </td>
                                    <td className="py-2.5 px-3.5">
                                        <div className="flex space-x-1.5">
                                            <button
                                                onClick={(e) => { e.stopPropagation(); setSelectedLeadId(lead.id); }}
                                                className="text-slate-400 hover:text-brand-primary hover:bg-slate-100 p-1.5 rounded-md transition-colors"
                                                title="View Details"
                                            >
                                                <ChevronRight size={14} />
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Detail Panel (Slide-over) - Full screen on mobile */}
            {selectedLead && (
                <div className="fixed inset-0 sm:absolute sm:inset-auto sm:right-0 sm:h-full w-full sm:w-[400px] lg:w-[500px] bg-brand-surface border-l border-brand-border shadow-2xl flex flex-col animate-slide-in-right z-30">
                    <div className="p-3 sm:p-4 lg:p-6 border-b border-brand-border flex justify-between items-start bg-brand-bg/50">
                        <div className="min-w-0 flex-1 pr-2">
                            <h2 className="text-base sm:text-lg lg:text-xl font-bold text-brand-textPrimary truncate">{selectedLead.name}</h2>
                            <p className="text-xs sm:text-sm text-brand-textSecondary mt-1 flex items-center"><Phone size={12} className="mr-1 flex-shrink-0" /> {selectedLead.phone}</p>
                        </div>
                            <button onClick={() => setSelectedLeadId(null)} className="text-brand-textSecondary hover:text-red-600 p-1.5 sm:p-2 rounded-full hover:bg-red-100 transition-colors flex-shrink-0">
                                <X size={18} />
                            </button>
                    </div>


                    {/* Content */}
                    <div className="flex-1 overflow-y-auto p-3 sm:p-4 lg:p-6 bg-brand-bg/30">
                        {activeTab === 'intake' && (
                            <div className="space-y-4 sm:space-y-6">
                                {/* Summary Box */}
                                <Card className="p-4">
                                    <h3 className="text-xs font-bold text-brand-textSecondary uppercase mb-4">Lead Summary</h3>
                                    <div className="grid grid-cols-2 gap-4 mb-4">
                                        <div>
                                            <p className="text-[10px] font-bold text-brand-textSecondary uppercase">Status</p>
                                            <span className={`inline-block mt-1 text-xs font-bold px-2 py-1 rounded uppercase tracking-wider border ${selectedLead.status === 'Stalling - Sent to CRO' ? 'bg-brand-error/10 text-brand-error border-brand-error/20' : 'bg-brand-bg text-brand-textSecondary border-brand-border'}`}>
                                                <span className="hidden sm:inline">{selectedLead.status}</span>
                                                <span className="sm:hidden">{selectedLead.status.split(' ')[0]}</span>
                                            </span>
                                        </div>
                                        <div>
                                            <p className="text-[10px] font-bold text-brand-textSecondary uppercase">Created By</p>
                                            <p className="text-sm font-bold text-brand-textPrimary mt-1">Front Desk</p>
                                        </div>
                                    </div>

                                    {!String(selectedLead.status || '').toLowerCase().startsWith('converted') && (
                                        <div className="pt-4 border-t border-brand-border flex flex-wrap gap-3">
                                            <Button
                                                variant="ghost"
                                                onClick={() => onUpdateLead({ ...selectedLead, status: 'Lost' })}
                                                className="text-brand-error hover:bg-brand-error/10 hover:text-brand-error"
                                                title="Mark as Lost"
                                            >
                                                <Ban size={14} className="mr-1" /><span className="hidden sm:inline">Drop</span>
                                            </Button>
                                            <Button
                                                variant={selectedLead.status === 'Stalling - Sent to CRO' ? 'primary' : 'outline'}
                                                onClick={() => onUpdateLead({ ...selectedLead, status: selectedLead.status === 'Stalling - Sent to CRO' ? 'Contacted' : 'Stalling - Sent to CRO' })}
                                                className="flex-1"
                                            >
                                                <span className="hidden sm:inline">{selectedLead.status === 'Stalling - Sent to CRO' ? 'Return to Front Desk' : 'Send to CRO'}</span>
                                                <span className="sm:hidden">{selectedLead.status === 'Stalling - Sent to CRO' ? 'Return' : 'CRO'}</span>
                                            </Button>
                                            <Button
                                                variant="primary"
                                                onClick={() => {
                                                    navigate('/dashboard/appointments', { state: { leadToAppointment: selectedLead } });
                                                }}
                                                className="flex-1"
                                            >
                                                <Calendar size={14} className="mr-1" /> <span className="hidden sm:inline">Appointment</span><span className="sm:hidden">Book</span>
                                            </Button>
                                        </div>
                                    )}
                                </Card>

                                <Card className="p-4">
                                    <div className="flex justify-between items-center mb-4">
                                        <h3 className="text-xs font-bold text-brand-textSecondary uppercase">Demographics & Clinical</h3>
                                        {String(selectedLead.status || '').toLowerCase().startsWith('converted') ? (
                                            <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">Converted</span>
                                        ) : !isEditing ? (
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => setIsEditing(true)}
                                            >
                                                Edit Details
                                            </Button>
                                        ) : (
                                            <div className="flex space-x-2">
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => setIsEditing(false)}
                                                >
                                                    Cancel
                                                </Button>
                                                <Button
                                                    variant="primary"
                                                    size="sm"
                                                    onClick={() => {
                                                        if (handleSaveChanges()) {
                                                            setIsEditing(false);
                                                        }
                                                    }}
                                                >
                                                    Save Changes
                                                </Button>
                                            </div>
                                        )}
                                    </div>
                                    <div className="space-y-3 sm:space-y-4">
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                                            <div>
                                                <label className="block text-xs font-bold text-brand-textSecondary mb-1">Full Name</label>
                                                {isEditing ? (
                                                    <Input
                                                        value={editFormData.name || ''}
                                                        onChange={(e) => handleInputChange('name', e.target.value)}
                                                    />
                                                ) : (
                                                    <p className="text-sm font-bold text-brand-textPrimary">{selectedLead.name}</p>
                                                )}
                                            </div>
                                            <div>
                                                <label className="block text-xs font-bold text-brand-textSecondary mb-1">Phone</label>
                                                {isEditing ? (
                                                    <Input
                                                        value={editFormData.phone || ''}
                                                        onChange={(e) => handleInputChange('phone', e.target.value)}
                                                    />
                                                ) : (
                                                    <p className="text-sm font-bold text-brand-textPrimary">{selectedLead.phone}</p>
                                                )}
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                                            <div>
                                                <label className="block text-[10px] sm:text-xs font-bold text-brand-textSecondary mb-1">Alt Phone</label>
                                                {isEditing ? (
                                                    <input
                                                        value={editFormData.alternativePhoneNumber || ''}
                                                        onChange={(e) => handleInputChange('alternativePhoneNumber', e.target.value)}
                                                        className="w-full bg-brand-bg border border-brand-border rounded-lg px-2 sm:px-3 py-1.5 sm:py-2 text-xs sm:text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-colors"
                                                    />
                                                ) : (
                                                    <p className="text-xs sm:text-sm font-bold text-brand-textPrimary">{selectedLead.alternativePhoneNumber || 'N/A'}</p>
                                                )}
                                            </div>
                                            <div>
                                                <label className="block text-[10px] sm:text-xs font-bold text-brand-textSecondary mb-1">Location</label>
                                                {isEditing ? (
                                                    <input
                                                        value={editFormData.location || ''}
                                                        onChange={(e) => handleInputChange('location', e.target.value)}
                                                        className="w-full bg-brand-bg border border-brand-border rounded-lg px-2 sm:px-3 py-1.5 sm:py-2 text-xs sm:text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-colors"
                                                    />
                                                ) : (
                                                    <p className="text-xs sm:text-sm font-bold text-brand-textPrimary">{selectedLead.location || 'N/A'}</p>
                                                )}
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-2 gap-3 sm:gap-4">
                                            <div>
                                                <label className="block text-xs font-bold text-brand-textSecondary mb-1">Age</label>
                                                {isEditing ? (
                                                    <input
                                                        value={editFormData.age || ''}
                                                        onChange={(e) => handleInputChange('age', e.target.value)}
                                                        placeholder="N/A"
                                                        className="w-full bg-brand-bg border border-brand-border rounded-lg px-3 py-2 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-colors"
                                                    />
                                                ) : (
                                                    <p className="text-sm font-bold text-brand-textPrimary">{selectedLead.age || 'N/A'}</p>
                                                )}
                                            </div>
                                            <div>
                                                <label className="block text-xs font-bold text-brand-textSecondary mb-1">Gender</label>
                                                {isEditing ? (
                                                    <select
                                                        value={editFormData.gender || 'Female'}
                                                        onChange={(e) => handleInputChange('gender', e.target.value)}
                                                        className="w-full bg-brand-bg border border-brand-border rounded-lg px-3 py-2 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-colors"
                                                    >
                                                        <option value="Female">Female</option>
                                                        <option value="Male">Male</option>
                                                        <option value="Other">Other</option>
                                                    </select>
                                                ) : (
                                                    <p className="text-sm font-bold text-brand-textPrimary">{selectedLead.gender || 'Female'}</p>
                                                )}
                                            </div>
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold text-brand-textSecondary mb-1">Presenting Problem</label>
                                            {isEditing ? (
                                                <textarea
                                                    value={editFormData.problem || ''}
                                                    onChange={(e) => handleInputChange('problem', e.target.value)}
                                                    placeholder="No details logged..."
                                                    className="w-full bg-brand-bg border border-brand-border rounded-lg px-3 py-2 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-colors h-16 resize-none"
                                                />
                                            ) : (
                                                <p className="text-sm font-medium text-brand-textPrimary bg-brand-bg/50 p-2 rounded-lg border border-brand-border/50">{selectedLead.problem || 'No details logged.'}</p>
                                            )}
                                        </div>
                                        <div className="grid grid-cols-2 gap-4">
                                            <div>
                                                <label className="block text-xs font-bold text-brand-textSecondary mb-1">Camp Doctor</label>
                                                {isEditing ? (
                                                    <select
                                                        value={editFormData.treatmentDoctor || ''}
                                                        onChange={(e) => {
                                                            const selected = doctors.find(d => d.name === e.target.value);
                                                            handleInputChange('treatmentDoctor', e.target.value);
                                                            if (selected) {
                                                                handleInputChange('treatmentSuggested', selected.specialization || selected.speciality);
                                                            }
                                                        }}
                                                        className="w-full bg-brand-bg border border-brand-border rounded-lg px-3 py-2 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-colors"
                                                    >
                                                        <option value="">Select Doctor</option>
                                                        {doctors.map(doc => (
                                                            <option key={doc.id} value={doc.name}>{doc.name}</option>
                                                        ))}
                                                    </select>
                                                ) : (
                                                    <p className="text-sm font-bold text-brand-textPrimary">{selectedLead.treatmentDoctor || 'N/A'}</p>
                                                )}
                                            </div>
                                            <div>
                                                <label className="block text-xs font-bold text-brand-textSecondary mb-1">Suggested Tx</label>
                                                {isEditing ? (
                                                    <input
                                                        value={editFormData.treatmentSuggested || ''}
                                                        onChange={(e) => handleInputChange('treatmentSuggested', e.target.value)}
                                                        placeholder="N/A"
                                                        className="w-full bg-brand-bg border border-brand-border rounded-lg px-3 py-2 text-sm text-brand-textPrimary outline-none focus:border-brand-primary transition-colors"
                                                    />
                                                ) : (
                                                    <p className="text-sm font-bold text-brand-textPrimary">{selectedLead.treatmentSuggested || 'N/A'}</p>
                                                )}
                                            </div>
                                        </div>

                                        {/* Progressive Patient Intake Details (stored in extra_details, keeps notes clean) */}
                                        <div className="pt-3 mt-2 border-t border-brand-border/60 space-y-3">
                                            <p className="text-[11px] font-bold text-brand-textSecondary uppercase tracking-wider">Saved Patient Intake Details (Pre-Conversion)</p>
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                <div>
                                                    <label className="block text-xs font-bold text-brand-textSecondary mb-1">Aadhaar (12 digits)</label>
                                                    {isEditing ? (
                                                        <input
                                                            maxLength={12}
                                                            value={editFormData.extra_details?.aadhar || ''}
                                                            onChange={(e) => handleExtraDetailChange('aadhar', e.target.value)}
                                                            placeholder="12-digit Aadhaar"
                                                            className="w-full bg-brand-bg border border-brand-border rounded-lg px-3 py-2 text-sm text-brand-textPrimary outline-none focus:border-brand-primary"
                                                        />
                                                    ) : (
                                                        <p className="text-sm font-bold text-brand-textPrimary">{selectedLead.extra_details?.aadhar || 'N/A'}</p>
                                                    )}
                                                </div>
                                                <div>
                                                    <label className="block text-xs font-bold text-brand-textSecondary mb-1">Email</label>
                                                    {isEditing ? (
                                                        <input
                                                            type="email"
                                                            value={editFormData.extra_details?.email || ''}
                                                            onChange={(e) => handleExtraDetailChange('email', e.target.value)}
                                                            placeholder="name@example.com"
                                                            className="w-full bg-brand-bg border border-brand-border rounded-lg px-3 py-2 text-sm text-brand-textPrimary outline-none focus:border-brand-primary"
                                                        />
                                                    ) : (
                                                        <p className="text-sm font-bold text-brand-textPrimary">{selectedLead.extra_details?.email || 'N/A'}</p>
                                                    )}
                                                </div>
                                                <div>
                                                    <label className="block text-xs font-bold text-brand-textSecondary mb-1">DOB</label>
                                                    {isEditing ? (
                                                        <input
                                                            type="date"
                                                            value={editFormData.extra_details?.dob || ''}
                                                            onChange={(e) => handleExtraDetailChange('dob', e.target.value)}
                                                            className="w-full bg-brand-bg border border-brand-border rounded-lg px-3 py-2 text-sm text-brand-textPrimary outline-none focus:border-brand-primary"
                                                        />
                                                    ) : (
                                                        <p className="text-sm font-bold text-brand-textPrimary">{selectedLead.extra_details?.dob || 'N/A'}</p>
                                                    )}
                                                </div>
                                                <div>
                                                    <label className="block text-xs font-bold text-brand-textSecondary mb-1">Blood Group</label>
                                                    {isEditing ? (
                                                        <select
                                                            value={editFormData.extra_details?.blood_group || ''}
                                                            onChange={(e) => handleExtraDetailChange('blood_group', e.target.value)}
                                                            className="w-full bg-brand-bg border border-brand-border rounded-lg px-3 py-2 text-sm text-brand-textPrimary outline-none focus:border-brand-primary"
                                                        >
                                                            <option value="">Select</option>
                                                            {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map(b => (
                                                                <option key={b} value={b}>{b}</option>
                                                            ))}
                                                        </select>
                                                    ) : (
                                                        <p className="text-sm font-bold text-brand-textPrimary">{selectedLead.extra_details?.blood_group || 'N/A'}</p>
                                                    )}
                                                </div>
                                                <div>
                                                    <label className="block text-xs font-bold text-brand-textSecondary mb-1">Marital Status</label>
                                                    {isEditing ? (
                                                        <select
                                                            value={editFormData.extra_details?.marital_status || ''}
                                                            onChange={(e) => handleExtraDetailChange('marital_status', e.target.value)}
                                                            className="w-full bg-brand-bg border border-brand-border rounded-lg px-3 py-2 text-sm text-brand-textPrimary outline-none focus:border-brand-primary"
                                                        >
                                                            <option value="">Select</option>
                                                            <option value="Married">Married</option>
                                                            <option value="Single">Single</option>
                                                            <option value="Divorced">Divorced</option>
                                                            <option value="Widowed">Widowed</option>
                                                            <option value="Other">Other</option>
                                                        </select>
                                                    ) : (
                                                        <p className="text-sm font-bold text-brand-textPrimary">{selectedLead.extra_details?.marital_status || 'N/A'}</p>
                                                    )}
                                                </div>
                                                <div>
                                                    <label className="block text-xs font-bold text-brand-textSecondary mb-1">Kin Contact (10 digits)</label>
                                                    {isEditing ? (
                                                        <input
                                                            maxLength={10}
                                                            value={editFormData.extra_details?.emergency_contact_phone || ''}
                                                            onChange={(e) => handleExtraDetailChange('emergency_contact_phone', e.target.value)}
                                                            placeholder="10-digit Kin Contact"
                                                            className="w-full bg-brand-bg border border-brand-border rounded-lg px-3 py-2 text-sm text-brand-textPrimary outline-none focus:border-brand-primary"
                                                        />
                                                    ) : (
                                                        <p className="text-sm font-bold text-brand-textPrimary">{selectedLead.extra_details?.emergency_contact_phone || 'N/A'}</p>
                                                    )}
                                                </div>
                                                <div>
                                                    <label className="block text-xs font-bold text-brand-textSecondary mb-1">Guardian / Kin Name</label>
                                                    {isEditing ? (
                                                        <input
                                                            value={editFormData.guardian_name || ''}
                                                            onChange={(e) => handleInputChange('guardian_name', e.target.value)}
                                                            placeholder="Kin Name"
                                                            className="w-full bg-brand-bg border border-brand-border rounded-lg px-3 py-2 text-sm text-brand-textPrimary outline-none focus:border-brand-primary"
                                                        />
                                                    ) : (
                                                        <p className="text-sm font-bold text-brand-textPrimary">{selectedLead.guardian_name || 'N/A'}</p>
                                                    )}
                                                </div>
                                                <div>
                                                    <label className="block text-xs font-bold text-brand-textSecondary mb-1">Street / Address</label>
                                                    {isEditing ? (
                                                        <input
                                                            value={editFormData.extra_details?.street || ''}
                                                            onChange={(e) => handleExtraDetailChange('street', e.target.value)}
                                                            placeholder="Street / Address"
                                                            className="w-full bg-brand-bg border border-brand-border rounded-lg px-3 py-2 text-sm text-brand-textPrimary outline-none focus:border-brand-primary"
                                                        />
                                                    ) : (
                                                        <p className="text-sm font-bold text-brand-textPrimary">{selectedLead.extra_details?.street || 'N/A'}</p>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </Card>
                            </div>
                        )}


                    </div>

                    {/* Footer Actions (General) */}
                    <div className="p-6 border-t border-brand-border bg-brand-bg">
                        {String(selectedLead.status || '').toLowerCase().startsWith('converted') ? (
                            <div className="w-full py-2.5 px-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-sm flex items-center justify-center">
                                <CheckCircle2 size={18} className="mr-2" /> Already Converted to Patient
                            </div>
                        ) : (
                            <Button
                                variant="primary"
                                onClick={() => handleConvert(selectedLead)}
                                className="w-full"
                            >
                                <CheckCircle2 size={18} className="mr-2" /> Finalize Conversion & Create Patient File
                            </Button>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};


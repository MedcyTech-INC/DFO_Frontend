export interface ParsedPatientRow {
  row: number;
  uhid?: string;
  name: string;
  gender?: string;
  mobile: string;
  email?: string;
  dob?: string;
  age?: number;
  marital_status?: string;
  blood_group?: string;
  aadhar?: string;
  house?: string;
  street?: string;
  area?: string;
  city?: string;
  district?: string;
  state?: string;
  postal_code?: string;
  registration_date?: string;
  status?: string;
  referral_doctor?: string;
  treatment_doctor?: string;
  extra_details: Record<string, any>;
}

export interface CsvRowFailure {
  row: number;
  patientId: string;
  name: string;
  phone: string;
  reason: string;
  rawCells?: string[];
}

export interface ParsePatientCsvResult {
  validRows: ParsedPatientRow[];
  failures: CsvRowFailure[];
  totalInputRows: number;
  detectedFormat: 'header-mapped' | 'legacy-positional';
  rawHeaders: string[];
  rawCellsByRow: Record<number, string[]>;
  headerError?: string;
}

interface RawCsvRecord {
  rowNumber: number;
  cells: string[];
}

const LEGACY_POSITIONAL_KEYS = [
  'uhid',
  'name',
  'gender',
  'mobile',
  'email',
  'dob',
  'age',
  'marital_status',
  'blood_group',
  'aadhar',
  'house',
  'street',
  'area',
  'city',
  'district',
  'state',
  'postal_code',
  'registration_date',
  'status',
] as const;

const HEADER_ALIASES: Record<string, string> = {
  patientid: 'uhid',
  'patient id': 'uhid',
  uhid: 'uhid',
  name: 'name',
  'patient name': 'name',
  'full name': 'name',
  fullname: 'name',
  'gender/age': 'genderAge',
  'gender / age': 'genderAge',
  gender: 'gender',
  sex: 'gender',
  age: 'age',
  years: 'age',
  phone: 'mobile',
  mobile: 'mobile',
  'phone number': 'mobile',
  'mobile number': 'mobile',
  contact: 'mobile',
  'contact number': 'mobile',
  email: 'email',
  'email id': 'email',
  dob: 'dob',
  'date of birth': 'dob',
  'birth date': 'dob',
  'marital status': 'marital_status',
  marital_status: 'marital_status',
  'blood group': 'blood_group',
  blood_group: 'blood_group',
  aadhar: 'aadhar',
  aadhaar: 'aadhar',
  house: 'house',
  street: 'street',
  address: 'street',
  area: 'area',
  locality: 'area',
  city: 'city',
  district: 'district',
  state: 'state',
  'postal code': 'postal_code',
  postal_code: 'postal_code',
  zip: 'postal_code',
  'zip code': 'postal_code',
  'pin code': 'postal_code',
  pincode: 'postal_code',
  'reg.at': 'registration_date',
  'reg at': 'registration_date',
  'reg. date': 'registration_date',
  'reg date': 'registration_date',
  'registration date': 'registration_date',
  registration_date: 'registration_date',
  status: 'status',
  'treatment doctor': 'treatment_doctor',
  treatment_doctor: 'treatment_doctor',
  doctor: 'treatment_doctor',
  'referred details': 'referral_doctor',
  referred_details: 'referral_doctor',
  'referral doctor': 'referral_doctor',
  referral_doctor: 'referral_doctor',
  surrogate: 'surrogate',
  nationality: 'nationality',
  education: 'education',
  'referred type': 'referred_type',
  referred_type: 'referred_type',
  'marketing person': 'marketing_person',
  marketing_person: 'marketing_person',
  'reason of visit': 'reason_of_visit',
  reason_of_visit: 'reason_of_visit',
  'visit reason': 'reason_of_visit',
  visit_reason: 'reason_of_visit',
  'reg.by': 'reg_by',
  'reg by': 'reg_by',
  reg_by: 'reg_by',
};

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

/**
 * RFC-4180 compliant CSV parser supporting quoted commas, quoted newlines, escaped quotes, and blank cells.
 */
export function parseCsvRecords(rawText: string): RawCsvRecord[] {
  const text = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
  const records: RawCsvRecord[] = [];
  let currentCells: string[] = [];
  let currentField = '';
  let inQuotes = false;
  let recordRowNumber = 1;

  const pushRecord = () => {
    currentCells.push(currentField);
    const hasNonEmptyCell = currentCells.some((c) => c.trim() !== '');
    if (hasNonEmptyCell) {
      records.push({
        rowNumber: recordRowNumber,
        cells: currentCells.map((c) => c.trim()),
      });
    }
    recordRowNumber++;
    currentCells = [];
    currentField = '';
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < text.length && text[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"' && currentField === '') {
      inQuotes = true;
    } else if (ch === ',') {
      currentCells.push(currentField);
      currentField = '';
    } else if (ch === '\r') {
      if (i + 1 < text.length && text[i + 1] === '\n') {
        i++;
      }
      pushRecord();
    } else if (ch === '\n') {
      pushRecord();
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentCells.length > 0) {
    pushRecord();
  }

  return records;
}

function normalizeHeaderName(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ');
}

function cleanText(val: string | undefined): string {
  return (val ?? '').trim().replace(/\s+/g, ' ');
}

function normalizePhone(raw: string): { valid: boolean; formatted: string } {
  const stripped = raw.replace(/[\s\-()]/g, '').trim();
  const normalized = /^0[6-9]\d{9}$/.test(stripped) ? stripped.slice(1) : stripped;
  return {
    valid: /^\+?[1-9]\d{9,14}$/.test(normalized),
    formatted: normalized,
  };
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

function formatIsoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseDateValue(raw: string, fieldLabel: string): { date?: string; error?: string } {
  const s = cleanText(raw);
  if (!s) return {};

  // YYYY-MM-DD or YYYY/MM/DD (with optional time)
  const ymd = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
  if (ymd) {
    const y = parseInt(ymd[1], 10);
    const m = parseInt(ymd[2], 10);
    const d = parseInt(ymd[3], 10);
    if (!isValidCalendarDate(y, m, d)) {
      return { error: `Invalid ${fieldLabel} calendar date "${s}"` };
    }
    return { date: formatIsoDate(y, m, d) };
  }

  // DD-MM-YYYY or DD/MM/YYYY (with optional time)
  const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[T\s].*)?$/);
  if (dmy) {
    const d = parseInt(dmy[1], 10);
    const m = parseInt(dmy[2], 10);
    const y = parseInt(dmy[3], 10);
    if (!isValidCalendarDate(y, m, d)) {
      return { error: `Invalid ${fieldLabel} date "${s}" (expected DD/MM/YYYY or YYYY-MM-DD)` };
    }
    return { date: formatIsoDate(y, m, d) };
  }

  // DD-MMM-YYYY or DD MMM YYYY (e.g., 09-Dec-2026)
  const dMonY = s.match(/^(\d{1,2})[-\s]([A-Za-z]{3,9})[-\s](\d{4})(?:\s.*)?$/);
  if (dMonY) {
    const d = parseInt(dMonY[1], 10);
    const monKey = dMonY[2].slice(0, 3).toLowerCase();
    const m = MONTHS[monKey];
    const y = parseInt(dMonY[3], 10);
    if (!m || !isValidCalendarDate(y, m, d)) {
      return { error: `Invalid ${fieldLabel} date "${s}"` };
    }
    return { date: formatIsoDate(y, m, d) };
  }

  return { error: `Unrecognized ${fieldLabel} date format "${s}"` };
}

function parseGenderValue(raw: string): string | undefined {
  const lower = cleanText(raw).toLowerCase();
  if (!lower) return undefined;
  if (['f', 'female', 'woman', 'w'].includes(lower)) return 'Female';
  if (['m', 'male', 'man'].includes(lower)) return 'Male';
  if (['o', 'other'].includes(lower)) return 'Other';
  return undefined;
}

function parseGenderAge(raw: string): { gender?: string; age?: number; error?: string } {
  const s = cleanText(raw);
  if (!s) return {};

  const tokens = s
    .replace(/[()]/g, ' ')
    .split(/[/\-|,\s]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  let gender: string | undefined;
  let age: number | undefined;
  let unparsedTokens = 0;

  for (const tok of tokens) {
    const g = parseGenderValue(tok);
    if (g && !gender) {
      gender = g;
      continue;
    }

    const ageMatch = tok.match(/^(\d{1,3})(?:y|yr|yrs|years?)?$/i);
    if (ageMatch && age === undefined) {
      const parsed = parseInt(ageMatch[1], 10);
      if (parsed < 0 || parsed > 120) {
        return { error: `Age out of range (0-120) in Gender/Age "${s}"` };
      }
      age = parsed;
      continue;
    }

    if (/^(y|yr|yrs|years?)$/i.test(tok)) {
      continue;
    }

    unparsedTokens++;
  }

  if (unparsedTokens > 0 || (!gender && age === undefined)) {
    return { error: `Cannot safely parse Gender/Age "${s}"` };
  }

  return { gender, age };
}

const LEGACY_EXPORT_HEADERS = [
  'UHID',
  'Name',
  'Gender',
  'Mobile',
  'Email',
  'DOB',
  'Age',
  'Marital Status',
  'Blood Group',
  'Aadhar',
  'House',
  'Street',
  'Area',
  'City',
  'District',
  'State',
  'Postal Code',
  'Reg. Date',
  'Status',
] as const;

function getLast10DigitsOrFull(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : phone;
}

export function parsePatientCsv(rawText: string): ParsePatientCsvResult {
  const records = parseCsvRecords(rawText);
  if (records.length === 0) {
    return {
      validRows: [],
      failures: [],
      totalInputRows: 0,
      detectedFormat: 'header-mapped',
      rawHeaders: [],
      rawCellsByRow: {},
      headerError: 'CSV file is empty.',
    };
  }

  const firstCells = records[0].cells;
  const columnIndexMap: Record<string, number> = {};
  const excludedRawIndices = new Set<number>();
  let hasPatientIdHeader = false;
  let recognizedCount = 0;

  firstCells.forEach((cell, idx) => {
    const normalized = normalizeHeaderName(cell);
    if (normalized === 'rejection reason' || normalized === 'rejection_reason') {
      excludedRawIndices.add(idx);
      return;
    }
    const mappedKey = HEADER_ALIASES[normalized];
    if (mappedKey) {
      recognizedCount++;
      if (normalized === 'patientid' || normalized === 'patient id') {
        hasPatientIdHeader = true;
      }
      if (columnIndexMap[mappedKey] === undefined) {
        columnIndexMap[mappedKey] = idx;
      }
    }
  });

  // Fallback for headerless legacy 19-column CSVs only when row 1 is clearly not a header row
  const useLegacyPositional =
    recognizedCount < 2 &&
    firstCells.length >= 4 &&
    !firstCells.some((c) => ['uhid', 'patientid', 'patient id', 'name', 'mobile', 'phone'].includes(normalizeHeaderName(c)));

  const rawHeaders: string[] = useLegacyPositional
    ? [...LEGACY_EXPORT_HEADERS]
    : firstCells.filter((_, idx) => !excludedRawIndices.has(idx));

  if (!useLegacyPositional) {
    if (columnIndexMap.name === undefined || columnIndexMap.mobile === undefined) {
      return {
        validRows: [],
        failures: [],
        totalInputRows: Math.max(0, records.length - 1),
        detectedFormat: 'header-mapped',
        rawHeaders,
        rawCellsByRow: {},
        headerError: 'Missing required CSV headers: "Name" and "Phone" (or "Mobile").',
      };
    }
  }

  const dataRecords = useLegacyPositional ? records : records.slice(1);
  const rawCellsByRow: Record<number, string[]> = {};
  const uhidRecordRows = new Map<string, number[]>();
  const rowCandidates: Array<{
    rowNumber: number;
    rawUhid: string;
    name: string;
    rawPhone: string;
    rowErrors: string[];
    parsedRow?: ParsedPatientRow;
    rawCells: string[];
  }> = [];

  const getCell = (cells: string[], key: string): string => {
    if (useLegacyPositional) {
      const idx = (LEGACY_POSITIONAL_KEYS as readonly string[]).indexOf(key);
      return idx !== -1 && idx < cells.length ? cells[idx] : '';
    }
    const idx = columnIndexMap[key];
    return idx !== undefined && idx < cells.length ? cells[idx] : '';
  };

  for (const record of dataRecords) {
    const { rowNumber, cells } = record;
    const filteredRaw = useLegacyPositional
      ? [...cells]
      : cells.filter((_, idx) => !excludedRawIndices.has(idx));
    const rowRawCells = Array.from(
      { length: Math.max(rawHeaders.length, filteredRaw.length) },
      (_, idx) => filteredRaw[idx] ?? '',
    );
    rawCellsByRow[rowNumber] = rowRawCells;

    const rawUhid = cleanText(getCell(cells, 'uhid'));
    if (rawUhid) {
      const list = uhidRecordRows.get(rawUhid) || [];
      list.push(rowNumber);
      uhidRecordRows.set(rawUhid, list);
    }

    const name = cleanText(getCell(cells, 'name'));
    const rawPhone = cleanText(getCell(cells, 'mobile'));
    const rawGenderAge = cleanText(getCell(cells, 'genderAge'));
    const rawGender = cleanText(getCell(cells, 'gender'));
    const rawAge = cleanText(getCell(cells, 'age'));
    const email = cleanText(getCell(cells, 'email'));
    const rawDob = cleanText(getCell(cells, 'dob'));
    const maritalStatus = cleanText(getCell(cells, 'marital_status'));
    const bloodGroup = cleanText(getCell(cells, 'blood_group'));
    const aadhar = cleanText(getCell(cells, 'aadhar'));
    const house = cleanText(getCell(cells, 'house'));
    const street = cleanText(getCell(cells, 'street'));
    const area = cleanText(getCell(cells, 'area'));
    const city = cleanText(getCell(cells, 'city'));
    const district = cleanText(getCell(cells, 'district'));
    const state = cleanText(getCell(cells, 'state'));
    const postalCode = cleanText(getCell(cells, 'postal_code'));
    const rawRegDate = cleanText(getCell(cells, 'registration_date'));
    const rawStatus = cleanText(getCell(cells, 'status'));
    const treatmentDoctor = cleanText(getCell(cells, 'treatment_doctor'));
    const referralDoctor = cleanText(getCell(cells, 'referral_doctor'));
    const surrogate = cleanText(getCell(cells, 'surrogate'));
    const nationality = cleanText(getCell(cells, 'nationality'));
    const education = cleanText(getCell(cells, 'education'));
    const referredType = cleanText(getCell(cells, 'referred_type'));
    const marketingPerson = cleanText(getCell(cells, 'marketing_person'));
    const reasonOfVisit = cleanText(getCell(cells, 'reason_of_visit'));
    const regBy = cleanText(getCell(cells, 'reg_by'));

    const rowErrors: string[] = [];

    if (hasPatientIdHeader && !rawUhid) {
      rowErrors.push('Missing PatientId');
    }
    if (!name) {
      rowErrors.push('Missing Name');
    }

    const phone = normalizePhone(rawPhone);
    if (!rawPhone) {
      rowErrors.push('Missing Phone/Mobile');
    } else if (!phone.valid) {
      rowErrors.push(`Invalid Phone/Mobile format "${rawPhone}"`);
    }

    let gender: string | undefined;
    let age: number | undefined;
    if (rawGenderAge) {
      const parsedGA = parseGenderAge(rawGenderAge);
      if (parsedGA.error) {
        rowErrors.push(parsedGA.error);
      } else {
        gender = parsedGA.gender;
        age = parsedGA.age;
      }
    } else {
      if (rawGender) {
        const g = parseGenderValue(rawGender);
        if (!g) {
          rowErrors.push(`Unrecognized Gender value "${rawGender}"`);
        } else {
          gender = g;
        }
      }
      if (rawAge) {
        if (!/^\d{1,3}$/.test(rawAge)) {
          rowErrors.push(`Invalid non-numeric Age "${rawAge}"`);
        } else {
          const parsedAge = parseInt(rawAge, 10);
          if (parsedAge < 0 || parsedAge > 120) {
            rowErrors.push(`Age out of range (0-120): "${rawAge}"`);
          } else {
            age = parsedAge;
          }
        }
      }
    }

    const regParsed = parseDateValue(rawRegDate, 'Reg.At/Reg. Date');
    if (regParsed.error) {
      rowErrors.push(regParsed.error);
    }

    const dobParsed = parseDateValue(rawDob, 'DOB');
    if (dobParsed.error) {
      rowErrors.push(dobParsed.error);
    }

    let parsedRow: ParsedPatientRow | undefined;
    if (rowErrors.length === 0) {
      const hasSpartaFields =
        hasPatientIdHeader ||
        !!rawGenderAge ||
        !!surrogate ||
        !!nationality ||
        !!education ||
        !!referredType ||
        !!marketingPerson ||
        !!reasonOfVisit ||
        !!regBy ||
        !!treatmentDoctor;

      const extra_details: Record<string, any> = hasSpartaFields
        ? {
            source: 'sparta',
            sparta: {
              patient_id: rawUhid || null,
              gender_age_raw: rawGenderAge || null,
              surrogate: surrogate || null,
              nationality: nationality || null,
              treatment_doctor: treatmentDoctor || null,
              education: education || null,
              referred_type: referredType || null,
              referred_details: referralDoctor || null,
              marketing_person: marketingPerson || null,
              reason_of_visit: reasonOfVisit || null,
              reg_at_raw: rawRegDate || null,
              reg_by: regBy || null,
              status_raw: rawStatus || null,
            },
          }
        : {};

      parsedRow = {
        row: rowNumber,
        uhid: rawUhid || undefined,
        name,
        gender: gender ?? (useLegacyPositional ? 'Female' : undefined),
        mobile: phone.formatted,
        email: email || undefined,
        dob: dobParsed.date,
        age,
        marital_status: maritalStatus || (useLegacyPositional ? 'Married' : undefined),
        blood_group: bloodGroup || undefined,
        aadhar: aadhar || undefined,
        house: house || undefined,
        street: street || undefined,
        area: area || undefined,
        city: city || undefined,
        district: district || undefined,
        state: state || undefined,
        postal_code: postalCode || undefined,
        registration_date: regParsed.date,
        status: rawStatus || 'Active',
        referral_doctor: referralDoctor || undefined,
        treatment_doctor: treatmentDoctor || undefined,
        extra_details,
      };
    }

    rowCandidates.push({
      rowNumber,
      rawUhid,
      name,
      rawPhone,
      rowErrors,
      parsedRow,
      rawCells: rowRawCells,
    });
  }

  // Whole-file pass: reject ALL rows sharing any duplicate PatientId, then check same (Name + Phone) across distinct PatientIds
  const failures: CsvRowFailure[] = [];
  const afterUhidCheck: ParsedPatientRow[] = [];

  for (const cand of rowCandidates) {
    const dupRows = cand.rawUhid ? uhidRecordRows.get(cand.rawUhid) : undefined;
    const dupReason =
      dupRows && dupRows.length > 1
        ? `Duplicate PatientId "${cand.rawUhid}" appears ${dupRows.length} times in CSV (rows ${dupRows.join(', ')}) — all matching rows rejected; keep or fix only one`
        : undefined;

    if (dupReason || cand.rowErrors.length > 0 || !cand.parsedRow) {
      const reasons = dupReason ? [dupReason, ...cand.rowErrors] : cand.rowErrors;
      failures.push({
        row: cand.rowNumber,
        patientId: cand.rawUhid,
        name: cand.name,
        phone: cand.rawPhone,
        reason: reasons.join('; '),
        rawCells: cand.rawCells,
      });
      continue;
    }

    afterUhidCheck.push(cand.parsedRow);
  }

  // Group remaining rows with explicit PatientIds by (last10_phone + lowercase_name)
  const personGroups = new Map<string, ParsedPatientRow[]>();
  for (const row of afterUhidCheck) {
    if (!row.uhid) continue;
    const key = `${getLast10DigitsOrFull(row.mobile)}|${row.name.toLowerCase()}`;
    const grp = personGroups.get(key) || [];
    grp.push(row);
    personGroups.set(key, grp);
  }

  const validRows: ParsedPatientRow[] = [];
  for (const row of afterUhidCheck) {
    if (row.uhid) {
      const key = `${getLast10DigitsOrFull(row.mobile)}|${row.name.toLowerCase()}`;
      const grp = personGroups.get(key);
      if (grp && grp.length > 1) {
        const uhids = grp.map((g) => g.uhid).join(', ');
        const rowNums = grp.map((g) => g.row).join(', ');
        failures.push({
          row: row.row,
          patientId: row.uhid,
          name: row.name,
          phone: row.mobile,
          reason: `Possible duplicate person "${row.name}" with phone "${row.mobile}" under multiple PatientIds (${uhids}) on rows ${rowNums} — all matching rows rejected`,
          rawCells: rawCellsByRow[row.row],
        });
        continue;
      }
    }
    validRows.push(row);
  }

  failures.sort((a, b) => a.row - b.row);

  return {
    validRows,
    failures,
    totalInputRows: dataRecords.length,
    detectedFormat: useLegacyPositional ? 'legacy-positional' : 'header-mapped',
    rawHeaders,
    rawCellsByRow,
  };
}

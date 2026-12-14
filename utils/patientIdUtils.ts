/**
 * Extracts the original external Patient ID preserved on imported patient records.
 * Checks `extra_details.external_patient_id` first, then `extra_details.sparta.patient_id`.
 */
export function getOriginalPatientId(record: any): string | null {
  if (!record || typeof record !== 'object') return null;

  const extra = record.extra_details ?? record.extraDetails;
  const fromExtra =
    extra && typeof extra === 'object'
      ? extra.external_patient_id ?? extra.sparta?.patient_id
      : undefined;

  const candidate =
    fromExtra ?? record.external_patient_id ?? record.originalPatientId;

  if (candidate === undefined || candidate === null) return null;
  const normalized = String(candidate).trim();
  return normalized.length > 0 ? normalized : null;
}

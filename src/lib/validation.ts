export const FIELD_LIMITS = {
  ID_MAX: 128,
  NAME_MAX: 120,
  EMAIL_MAX: 160,
  TITLE_MAX: 160,
  SHORT_MAX: 80,
  CODE_MAX: 32,
  PHONE_MAX: 40,
  DATE_MAX: 20,
  TEXT_MAX: 1200,
  NOTICE_MAX: 2500,
  MATERIAL_PREVIEW_MAX: 12000,
  URL_MAX: 500,
  ASSIGNED_CLASSES_MAX: 20,
  ASSIGNED_SUBJECTS_MAX: 30,
  MCQS_MAX: 50,
  SHORT_Q_MAX: 30,
  LONG_Q_MAX: 20,
} as const;

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function clampStr(value: string | undefined | null, maxLen: number): string {
  return (value ?? '').trim().slice(0, maxLen);
}

export function sanitizeId(value: string): string {
  const cleaned = value.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, FIELD_LIMITS.ID_MAX);
  return cleaned || `id_${Date.now()}`;
}

export function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return sanitizeId(`${prefix}_${Date.now()}_${rand}`);
}

export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function computePercentage(obtained: number, total: number): number {
  if (!total || total <= 0) return 0;
  const pct = (obtained / total) * 100;
  return Math.max(0, Math.min(100, Math.round(pct * 10) / 10));
}

export function computeGrade(percentage: number): { grade: string; remark: string } {
  if (percentage >= 90) return { grade: 'A+', remark: 'Outstanding performance' };
  if (percentage >= 80) return { grade: 'A', remark: 'Excellent mastery' };
  if (percentage >= 70) return { grade: 'B', remark: 'Very good progress' };
  if (percentage >= 60) return { grade: 'C', remark: 'Satisfactory understanding' };
  if (percentage >= 50) return { grade: 'D', remark: 'Needs consistent practice' };
  return { grade: 'F', remark: 'Requires remedial support' };
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function currentMonthIso(): string {
  return new Date().toISOString().slice(0, 7);
}

import { INITIAL_FUND_TITLE, INITIAL_MEMBERS } from '../data/initialMembers';
import type { AppData, DonationRecord, ImportMode, Member } from '../types/donation';

const STORAGE_KEY = 'cpdmsh_donation_tracker_v1';

export function createDefaultAppData(): AppData {
  return {
    version: 1,
    fundTitle: INITIAL_FUND_TITLE,
    members: INITIAL_MEMBERS.map((m) => ({ ...m })),
    records: [],
    updatedAt: new Date().toISOString(),
  };
}

export function loadAppData(): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = createDefaultAppData();
      saveAppData(initial);
      return initial;
    }
    const parsed = JSON.parse(raw) as Partial<AppData>;
    if (!Array.isArray(parsed.members) || !Array.isArray(parsed.records)) {
      return createDefaultAppData();
    }
    return {
      version: typeof parsed.version === 'number' ? parsed.version : 1,
      fundTitle: typeof parsed.fundTitle === 'string' && parsed.fundTitle.trim()
        ? parsed.fundTitle
        : INITIAL_FUND_TITLE,
      members: parsed.members,
      records: parsed.records,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
    };
  } catch {
    return createDefaultAppData();
  }
}

export function saveAppData(data: AppData): void {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...data,
        updatedAt: new Date().toISOString(),
      })
    );
  } catch (err) {
    console.error('Failed to save data to localStorage:', err);
  }
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('th-TH', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatThaiDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('th-TH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function formatThaiDateOnly(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('th-TH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export function toLocalDateTimeInputValue(iso?: string): string {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) return toLocalDateTimeInputValue();
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

export function exportToJson(data: AppData): void {
  const payload = JSON.stringify(data, null, 2);
  const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
  const dateStr = new Date().toISOString().slice(0, 10);
  triggerDownload(blob, `cpdmsh-donations-${dateStr}.json`);
}

function escapeCsvField(value: string | number | undefined): string {
  const str = value === undefined || value === null ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportToCsv(records: DonationRecord[], members: Member[], filenamePrefix = 'cpdmsh-donations'): void {
  const memberMap = new Map<string, Member>(members.map((m) => [m.id, m]));
  const headers = [
    'ลำดับ',
    'ชื่อ-นามสกุล',
    'ตำแหน่ง/กลุ่มงาน',
    'จำนวนเงิน (บาท)',
    'วันเวลาที่โอน',
    'หมายเหตุ',
    'วันที่บันทึกรายการ',
  ];

  const rows = records.map((record, index) => {
    const member = memberMap.get(record.memberId);
    return [
      index + 1,
      member?.fullName ?? 'ไม่พบรายชื่อ',
      member?.department ?? '',
      record.amount.toFixed(2),
      formatThaiDateTime(record.transferredAt),
      record.note ?? '',
      formatThaiDateTime(record.createdAt),
    ]
      .map(escapeCsvField)
      .join(',');
  });

  const csvContent = '\uFEFF' + [headers.map(escapeCsvField).join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const dateStr = new Date().toISOString().slice(0, 10);
  triggerDownload(blob, `${filenamePrefix}-${dateStr}.csv`);
}

export function parseImportedJson(raw: string): AppData {
  const parsed = JSON.parse(raw) as Partial<AppData>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('รูปแบบไฟล์ JSON ไม่ถูกต้อง');
  }
  if (!Array.isArray(parsed.members) || !Array.isArray(parsed.records)) {
    throw new Error('ไฟล์ JSON ต้องมีข้อมูล members และ records');
  }

  const validMembers: Member[] = parsed.members.map((m, idx) => {
    if (!m || typeof m.id !== 'string' || typeof m.fullName !== 'string' || !m.fullName.trim()) {
      throw new Error(`ข้อมูลสมาชิกลำดับที่ ${idx + 1} ไม่สมบูรณ์`);
    }
    return {
      id: m.id,
      fullName: m.fullName.trim(),
      department: typeof m.department === 'string' && m.department.trim() ? m.department.trim() : undefined,
    };
  });

  const validRecords: DonationRecord[] = parsed.records.map((r, idx) => {
    if (
      !r ||
      typeof r.id !== 'string' ||
      typeof r.memberId !== 'string' ||
      typeof r.amount !== 'number' ||
      !Number.isFinite(r.amount) ||
      r.amount <= 0 ||
      typeof r.transferredAt !== 'string'
    ) {
      throw new Error(`ข้อมูลรายการโอนลำดับที่ ${idx + 1} ไม่สมบูรณ์`);
    }
    return {
      id: r.id,
      memberId: r.memberId,
      amount: r.amount,
      transferredAt: r.transferredAt,
      note: typeof r.note === 'string' && r.note.trim() ? r.note.trim() : undefined,
      createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date().toISOString(),
    };
  });

  return {
    version: typeof parsed.version === 'number' ? parsed.version : 1,
    fundTitle:
      typeof parsed.fundTitle === 'string' && parsed.fundTitle.trim()
        ? parsed.fundTitle.trim()
        : INITIAL_FUND_TITLE,
    members: validMembers,
    records: validRecords,
    updatedAt: new Date().toISOString(),
  };
}

export function mergeAppData(current: AppData, incoming: AppData, mode: ImportMode): AppData {
  if (mode === 'replace') {
    return {
      ...incoming,
      updatedAt: new Date().toISOString(),
    };
  }

  const memberMap = new Map<string, Member>(current.members.map((m) => [m.id, m]));
  for (const m of incoming.members) {
    memberMap.set(m.id, m);
  }

  const recordMap = new Map<string, DonationRecord>(current.records.map((r) => [r.id, r]));
  for (const r of incoming.records) {
    recordMap.set(r.id, r);
  }

  return {
    version: Math.max(current.version, incoming.version),
    fundTitle: incoming.fundTitle || current.fundTitle,
    members: Array.from(memberMap.values()),
    records: Array.from(recordMap.values()),
    updatedAt: new Date().toISOString(),
  };
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

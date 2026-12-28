export interface Member {
  id: string;
  fullName: string;      // ชื่อ-สกุล
  department?: string;   // กลุ่มงาน/ฝ่าย หรือ ตำแหน่ง (optional)
}

export interface DonationRecord {
  id: string;
  memberId: string;      // Link to Member
  amount: number;        // จำนวนเงิน (THB)
  transferredAt: string; // ISO date/time string
  note?: string;         // หมายเหตุ เช่น โอนเข้าบัญชีไหน / บริจาคสิ่งของ
  createdAt: string;
}

export interface AppData {
  version: number;
  fundTitle: string;
  members: Member[];
  records: DonationRecord[];
  updatedAt: string;
}

export type ImportMode = 'replace' | 'merge';

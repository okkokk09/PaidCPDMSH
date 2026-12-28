import { useEffect, useMemo, useState } from 'react';
import { Check, Search, UserPlus, X } from 'lucide-react';
import type { DonationRecord, Member } from '../types/donation';
import { toLocalDateTimeInputValue } from '../utils/storage';

interface DonationModalProps {
  isOpen: boolean;
  members: Member[];
  editingRecord: DonationRecord | null;
  preselectedMemberId?: string;
  onClose: () => void;
  onSave: (payload: {
    memberId: string;
    amount: number;
    transferredAt: string;
    note?: string;
  }) => void;
  onQuickAddMember: (fullName: string, department?: string) => Member;
}

const QUICK_AMOUNTS = [100, 200, 300, 500, 1000];

export function DonationModal({
  isOpen,
  members,
  editingRecord,
  preselectedMemberId,
  onClose,
  onSave,
  onQuickAddMember,
}: DonationModalProps) {
  const [memberId, setMemberId] = useState('');
  const [memberSearch, setMemberSearch] = useState('');
  const [amount, setAmount] = useState('');
  const [transferredAt, setTransferredAt] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [newFullName, setNewFullName] = useState('');
  const [newDepartment, setNewDepartment] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    if (editingRecord) {
      setMemberId(editingRecord.memberId);
      setAmount(String(editingRecord.amount));
      setTransferredAt(toLocalDateTimeInputValue(editingRecord.transferredAt));
      setNote(editingRecord.note ?? '');
    } else {
      setMemberId(preselectedMemberId ?? '');
      setAmount('');
      setTransferredAt(toLocalDateTimeInputValue());
      setNote('');
    }
    setMemberSearch('');
    setError('');
    setShowQuickAdd(false);
    setNewFullName('');
    setNewDepartment('');
  }, [isOpen, editingRecord, preselectedMemberId]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.fullName.toLowerCase().includes(q) ||
        (m.department ?? '').toLowerCase().includes(q)
    );
  }, [members, memberSearch]);

  const selectedMember = useMemo(
    () => members.find((m) => m.id === memberId) ?? null,
    [members, memberId]
  );

  if (!isOpen) return null;

  const handleQuickCreateMember = () => {
    const trimmed = newFullName.trim();
    if (!trimmed) {
      setError('กรุณากรอกชื่อ-นามสกุลของบุคลากรใหม่');
      return;
    }
    const created = onQuickAddMember(trimmed, newDepartment.trim() || undefined);
    setMemberId(created.id);
    setShowQuickAdd(false);
    setNewFullName('');
    setNewDepartment('');
    setMemberSearch('');
    setError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberId) {
      setError('กรุณาเลือกผู้โอนบริจาค');
      return;
    }
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError('กรุณาระบุจำนวนเงินที่มากกว่า 0 บาท');
      return;
    }
    if (!transferredAt) {
      setError('กรุณาระบุวันและเวลาที่โอน');
      return;
    }

    onSave({
      memberId,
      amount: Math.round(numericAmount * 100) / 100,
      transferredAt: new Date(transferredAt).toISOString(),
      note: note.trim() || undefined,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              {editingRecord ? 'แก้ไขรายการโอนบริจาค' : 'บันทึกรายการโอนบริจาค'}
            </h2>
            <p className="text-xs text-slate-500">
              ระบุผู้โอน จำนวนเงิน และวันเวลาตามสลิปโอนเงิน
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            aria-label="ปิด"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {/* Member Picker */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-sm font-medium text-slate-700">
                ผู้โอนบริจาค <span className="text-rose-500">*</span>
              </label>
              <button
                type="button"
                onClick={() => setShowQuickAdd((prev) => !prev)}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800"
              >
                <UserPlus className="h-3.5 w-3.5" />
                {showQuickAdd ? 'กลับไปเลือกรายชื่อ' : 'เพิ่มรายชื่อใหม่ด่วน'}
              </button>
            </div>

            {showQuickAdd ? (
              <div className="space-y-2.5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
                <input
                  type="text"
                  value={newFullName}
                  onChange={(e) => setNewFullName(e.target.value)}
                  placeholder="ชื่อ-นามสกุล (เช่น นายสมชาย ใจดี)"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                />
                <input
                  type="text"
                  value={newDepartment}
                  onChange={(e) => setNewDepartment(e.target.value)}
                  placeholder="ตำแหน่ง / กลุ่มงาน (ไม่บังคับ)"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleQuickCreateMember}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
                  >
                    <Check className="h-3.5 w-3.5" />
                    เพิ่มและเลือกคนนี้
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {selectedMember && (
                  <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm">
                    <div>
                      <span className="font-medium text-emerald-900">{selectedMember.fullName}</span>
                      {selectedMember.department && (
                        <span className="ml-2 text-xs text-emerald-700">
                          ({selectedMember.department})
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setMemberId('')}
                      className="text-xs text-emerald-700 underline hover:text-emerald-900"
                    >
                      เปลี่ยน
                    </button>
                  </div>
                )}

                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="พิมพ์ค้นหาชื่อ-สกุล หรือตำแหน่ง..."
                    className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>

                <div className="max-h-40 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                  {filteredMembers.length === 0 ? (
                    <div className="px-3 py-4 text-center text-xs text-slate-500">
                      ไม่พบรายชื่อที่ค้นหา
                    </div>
                  ) : (
                    filteredMembers.map((m) => {
                      const isSelected = m.id === memberId;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setMemberId(m.id)}
                          className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm transition ${
                            isSelected
                              ? 'bg-emerald-50 font-medium text-emerald-900'
                              : 'hover:bg-slate-50 text-slate-700'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate">{m.fullName}</div>
                            {m.department && (
                              <div className="truncate text-xs text-slate-500">{m.department}</div>
                            )}
                          </div>
                          {isSelected && <Check className="h-4 w-4 shrink-0 text-emerald-600" />}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Amount */}
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              จำนวนเงิน (บาท) <span className="text-rose-500">*</span>
            </label>
            <input
              type="number"
              min="1"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="เช่น 500"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base font-semibold text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {QUICK_AMOUNTS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmount(String(preset))}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"
                >
                  +{preset.toLocaleString()} บาท
                </button>
              ))}
            </div>
          </div>

          {/* Transferred At */}
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              วันและเวลาที่โอน <span className="text-rose-500">*</span>
            </label>
            <input
              type="datetime-local"
              value={transferredAt}
              onChange={(e) => setTransferredAt(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          {/* Note */}
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              หมายเหตุ (ไม่บังคับ)
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="เช่น โอนเข้าบัญชีกรุงไทย, จ่ายเงินสด, บริจาคสิ่งของ"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-800 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="rounded-xl bg-emerald-600 px-5 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-emerald-700"
            >
              {editingRecord ? 'บันทึกการแก้ไข' : 'บันทึกรายการโอน'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

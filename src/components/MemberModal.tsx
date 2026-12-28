import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { Member } from '../types/donation';

interface MemberModalProps {
  isOpen: boolean;
  editingMember: Member | null;
  departments: string[];
  onClose: () => void;
  onSave: (payload: { fullName: string; department?: string }) => void;
}

export function MemberModal({
  isOpen,
  editingMember,
  departments,
  onClose,
  onSave,
}: MemberModalProps) {
  const [fullName, setFullName] = useState('');
  const [department, setDepartment] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setFullName(editingMember?.fullName ?? '');
    setDepartment(editingMember?.department ?? '');
    setError('');
  }, [isOpen, editingMember]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = fullName.trim();
    if (!trimmedName) {
      setError('กรุณากรอกชื่อ-นามสกุล');
      return;
    }
    onSave({
      fullName: trimmedName,
      department: department.trim() || undefined,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <h2 className="text-lg font-semibold text-slate-900">
            {editingMember ? 'แก้ไขข้อมูลบุคลากร' : 'เพิ่มรายชื่อบุคลากรใหม่'}
          </h2>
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
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              ชื่อ-นามสกุล <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="เช่น นางสาวสมหญิง รักดี"
              autoFocus
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              ตำแหน่ง / กลุ่มงาน (ไม่บังคับ)
            </label>
            <input
              type="text"
              list="department-suggestions"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder="เช่น นักวิชาการสหกรณ์ชำนาญการ"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
            />
            <datalist id="department-suggestions">
              {departments.map((dept) => (
                <option key={dept} value={dept} />
              ))}
            </datalist>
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
              {editingMember ? 'บันทึกการแก้ไข' : 'เพิ่มรายชื่อ'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

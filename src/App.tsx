import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  Building2,
  Calendar,
  Check,
  Database,
  Download,
  Edit3,
  HeartHandshake,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { BackupModal } from './components/BackupModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { DonationModal } from './components/DonationModal';
import { MemberModal } from './components/MemberModal';
import { PasscodeModal } from './components/PasscodeModal';
import { INITIAL_MEMBERS } from './data/initialMembers';
import type { AppData, DonationRecord, ImportMode, Member } from './types/donation';
import {
  exportToCsv,
  exportToJson,
  formatCurrency,
  formatThaiDateTime,
  generateId,
  loadAppData,
  mergeAppData,
  saveAppData,
} from './utils/storage';

type ActiveTab = 'overview' | 'members';

interface ToastState {
  id: number;
  message: string;
}

export function App() {
  const [data, setData] = useState<AppData>(() => loadAppData());
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');

  // Fund title inline editing
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');

  // Overview filters
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest' | 'highest'>('newest');
  const [showDepartmentSummary, setShowDepartmentSummary] = useState(true);

  // Member tab filters
  const [memberSearch, setMemberSearch] = useState('');
  const [memberDeptFilter, setMemberDeptFilter] = useState('all');

  // Modals
  const [donationModalOpen, setDonationModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<DonationRecord | null>(null);
  const [preselectedMemberId, setPreselectedMemberId] = useState<string | undefined>(undefined);
  const [passcodeModalOpen, setPasscodeModalOpen] = useState(false);
  const [pendingProtectedAction, setPendingProtectedAction] = useState<(() => void) | null>(null);

  const requirePasscode = (action: () => void) => {
    setPendingProtectedAction(() => action);
    setPasscodeModalOpen(true);
  };

  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);

  const [backupModalOpen, setBackupModalOpen] = useState(false);

  const [confirmState, setConfirmState] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    variant: 'danger' | 'warning';
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    confirmLabel: 'ยืนยัน',
    variant: 'danger',
    onConfirm: () => {},
  });

  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    saveAppData(data);
  }, [data]);

  const showToast = (message: string) => {
    const id = Date.now();
    setToast({ id, message });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3200);
  };

  const memberMap = useMemo(
    () => new Map<string, Member>(data.members.map((m) => [m.id, m])),
    [data.members]
  );

  const departments = useMemo(() => {
    const set = new Set<string>();
    for (const m of data.members) {
      if (m.department?.trim()) set.add(m.department.trim());
    }
    return Array.from(set);
  }, [data.members]);

  // Overall KPI metrics
  const kpis = useMemo(() => {
    const totalAmount = data.records.reduce((sum, r) => sum + r.amount, 0);
    const totalCount = data.records.length;
    const uniqueDonorIds = new Set(data.records.map((r) => r.memberId));
    const uniqueDonorsCount = uniqueDonorIds.size;
    const averageAmount = totalCount > 0 ? totalAmount / totalCount : 0;
    return { totalAmount, totalCount, uniqueDonorsCount, averageAmount };
  }, [data.records]);

  // Per-member aggregation
  const memberStatsMap = useMemo(() => {
    const map = new Map<string, { total: number; count: number; lastTransferredAt?: string }>();
    for (const r of data.records) {
      const prev = map.get(r.memberId) ?? { total: 0, count: 0 };
      const isNewer =
        !prev.lastTransferredAt ||
        new Date(r.transferredAt).getTime() > new Date(prev.lastTransferredAt).getTime();
      map.set(r.memberId, {
        total: prev.total + r.amount,
        count: prev.count + 1,
        lastTransferredAt: isNewer ? r.transferredAt : prev.lastTransferredAt,
      });
    }
    return map;
  }, [data.records]);

  // Department breakdown
  const departmentSummary = useMemo(() => {
    const grouped = new Map<string, { department: string; total: number; count: number; donors: Set<string> }>();
    for (const r of data.records) {
      const member = memberMap.get(r.memberId);
      const dept = member?.department?.trim() || 'ไม่ระบุตำแหน่ง/กลุ่มงาน';
      const entry = grouped.get(dept) ?? {
        department: dept,
        total: 0,
        count: 0,
        donors: new Set<string>(),
      };
      entry.total += r.amount;
      entry.count += 1;
      entry.donors.add(r.memberId);
      grouped.set(dept, entry);
    }
    return Array.from(grouped.values())
      .map((item) => ({
        department: item.department,
        total: item.total,
        count: item.count,
        donorCount: item.donors.size,
      }))
      .sort((a, b) => b.total - a.total);
  }, [data.records, memberMap]);

  const maxDeptTotal = useMemo(
    () => departmentSummary.reduce((max, item) => Math.max(max, item.total), 0),
    [departmentSummary]
  );

  // Filtered & sorted donation records
  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const fromTime = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : null;
    const toTime = dateTo ? new Date(`${dateTo}T23:59:59.999`).getTime() : null;

    const list = data.records.filter((r) => {
      const member = memberMap.get(r.memberId);
      const memberName = member?.fullName.toLowerCase() ?? '';
      const memberDept = member?.department ?? '';

      if (departmentFilter !== 'all') {
        if (departmentFilter === '__none__' && memberDept.trim() !== '') return false;
        if (departmentFilter !== '__none__' && memberDept.trim() !== departmentFilter) return false;
      }

      if (q) {
        const noteText = (r.note ?? '').toLowerCase();
        const deptLower = memberDept.toLowerCase();
        if (!memberName.includes(q) && !noteText.includes(q) && !deptLower.includes(q)) {
          return false;
        }
      }

      const txTime = new Date(r.transferredAt).getTime();
      if (fromTime !== null && txTime < fromTime) return false;
      if (toTime !== null && txTime > toTime) return false;

      return true;
    });

    return [...list].sort((a, b) => {
      if (sortOrder === 'highest') return b.amount - a.amount;
      const diff = new Date(a.transferredAt).getTime() - new Date(b.transferredAt).getTime();
      return sortOrder === 'newest' ? -diff : diff;
    });
  }, [data.records, memberMap, searchQuery, departmentFilter, dateFrom, dateTo, sortOrder]);

  const filteredTotal = useMemo(
    () => filteredRecords.reduce((sum, r) => sum + r.amount, 0),
    [filteredRecords]
  );

  const hasActiveFilters =
    searchQuery.trim() !== '' || departmentFilter !== 'all' || dateFrom !== '' || dateTo !== '';

  // Filtered members for Members tab
  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return data.members.filter((m) => {
      if (memberDeptFilter !== 'all') {
        const dept = m.department?.trim() ?? '';
        if (memberDeptFilter === '__none__' && dept !== '') return false;
        if (memberDeptFilter !== '__none__' && dept !== memberDeptFilter) return false;
      }
      if (!q) return true;
      return (
        m.fullName.toLowerCase().includes(q) ||
        (m.department ?? '').toLowerCase().includes(q)
      );
    });
  }, [data.members, memberSearch, memberDeptFilter]);

  // Handlers
  const handleStartEditTitle = () => {
    setTitleDraft(data.fundTitle);
    setIsEditingTitle(true);
  };

  const handleSaveTitle = () => {
    const trimmed = titleDraft.trim();
    if (trimmed) {
      setData((prev) => ({ ...prev, fundTitle: trimmed }));
      showToast('อัปเดตชื่อกองทุนแล้ว');
    }
    setIsEditingTitle(false);
  };

  const handleQuickAddMember = (fullName: string, department?: string): Member => {
    const newMember: Member = {
      id: generateId('member'),
      fullName,
      department,
    };
    setData((prev) => ({
      ...prev,
      members: [...prev.members, newMember],
    }));
    showToast(`เพิ่มรายชื่อ "${fullName}" แล้ว`);
    return newMember;
  };

  const handleSaveDonation = (payload: {
    memberId: string;
    amount: number;
    transferredAt: string;
    note?: string;
  }) => {
    if (editingRecord) {
      setData((prev) => ({
        ...prev,
        records: prev.records.map((r) =>
          r.id === editingRecord.id
            ? {
                ...r,
                memberId: payload.memberId,
                amount: payload.amount,
                transferredAt: payload.transferredAt,
                note: payload.note,
              }
            : r
        ),
      }));
      showToast('แก้ไขรายการโอนเรียบร้อยแล้ว');
    } else {
      const newRecord: DonationRecord = {
        id: generateId('tx'),
        memberId: payload.memberId,
        amount: payload.amount,
        transferredAt: payload.transferredAt,
        note: payload.note,
        createdAt: new Date().toISOString(),
      };
      setData((prev) => ({
        ...prev,
        records: [newRecord, ...prev.records],
      }));
      showToast('บันทึกรายการโอนเรียบร้อยแล้ว');
    }
    setDonationModalOpen(false);
    setEditingRecord(null);
    setPreselectedMemberId(undefined);
  };

  const handleDeleteDonation = (record: DonationRecord) => {
    const member = memberMap.get(record.memberId);
    setConfirmState({
      isOpen: true,
      title: 'ลบรายการโอนบริจาค',
      message: `ต้องการลบรายการโอนของ "${member?.fullName ?? 'ไม่พบรายชื่อ'}" จำนวน ${formatCurrency(record.amount)} บาท ใช่หรือไม่?`,
      confirmLabel: 'ลบรายการ',
      variant: 'danger',
      onConfirm: () => {
        setData((prev) => ({
          ...prev,
          records: prev.records.filter((r) => r.id !== record.id),
        }));
        setConfirmState((prev) => ({ ...prev, isOpen: false }));
        showToast('ลบรายการโอนแล้ว');
      },
    });
  };

  const handleSaveMember = (payload: { fullName: string; department?: string }) => {
    if (editingMember) {
      setData((prev) => ({
        ...prev,
        members: prev.members.map((m) =>
          m.id === editingMember.id
            ? { ...m, fullName: payload.fullName, department: payload.department }
            : m
        ),
      }));
      showToast('แก้ไขข้อมูลบุคลากรแล้ว');
    } else {
      const newMember: Member = {
        id: generateId('member'),
        fullName: payload.fullName,
        department: payload.department,
      };
      setData((prev) => ({
        ...prev,
        members: [...prev.members, newMember],
      }));
      showToast(`เพิ่มรายชื่อ "${payload.fullName}" แล้ว`);
    }
    setMemberModalOpen(false);
    setEditingMember(null);
  };

  const handleDeleteMember = (member: Member) => {
    const linkedCount = data.records.filter((r) => r.memberId === member.id).length;
    const message =
      linkedCount > 0
        ? `บุคลากร "${member.fullName}" มีประวัติการโอนอยู่ ${linkedCount} รายการ หากลบรายชื่อนี้ รายการโอนที่เกี่ยวข้องจะถูกลบออกด้วย ต้องการดำเนินการต่อหรือไม่?`
        : `ต้องการลบรายชื่อ "${member.fullName}" ออกจากระบบใช่หรือไม่?`;

    setConfirmState({
      isOpen: true,
      title: 'ลบรายชื่อบุคลากร',
      message,
      confirmLabel: 'ลบรายชื่อ',
      variant: 'danger',
      onConfirm: () => {
        setData((prev) => ({
          ...prev,
          members: prev.members.filter((m) => m.id !== member.id),
          records: prev.records.filter((r) => r.memberId !== member.id),
        }));
        setConfirmState((prev) => ({ ...prev, isOpen: false }));
        showToast('ลบรายชื่อบุคลากรแล้ว');
      },
    });
  };

  const handleResetDefaultMembers = () => {
    setConfirmState({
      isOpen: true,
      title: 'รีเซ็ตรายชื่อบุคลากรเริ่มต้น',
      message:
        'ระบบจะกู้คืนรายชื่อบุคลากรเริ่มต้น 44 ท่าน (สำนักงานสหกรณ์จังหวัดแม่ฮ่องสอน) โดยยังคงรายการโอนเดิมที่เชื่อมโยงไว้ ต้องการดำเนินการต่อหรือไม่?',
      confirmLabel: 'รีเซ็ตรายชื่อ',
      variant: 'warning',
      onConfirm: () => {
        setData((prev) => {
          const existingMap = new Map(prev.members.map((m) => [m.id, m]));
          for (const initial of INITIAL_MEMBERS) {
            existingMap.set(initial.id, { ...initial });
          }
          const customMembers = prev.members.filter(
            (m) => !INITIAL_MEMBERS.some((init) => init.id === m.id)
          );
          return {
            ...prev,
            members: [...INITIAL_MEMBERS.map((m) => ({ ...m })), ...customMembers],
          };
        });
        setConfirmState((prev) => ({ ...prev, isOpen: false }));
        showToast('กู้คืนรายชื่อบุคลากรเริ่มต้น 44 ท่านแล้ว');
      },
    });
  };

  const handleImportJson = (incoming: AppData, mode: ImportMode) => {
    setData((prev) => mergeAppData(prev, incoming, mode));
    showToast(
      mode === 'replace'
        ? 'นำเข้าและเขียนทับข้อมูลทั้งหมดเรียบร้อยแล้ว'
        : 'นำเข้าและรวมข้อมูลเรียบร้อยแล้ว'
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-sm">
                <HeartHandshake className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                {isEditingTitle ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={titleDraft}
                      onChange={(e) => setTitleDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSaveTitle();
                        if (e.key === 'Escape') setIsEditingTitle(false);
                      }}
                      autoFocus
                      className="w-full max-w-md rounded-lg border border-emerald-400 px-2.5 py-1 text-base font-semibold outline-none focus:ring-2 focus:ring-emerald-500/20"
                    />
                    <button
                      type="button"
                      onClick={handleSaveTitle}
                      className="rounded-lg bg-emerald-600 p-1.5 text-white hover:bg-emerald-700"
                      aria-label="บันทึกชื่อกองทุน"
                    >
                      <Check className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsEditingTitle(false)}
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100"
                      aria-label="ยกเลิก"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <h1 className="truncate text-lg font-bold text-slate-900 sm:text-xl">
                      {data.fundTitle}
                    </h1>
                    <button
                      type="button"
                      onClick={() => requirePasscode(handleStartEditTitle)}
                      title="แก้ไขชื่อกองทุน/กิจกรรม"
                      className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
                <p className="mt-0.5 text-xs text-slate-500">
                  ระบบบันทึกและติดตามยอดโอนบริจาคภายในหน่วยงาน • บุคลากร {data.members.length} ท่าน •
                  อัปเดตล่าสุด {formatThaiDateTime(data.updatedAt)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => requirePasscode(() => setBackupModalOpen(true))}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50"
              >
                <Database className="h-4 w-4 text-slate-500" />
                สำรอง / นำเข้าข้อมูล
              </button>
              <button
                type="button"
                onClick={() =>
                  requirePasscode(() => {
                    setEditingRecord(null);
                    setPreselectedMemberId(undefined);
                    setDonationModalOpen(true);
                  })
                }
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
              >
                <Plus className="h-4 w-4" />
                บันทึกการโอน
              </button>
            </div>
          </div>

          {/* Navigation Tabs */}
          <div className="mt-4 flex gap-2 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition ${
                activeTab === 'overview'
                  ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Wallet className="h-4 w-4" />
              ภาพรวมและรายการโอน
              <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200/80">
                {data.records.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => requirePasscode(() => setActiveTab('members'))}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition ${
                activeTab === 'members'
                  ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Users className="h-4 w-4" />
              รายชื่อบุคลากร
              <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200/80">
                {data.members.length}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {activeTab === 'overview' ? (
          <div className="space-y-6">
            {/* KPI Cards */}
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-600 to-teal-700 p-5 text-white shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-emerald-100">ยอดบริจาครวมทั้งหมด</span>
                  <Wallet className="h-5 w-5 text-emerald-200" />
                </div>
                <div className="mt-2 text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">
                  ฿{formatCurrency(kpis.totalAmount)}
                </div>
                <div className="mt-1 text-xs text-emerald-100">สกุลเงินบาท (THB)</div>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">จำนวนรายการโอน</span>
                  <ArrowDownUp className="h-5 w-5 text-sky-600" />
                </div>
                <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums sm:text-3xl">
                  {kpis.totalCount.toLocaleString()}
                </div>
                <div className="mt-1 text-xs text-slate-500">รายการที่บันทึกในระบบ</div>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">จำนวนผู้ร่วมบริจาค</span>
                  <Users className="h-5 w-5 text-emerald-600" />
                </div>
                <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums sm:text-3xl">
                  {kpis.uniqueDonorsCount.toLocaleString()}
                  <span className="ml-1.5 text-sm font-normal text-slate-400">
                    / {data.members.length} คน
                  </span>
                </div>
                <div className="mt-1 text-xs text-slate-500">บุคลากรที่มีการโอนแล้ว</div>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">ยอดเฉลี่ยต่อรายการ</span>
                  <Building2 className="h-5 w-5 text-amber-600" />
                </div>
                <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums sm:text-3xl">
                  ฿{formatCurrency(kpis.averageAmount)}
                </div>
                <div className="mt-1 text-xs text-slate-500">คำนวณจากทุกรายการโอน</div>
              </div>
            </section>

            {/* Department Breakdown */}
            <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-2xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Building2 className="h-5 w-5 text-emerald-600" />
                  <h2 className="text-base font-semibold text-slate-900">
                    สรุปยอดแยกตามตำแหน่ง / กลุ่มงาน
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDepartmentSummary((prev) => !prev)}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  {showDepartmentSummary ? 'ซ่อนสรุป' : 'แสดงสรุป'}
                </button>
              </div>

              {showDepartmentSummary && (
                <div className="mt-4">
                  {departmentSummary.length === 0 ? (
                    <p className="py-4 text-center text-sm text-slate-500">
                      ยังไม่มีข้อมูลการโอน — กดปุ่ม &ldquo;บันทึกการโอน&rdquo; เพื่อเริ่มต้น
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {departmentSummary.map((item) => {
                        const pct = maxDeptTotal > 0 ? (item.total / maxDeptTotal) * 100 : 0;
                        return (
                          <div
                            key={item.department}
                            className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5"
                          >
                            <div className="flex items-start justify-between gap-2 text-sm">
                              <span className="font-medium text-slate-800">
                                {item.department}
                              </span>
                              <span className="shrink-0 font-semibold text-emerald-700 tabular-nums">
                                ฿{formatCurrency(item.total)}
                              </span>
                            </div>
                            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                              <div
                                className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                                style={{ width: `${Math.max(pct, 4)}%` }}
                              />
                            </div>
                            <div className="mt-1.5 flex justify-between text-[11px] text-slate-500">
                              <span>ผู้โอน {item.donorCount} คน</span>
                              <span>{item.count} รายการ</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Transfer Log Table & Filters */}
            <section className="rounded-2xl border border-slate-200/80 bg-white shadow-2xs">
              <div className="border-b border-slate-100 p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">รายการโอนบริจาค</h2>
                    <p className="text-xs text-slate-500">
                      แสดง {filteredRecords.length} จากทั้งหมด {data.records.length} รายการ
                      {hasActiveFilters && (
                        <span className="ml-1.5 font-semibold text-emerald-700">
                          (ยอดรวมที่กรอง: ฿{formatCurrency(filteredTotal)})
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        requirePasscode(() =>
                          exportToCsv(
                            filteredRecords,
                            data.members,
                            hasActiveFilters ? 'cpdmsh-donations-filtered' : 'cpdmsh-donations'
                          )
                        )
                      }
                      disabled={filteredRecords.length === 0}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      ส่งออก CSV (Excel)
                    </button>
                  </div>
                </div>

                {/* Filter Controls */}
                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                  <div className="relative lg:col-span-2">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="ค้นหาชื่อ-สกุล, ตำแหน่ง หรือหมายเหตุ..."
                      className="w-full rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                    />
                  </div>

                  <select
                    value={departmentFilter}
                    onChange={(e) => setDepartmentFilter(e.target.value)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  >
                    <option value="all">ทุกตำแหน่ง / กลุ่มงาน</option>
                    {departments.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                    <option value="__none__">ไม่ระบุตำแหน่ง</option>
                  </select>

                  <div className="flex items-center gap-1.5">
                    <Calendar className="h-4 w-4 shrink-0 text-slate-400" />
                    <input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                      title="ตั้งแต่วันที่"
                      className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs text-slate-700 outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="flex items-center gap-1.5">
                    <input
                      type="date"
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                      title="ถึงวันที่"
                      className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs text-slate-700 outline-none focus:border-emerald-500"
                    />
                    <select
                      value={sortOrder}
                      onChange={(e) =>
                        setSortOrder(e.target.value as 'newest' | 'oldest' | 'highest')
                      }
                      aria-label="เรียงลำดับ"
                      className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700 outline-none focus:border-emerald-500"
                    >
                      <option value="newest">ล่าสุดก่อน</option>
                      <option value="oldest">เก่าสุดก่อน</option>
                      <option value="highest">ยอดสูงสุด</option>
                    </select>
                  </div>
                </div>

                {hasActiveFilters && (
                  <div className="mt-2.5 flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setDepartmentFilter('all');
                        setDateFrom('');
                        setDateTo('');
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800"
                    >
                      <RotateCcw className="h-3 w-3" />
                      ล้างตัวกรองทั้งหมด
                    </button>
                  </div>
                )}
              </div>

              {/* Records List */}
              {filteredRecords.length === 0 ? (
                <div className="px-6 py-14 text-center">
                  <Wallet className="mx-auto h-10 w-10 text-slate-300" />
                  <h3 className="mt-3 text-sm font-semibold text-slate-800">
                    {data.records.length === 0
                      ? 'ยังไม่มีรายการโอนบริจาค'
                      : 'ไม่พบรายการที่ตรงกับเงื่อนไขการค้นหา'}
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    {data.records.length === 0
                      ? 'เริ่มต้นบันทึกรายการโอนเงินรายการแรกได้ทันที'
                      : 'ลองปรับคำค้นหาหรือช่วงวันที่ใหม่อีกครั้ง'}
                  </p>
                  {data.records.length === 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        requirePasscode(() => {
                          setEditingRecord(null);
                          setPreselectedMemberId(undefined);
                          setDonationModalOpen(true);
                        })
                      }
                      className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <Plus className="h-4 w-4" />
                      บันทึกรายการแรก
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
                        <tr>
                          <th className="px-5 py-3.5 w-14">ลำดับ</th>
                          <th className="px-5 py-3.5">ผู้โอนบริจาค</th>
                          <th className="px-5 py-3.5 text-right">จำนวนเงิน</th>
                          <th className="px-5 py-3.5">วันเวลาที่โอน</th>
                          <th className="px-5 py-3.5">หมายเหตุ</th>
                          <th className="px-5 py-3.5 text-right w-28">จัดการ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredRecords.map((record, index) => {
                          const member = memberMap.get(record.memberId);
                          return (
                            <tr key={record.id} className="transition hover:bg-slate-50/80">
                              <td className="px-5 py-3.5 text-xs text-slate-400 tabular-nums">
                                {index + 1}
                              </td>
                              <td className="px-5 py-3.5">
                                <div className="font-medium text-slate-900">
                                  {member?.fullName ?? 'ไม่พบรายชื่อ'}
                                </div>
                                {member?.department && (
                                  <div className="text-xs text-slate-500">{member.department}</div>
                                )}
                              </td>
                              <td className="px-5 py-3.5 text-right font-semibold text-emerald-700 tabular-nums">
                                ฿{formatCurrency(record.amount)}
                              </td>
                              <td className="px-5 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                                {formatThaiDateTime(record.transferredAt)}
                              </td>
                              <td className="px-5 py-3.5 text-xs text-slate-600 max-w-xs">
                                {record.note ? (
                                  <span>{record.note}</span>
                                ) : (
                                  <span className="text-slate-300">-</span>
                                )}
                              </td>
                              <td className="px-5 py-3.5 text-right">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      requirePasscode(() => {
                                        setEditingRecord(record);
                                        setPreselectedMemberId(undefined);
                                        setDonationModalOpen(true);
                                      })
                                    }
                                    title="แก้ไข"
                                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                                  >
                                    <Edit3 className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => requirePasscode(() => handleDeleteDonation(record))}
                                    title="ลบ"
                                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Card List */}
                  <div className="divide-y divide-slate-100 md:hidden">
                    {filteredRecords.map((record) => {
                      const member = memberMap.get(record.memberId);
                      return (
                        <div key={record.id} className="p-4">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="font-medium text-slate-900">
                                {member?.fullName ?? 'ไม่พบรายชื่อ'}
                              </div>
                              {member?.department && (
                                <div className="text-xs text-slate-500">{member.department}</div>
                              )}
                            </div>
                            <div className="text-right font-bold text-emerald-700 tabular-nums">
                              ฿{formatCurrency(record.amount)}
                            </div>
                          </div>
                          <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                            <span>{formatThaiDateTime(record.transferredAt)}</span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  requirePasscode(() => {
                                    setEditingRecord(record);
                                    setPreselectedMemberId(undefined);
                                    setDonationModalOpen(true);
                                  })
                                }
                                className="rounded-lg px-2 py-1 text-slate-600 hover:bg-slate-100"
                              >
                                แก้ไข
                              </button>
                              <button
                                type="button"
                                onClick={() => requirePasscode(() => handleDeleteDonation(record))}
                                className="rounded-lg px-2 py-1 text-rose-600 hover:bg-rose-50"
                              >
                                ลบ
                              </button>
                            </div>
                          </div>
                          {record.note && (
                            <p className="mt-1.5 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600">
                              หมายเหตุ: {record.note}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>
          </div>
        ) : (
          /* Members Directory Tab */
          <section className="rounded-2xl border border-slate-200/80 bg-white shadow-2xs">
            <div className="border-b border-slate-100 p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    รายชื่อบุคลากร ({data.members.length} ท่าน)
                  </h2>
                  <p className="text-xs text-slate-500">
                    เพิ่ม แก้ไข หรือลบรายชื่อบุคลากร และดูยอดบริจาครวมรายบุคคล
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => requirePasscode(handleResetDefaultMembers)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    กู้คืนรายชื่อเริ่มต้น (44 ท่าน)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      requirePasscode(() => {
                        setEditingMember(null);
                        setMemberModalOpen(true);
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-emerald-700"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    เพิ่มบุคลากร
                  </button>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="ค้นหาชื่อ-สกุล หรือตำแหน่ง..."
                    className="w-full rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>
                <select
                  value={memberDeptFilter}
                  onChange={(e) => setMemberDeptFilter(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                >
                  <option value="all">ทุกตำแหน่ง / กลุ่มงาน</option>
                  {departments.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                  <option value="__none__">ไม่ระบุตำแหน่ง</option>
                </select>
              </div>
            </div>

            {filteredMembers.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-slate-500">
                ไม่พบรายชื่อบุคลากรที่ค้นหา
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
                    <tr>
                      <th className="px-5 py-3.5 w-14">ลำดับ</th>
                      <th className="px-5 py-3.5">ชื่อ-นามสกุล</th>
                      <th className="px-5 py-3.5">ตำแหน่ง / กลุ่มงาน</th>
                      <th className="px-5 py-3.5 text-center">จำนวนครั้ง</th>
                      <th className="px-5 py-3.5 text-right">ยอดบริจาครวม</th>
                      <th className="px-5 py-3.5 text-right w-44">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredMembers.map((member, index) => {
                      const stats = memberStatsMap.get(member.id) ?? { total: 0, count: 0 };
                      return (
                        <tr key={member.id} className="transition hover:bg-slate-50/80">
                          <td className="px-5 py-3.5 text-xs text-slate-400 tabular-nums">
                            {index + 1}
                          </td>
                          <td className="px-5 py-3.5 font-medium text-slate-900">
                            {member.fullName}
                          </td>
                          <td className="px-5 py-3.5 text-xs text-slate-600">
                            {member.department || <span className="text-slate-300">-</span>}
                          </td>
                          <td className="px-5 py-3.5 text-center text-xs text-slate-600 tabular-nums">
                            {stats.count > 0 ? (
                              <span className="inline-flex rounded-full bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-700">
                                {stats.count} ครั้ง
                              </span>
                            ) : (
                              <span className="text-slate-400">0</span>
                            )}
                          </td>
                          <td className="px-5 py-3.5 text-right font-semibold tabular-nums">
                            {stats.total > 0 ? (
                              <span className="text-emerald-700">฿{formatCurrency(stats.total)}</span>
                            ) : (
                              <span className="text-slate-400">฿0</span>
                            )}
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  requirePasscode(() => {
                                    setEditingRecord(null);
                                    setPreselectedMemberId(member.id);
                                    setDonationModalOpen(true);
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 transition hover:bg-emerald-100"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                โอน
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  requirePasscode(() => {
                                    setEditingMember(member);
                                    setMemberModalOpen(true);
                                  })
                                }
                                title="แก้ไขรายชื่อ"
                                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                              >
                                <Edit3 className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => requirePasscode(() => handleDeleteMember(member))}
                                title="ลบรายชื่อ"
                                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>

      {/* Modals */}
      <DonationModal
        isOpen={donationModalOpen}
        members={data.members}
        editingRecord={editingRecord}
        preselectedMemberId={preselectedMemberId}
        onClose={() => {
          setDonationModalOpen(false);
          setEditingRecord(null);
          setPreselectedMemberId(undefined);
        }}
        onSave={handleSaveDonation}
        onQuickAddMember={handleQuickAddMember}
      />

      <MemberModal
        isOpen={memberModalOpen}
        editingMember={editingMember}
        departments={departments}
        onClose={() => {
          setMemberModalOpen(false);
          setEditingMember(null);
        }}
        onSave={handleSaveMember}
      />

      <BackupModal
        isOpen={backupModalOpen}
        data={data}
        onClose={() => setBackupModalOpen(false)}
        onExportJson={() => {
          exportToJson(data);
          showToast('ส่งออกไฟล์สำรอง JSON แล้ว');
        }}
        onExportCsv={() => {
          exportToCsv(data.records, data.members);
          showToast('ส่งออกไฟล์ CSV (สำหรับ Excel) แล้ว');
        }}
        onImportJson={handleImportJson}
      />

      <PasscodeModal
        isOpen={passcodeModalOpen}
        expectedPasscode="1150"
        onClose={() => {
          setPasscodeModalOpen(false);
          setPendingProtectedAction(null);
        }}
        onSuccess={() => {
          setPasscodeModalOpen(false);
          const action = pendingProtectedAction;
          setPendingProtectedAction(null);
          action?.();
        }}
      />

      <ConfirmDialog
        isOpen={confirmState.isOpen}
        title={confirmState.title}
        message={confirmState.message}
        confirmLabel={confirmState.confirmLabel}
        variant={confirmState.variant}
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((prev) => ({ ...prev, isOpen: false }))}
      />

      {/* Toast */}
      {toast && (
        <div className="fixed right-4 bottom-4 z-50 flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-medium text-white shadow-lg">
          <Check className="h-4 w-4 text-emerald-400" />
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}

export default App;

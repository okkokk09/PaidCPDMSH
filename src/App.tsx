import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  Cloud,
  Copy,
  Database,
  Download,
  Edit3,
  HeartHandshake,
  Landmark,
  LogOut,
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
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { BackupModal } from './components/BackupModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { DonationModal } from './components/DonationModal';
import { MemberModal } from './components/MemberModal';
import { PasscodeModal } from './components/PasscodeModal';
import { INITIAL_MEMBERS } from './data/initialMembers';
import { auth, googleProvider } from './firebase';
import type { AppData, DonationRecord, ImportMode, Member } from './types/donation';
import {
  ADMIN_EMAIL,
  deleteMemberFromCloud,
  deleteRecordFromCloud,
  saveFundTitleToCloud,
  seedInitialMembersToCloud,
  subscribeToCloudData,
  syncImportedDataToCloud,
  upsertMemberToCloud,
  upsertRecordToCloud,
} from './utils/firestoreSync';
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
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [cloudSynced, setCloudSynced] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const isMembersEmptyInCloudRef = useRef(true);

  // Fund title inline editing
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');

  // Overview filters
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest' | 'highest'>('newest');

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
    if (window.location.hostname === '127.0.0.1') {
      const url = new URL(window.location.href);
      url.hostname = 'localhost';
      window.location.replace(url.toString());
    }
  }, []);

  useEffect(() => {
    saveAppData(data);
  }, [data]);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
    });
    const unsubCloud = subscribeToCloudData({
      onFundUpdate: (fundTitle, updatedAt) => {
        setCloudSynced(true);
        setCloudError(null);
        setData((prev) => ({ ...prev, fundTitle, updatedAt }));
      },
      onMembersUpdate: (members, isEmptyInCloud) => {
        setCloudSynced(true);
        setCloudError(null);
        isMembersEmptyInCloudRef.current = isEmptyInCloud;
        setData((prev) => ({ ...prev, members }));
      },
      onRecordsUpdate: (records) => {
        setCloudSynced(true);
        setCloudError(null);
        setData((prev) => ({ ...prev, records }));
      },
      onError: (err) => {
        console.error('Cloud sync error:', err);
        setCloudError('ไม่สามารถเชื่อมต่อฐานข้อมูลคลาวด์ได้ชั่วคราว');
      },
    });
    return () => {
      unsubAuth();
      unsubCloud();
    };
  }, []);

  const showToast = (message: string) => {
    const id = Date.now();
    setToast({ id, message });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3200);
  };

  const ensureAdminSignIn = async (): Promise<boolean> => {
    try {
      let user = auth.currentUser;
      if (!user) {
        const cred = await signInWithPopup(auth, googleProvider);
        user = cred.user;
      }
      if (!user || user.email !== ADMIN_EMAIL) {
        await signOut(auth);
        showToast(`กรุณาเข้าสู่ระบบด้วยบัญชี ${ADMIN_EMAIL} เพื่อบันทึกข้อมูล`);
        return false;
      }
      if (isMembersEmptyInCloudRef.current) {
        await seedInitialMembersToCloud(data.members, data.fundTitle);
        isMembersEmptyInCloudRef.current = false;
      }
      return true;
    } catch (err) {
      console.error('Sign-in error:', err);
      showToast('กรุณาเข้าสู่ระบบ Google เพื่อบันทึกข้อมูลขึ้นคลาวด์');
      return false;
    }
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

  const handleSaveTitle = async () => {
    const trimmed = titleDraft.trim();
    if (trimmed) {
      const ok = await ensureAdminSignIn();
      if (!ok) return;
      setData((prev) => ({ ...prev, fundTitle: trimmed }));
      await saveFundTitleToCloud(trimmed);
      showToast('อัปเดตชื่อกองทุนบนคลาวด์แล้ว');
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
    void (async () => {
      const ok = await ensureAdminSignIn();
      if (ok) {
        await upsertMemberToCloud(newMember);
      }
    })();
    showToast(`เพิ่มรายชื่อ "${fullName}" แล้ว`);
    return newMember;
  };

  const handleSaveDonation = async (payload: {
    memberId: string;
    amount: number;
    transferredAt: string;
    note?: string;
  }) => {
    const ok = await ensureAdminSignIn();
    if (!ok) return;

    if (editingRecord) {
      const updated: DonationRecord = {
        ...editingRecord,
        memberId: payload.memberId,
        amount: payload.amount,
        transferredAt: payload.transferredAt,
        note: payload.note,
      };
      setData((prev) => ({
        ...prev,
        records: prev.records.map((r) => (r.id === editingRecord.id ? updated : r)),
      }));
      await upsertRecordToCloud(updated);
      showToast('แก้ไขรายการโอนบนคลาวด์เรียบร้อยแล้ว');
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
      await upsertRecordToCloud(newRecord);
      showToast('บันทึกรายการโอนขึ้นคลาวด์เรียบร้อยแล้ว');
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
      onConfirm: async () => {
        const ok = await ensureAdminSignIn();
        if (!ok) return;
        setData((prev) => ({
          ...prev,
          records: prev.records.filter((r) => r.id !== record.id),
        }));
        setConfirmState((prev) => ({ ...prev, isOpen: false }));
        await deleteRecordFromCloud(record.id);
        showToast('ลบรายการโอนแล้ว');
      },
    });
  };

  const handleSaveMember = async (payload: { fullName: string; department?: string }) => {
    const ok = await ensureAdminSignIn();
    if (!ok) return;

    if (editingMember) {
      const updated: Member = {
        ...editingMember,
        fullName: payload.fullName,
        department: payload.department,
      };
      setData((prev) => ({
        ...prev,
        members: prev.members.map((m) => (m.id === editingMember.id ? updated : m)),
      }));
      await upsertMemberToCloud(updated);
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
      await upsertMemberToCloud(newMember);
      showToast(`เพิ่มรายชื่อ "${payload.fullName}" แล้ว`);
    }
    setMemberModalOpen(false);
    setEditingMember(null);
  };

  const handleDeleteMember = (member: Member) => {
    const linkedIds = data.records.filter((r) => r.memberId === member.id).map((r) => r.id);
    const message =
      linkedIds.length > 0
        ? `บุคลากร "${member.fullName}" มีประวัติการโอนอยู่ ${linkedIds.length} รายการ หากลบรายชื่อนี้ รายการโอนที่เกี่ยวข้องจะถูกลบออกด้วย ต้องการดำเนินการต่อหรือไม่?`
        : `ต้องการลบรายชื่อ "${member.fullName}" ออกจากระบบใช่หรือไม่?`;

    setConfirmState({
      isOpen: true,
      title: 'ลบรายชื่อบุคลากร',
      message,
      confirmLabel: 'ลบรายชื่อ',
      variant: 'danger',
      onConfirm: async () => {
        const ok = await ensureAdminSignIn();
        if (!ok) return;
        setData((prev) => ({
          ...prev,
          members: prev.members.filter((m) => m.id !== member.id),
          records: prev.records.filter((r) => r.memberId !== member.id),
        }));
        setConfirmState((prev) => ({ ...prev, isOpen: false }));
        await deleteMemberFromCloud(member.id, linkedIds);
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
      onConfirm: async () => {
        const ok = await ensureAdminSignIn();
        if (!ok) return;
        const customMembers = data.members.filter(
          (m) => !INITIAL_MEMBERS.some((init) => init.id === m.id)
        );
        const restoredMembers = [...INITIAL_MEMBERS.map((m) => ({ ...m })), ...customMembers];
        setData((prev) => ({
          ...prev,
          members: restoredMembers,
        }));
        setConfirmState((prev) => ({ ...prev, isOpen: false }));
        await seedInitialMembersToCloud(restoredMembers, data.fundTitle);
        showToast('กู้คืนรายชื่อบุคลากรเริ่มต้น 44 ท่านแล้ว');
      },
    });
  };

  const handleImportJson = async (incoming: AppData, mode: ImportMode) => {
    const ok = await ensureAdminSignIn();
    if (!ok) return;
    const nextData = mergeAppData(data, incoming, mode);
    setData(nextData);
    await syncImportedDataToCloud(incoming, data, mode);
    showToast(
      mode === 'replace'
        ? 'นำเข้าและเขียนทับข้อมูลบนคลาวด์เรียบร้อยแล้ว'
        : 'นำเข้าและรวมข้อมูลขึ้นคลาวด์เรียบร้อยแล้ว'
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
                <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
                  <span>
                    บุคลากร {data.members.length} ท่าน • อัปเดตล่าสุด {formatThaiDateTime(data.updatedAt)}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                      cloudError
                        ? 'bg-rose-50 text-rose-700'
                        : cloudSynced
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <Cloud className="h-3 w-3" />
                    {cloudError ? cloudError : cloudSynced ? 'ซิงก์คลาวด์ทุกเครื่อง' : 'กำลังเชื่อมต่อคลาวด์...'}
                  </span>
                  {authUser?.email === ADMIN_EMAIL && (
                    <button
                      type="button"
                      onClick={() => {
                        void signOut(auth);
                        showToast('ออกจากระบบผู้ดูแลแล้ว');
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-200"
                      title={`เข้าสู่ระบบในนาม ${authUser.email}`}
                    >
                      <LogOut className="h-3 w-3" />
                      ผู้ดูแลระบบ
                    </button>
                  )}
                </div>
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
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
            </section>

            {/* Bank Account Info */}
            <section className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-5 py-4 text-center shadow-2xs">
              <div className="mx-auto flex max-w-2xl flex-col items-center gap-1.5">
                <div className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-900 sm:text-base">
                  <Landmark className="h-5 w-5 shrink-0 text-emerald-700" />
                  <span>โอนเงินบริจาคได้ที่ ธนาคารกสิกรไทย เลขที่บัญชี 1391710437</span>
                </div>
                <p className="text-sm font-medium text-emerald-800">
                  และโปรดแจ้งนายธนกฤต สุธรรม ตำแหน่ง นักจัดการงานทั่วไป
                </p>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText('1391710437');
                    showToast('คัดลอกเลขบัญชี 1391710437 แล้ว');
                  }}
                  className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1 text-xs font-medium text-emerald-800 transition hover:bg-emerald-100"
                >
                  <Copy className="h-3.5 w-3.5" />
                  คัดลอกเลขบัญชี
                </button>
              </div>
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
                          <div className="mt-2 flex items-center justify-end text-xs text-slate-500">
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

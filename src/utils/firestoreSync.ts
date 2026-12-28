import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { INITIAL_FUND_TITLE, INITIAL_MEMBERS } from '../data/initialMembers';
import { OperationType, db, handleFirestoreError } from '../firebase';
import type { AppData, DonationRecord, ImportMode, Member } from '../types/donation';

export const ADMIN_EMAIL = 'thanakitsutham1@gmail.com';

function serializeMember(member: Member): Record<string, string> {
  const payload: Record<string, string> = {
    id: member.id,
    fullName: member.fullName.trim(),
  };
  if (member.department?.trim()) {
    payload.department = member.department.trim();
  }
  return payload;
}

function serializeRecord(record: DonationRecord): Record<string, string | number> {
  const payload: Record<string, string | number> = {
    id: record.id,
    memberId: record.memberId,
    amount: record.amount,
    transferredAt: record.transferredAt,
    createdAt: record.createdAt,
  };
  if (record.note?.trim()) {
    payload.note = record.note.trim();
  }
  return payload;
}

export interface CloudSnapshotCallbacks {
  onFundUpdate: (fundTitle: string, updatedAt: string) => void;
  onMembersUpdate: (members: Member[], isEmptyInCloud: boolean) => void;
  onRecordsUpdate: (records: DonationRecord[]) => void;
  onError: (err: unknown) => void;
}

export function subscribeToCloudData(callbacks: CloudSnapshotCallbacks): Unsubscribe {
  const unsubFund = onSnapshot(
    doc(db, 'settings', 'fund'),
    (snap) => {
      if (snap.exists()) {
        const d = snap.data();
        callbacks.onFundUpdate(
          typeof d.fundTitle === 'string' && d.fundTitle.trim()
            ? d.fundTitle
            : INITIAL_FUND_TITLE,
          typeof d.updatedAt === 'string' ? d.updatedAt : new Date().toISOString()
        );
      }
    },
    (err) => {
      callbacks.onError(err);
    }
  );

  const unsubMembers = onSnapshot(
    collection(db, 'members'),
    (snap) => {
      if (snap.empty) {
        callbacks.onMembersUpdate(
          INITIAL_MEMBERS.map((m) => ({ ...m })),
          true
        );
        return;
      }
      const list: Member[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: typeof data.id === 'string' ? data.id : d.id,
            fullName: typeof data.fullName === 'string' ? data.fullName : '',
            department:
              typeof data.department === 'string' && data.department.trim()
                ? data.department
                : undefined,
          };
        })
        .filter((m) => m.fullName.trim() !== '')
        .sort((a, b) => a.id.localeCompare(b.id, 'th'));
      callbacks.onMembersUpdate(list, false);
    },
    (err) => {
      callbacks.onError(err);
    }
  );

  const unsubRecords = onSnapshot(
    collection(db, 'records'),
    (snap) => {
      const list: DonationRecord[] = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: typeof data.id === 'string' ? data.id : d.id,
            memberId: typeof data.memberId === 'string' ? data.memberId : '',
            amount: typeof data.amount === 'number' ? data.amount : 0,
            transferredAt:
              typeof data.transferredAt === 'string'
                ? data.transferredAt
                : new Date().toISOString(),
            note:
              typeof data.note === 'string' && data.note.trim() ? data.note : undefined,
            createdAt:
              typeof data.createdAt === 'string'
                ? data.createdAt
                : new Date().toISOString(),
          };
        })
        .filter((r) => r.memberId !== '' && r.amount > 0);
      callbacks.onRecordsUpdate(list);
    },
    (err) => {
      callbacks.onError(err);
    }
  );

  return () => {
    unsubFund();
    unsubMembers();
    unsubRecords();
  };
}

export async function saveFundTitleToCloud(fundTitle: string): Promise<void> {
  const path = 'settings/fund';
  try {
    await setDoc(doc(db, 'settings', 'fund'), {
      fundTitle: fundTitle.trim(),
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function upsertMemberToCloud(member: Member): Promise<void> {
  const path = `members/${member.id}`;
  try {
    await setDoc(doc(db, 'members', member.id), serializeMember(member));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteMemberFromCloud(
  memberId: string,
  linkedRecordIds: string[]
): Promise<void> {
  const path = `members/${memberId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'members', memberId));
    for (const recordId of linkedRecordIds) {
      batch.delete(doc(db, 'records', recordId));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function upsertRecordToCloud(record: DonationRecord): Promise<void> {
  const path = `records/${record.id}`;
  try {
    await setDoc(doc(db, 'records', record.id), serializeRecord(record));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteRecordFromCloud(recordId: string): Promise<void> {
  const path = `records/${recordId}`;
  try {
    await deleteDoc(doc(db, 'records', recordId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function seedInitialMembersToCloud(
  members: Member[],
  fundTitle: string
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'settings', 'fund'), {
      fundTitle: fundTitle.trim() || INITIAL_FUND_TITLE,
      updatedAt: new Date().toISOString(),
    });
    for (const m of members) {
      batch.set(doc(db, 'members', m.id), serializeMember(m));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'members');
  }
}

export async function syncImportedDataToCloud(
  incoming: AppData,
  current: AppData,
  mode: ImportMode
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'settings', 'fund'), {
      fundTitle: incoming.fundTitle || current.fundTitle || INITIAL_FUND_TITLE,
      updatedAt: new Date().toISOString(),
    });

    if (mode === 'replace') {
      const incomingMemberIds = new Set(incoming.members.map((m) => m.id));
      const incomingRecordIds = new Set(incoming.records.map((r) => r.id));

      for (const m of current.members) {
        if (!incomingMemberIds.has(m.id)) {
          batch.delete(doc(db, 'members', m.id));
        }
      }
      for (const r of current.records) {
        if (!incomingRecordIds.has(r.id)) {
          batch.delete(doc(db, 'records', r.id));
        }
      }
    }

    for (const m of incoming.members) {
      batch.set(doc(db, 'members', m.id), serializeMember(m));
    }
    for (const r of incoming.records) {
      batch.set(doc(db, 'records', r.id), serializeRecord(r));
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'import');
  }
}

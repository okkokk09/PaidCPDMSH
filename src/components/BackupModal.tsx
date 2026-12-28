import { useRef, useState } from 'react';
import { Download, FileSpreadsheet, FileUp, Upload, X } from 'lucide-react';
import type { AppData, ImportMode } from '../types/donation';
import { parseImportedJson } from '../utils/storage';

interface BackupModalProps {
  isOpen: boolean;
  data: AppData;
  onClose: () => void;
  onExportJson: () => void;
  onExportCsv: () => void;
  onImportJson: (incoming: AppData, mode: ImportMode) => void;
}

export function BackupModal({
  isOpen,
  data,
  onClose,
  onExportJson,
  onExportCsv,
  onImportJson,
}: BackupModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importMode, setImportMode] = useState<ImportMode>('merge');
  const [previewData, setPreviewData] = useState<AppData | null>(null);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setError('');
    setPreviewData(null);
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = parseImportedJson(text);
      setPreviewData(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถอ่านไฟล์ JSON ได้');
    }
  };

  const handleConfirmImport = () => {
    if (!previewData) return;
    onImportJson(previewData, importMode);
    setPreviewData(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">สำรองและนำเข้าข้อมูล</h2>
            <p className="text-xs text-slate-500">
              ข้อมูลถูกเก็บในเบราว์เซอร์เครื่องนี้ แนะนำให้ส่งออกไฟล์สำรองเป็นระยะ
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

        <div className="mt-5 space-y-5">
          {/* Export Section */}
          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold text-slate-800">ส่งออกข้อมูล (Export)</h3>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={onExportJson}
                className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-left transition hover:border-emerald-300 hover:bg-emerald-50/60"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                  <Download className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-900">สำรองไฟล์ JSON</div>
                  <div className="text-xs text-slate-500">
                    สำหรับกู้คืนหรือแชร์ข้อมูล ({data.records.length} รายการ)
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={onExportCsv}
                className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-left transition hover:border-sky-300 hover:bg-sky-50/60"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sky-100 text-sky-700">
                  <FileSpreadsheet className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-900">ส่งออก Excel (CSV)</div>
                  <div className="text-xs text-slate-500">
                    รองรับภาษาไทย (UTF-8 BOM)
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* Import Section */}
          <div className="space-y-3 border-t border-slate-100 pt-5">
            <h3 className="text-sm font-semibold text-slate-800">นำเข้าข้อมูล JSON (Import)</h3>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setImportMode('merge')}
                className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                  importMode === 'merge'
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <div className="font-semibold">รวมกับข้อมูลเดิม</div>
                <div className="mt-0.5 text-[11px] opacity-80">เพิ่ม/อัปเดตเฉพาะรายการจากไฟล์</div>
              </button>
              <button
                type="button"
                onClick={() => setImportMode('replace')}
                className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                  importMode === 'replace'
                    ? 'border-amber-500 bg-amber-50 text-amber-900'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <div className="font-semibold">เขียนทับทั้งหมด</div>
                <div className="mt-0.5 text-[11px] opacity-80">แทนที่ข้อมูลปัจจุบันด้วยไฟล์ใหม่</div>
              </button>
            </div>

            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/50 px-4 py-6 text-center transition hover:border-emerald-400 hover:bg-emerald-50/30">
              <Upload className="h-6 w-6 text-slate-400" />
              <span className="mt-2 text-sm font-medium text-slate-700">
                เลือกไฟล์ .json ที่ต้องการนำเข้า
              </span>
              <span className="mt-0.5 text-xs text-slate-500">
                รองรับไฟล์สำรองจากระบบนี้
              </span>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
                {error}
              </div>
            )}

            {previewData && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
                  <FileUp className="h-4 w-4" />
                  พร้อมนำเข้าข้อมูล: {previewData.fundTitle}
                </div>
                <p className="mt-1 text-xs text-emerald-800">
                  พบรายชื่อบุคลากร {previewData.members.length} คน และรายการโอน{' '}
                  {previewData.records.length} รายการ
                </p>
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={handleConfirmImport}
                    className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    ยืนยันการนำเข้า ({importMode === 'merge' ? 'รวมข้อมูล' : 'เขียนทับ'})
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

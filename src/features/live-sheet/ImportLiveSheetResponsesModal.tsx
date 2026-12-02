import { useState, useRef, useEffect } from 'react';
import { Upload, X, Loader2, CheckCircle2, AlertCircle, FileSpreadsheet } from 'lucide-react';
import { parseSpreadsheetFile, type ParsedSheet } from '@/src/utils/spreadsheetImport';
import { apiFetch, notifyTopic } from '@/src/utils/apiClient';
import type { FormQuestion } from '@/src/types/form';

interface ImportLiveSheetResponsesModalProps {
  open: boolean;
  formId: string;
  formTitle: string;
  questions: FormQuestion[];
  onClose: () => void;
  onSuccess: () => void;
}

export function ImportLiveSheetResponsesModal({
  open,
  formId,
  formTitle,
  questions,
  onClose,
  onSuccess,
}: ImportLiveSheetResponsesModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [sheets, setSheets] = useState<ParsedSheet[]>([]);
  const [selectedSheetIndex, setSelectedSheetIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successCount, setSuccessCount] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setFile(null);
      setSheets([]);
      setSelectedSheetIndex(0);
      setLoading(false);
      setImporting(false);
      setErrorMsg(null);
      setSuccessCount(null);
    }
  }, [open]);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    setFile(selected);
    setErrorMsg(null);
    setSuccessCount(null);
    setLoading(true);
    try {
      const parsed = await parseSpreadsheetFile(selected);
      if (parsed.length === 0 || parsed[0].rows.length === 0) {
        throw new Error('File spreadsheet kosong atau tidak memiliki baris data.');
      }
      setSheets(parsed);
      setSelectedSheetIndex(0);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membaca file spreadsheet.');
      setSheets([]);
    } finally {
      setLoading(false);
    }
  };

  const handleImport = async () => {
    const sheet = sheets[selectedSheetIndex];
    if (!sheet || sheet.rows.length < 2) {
      setErrorMsg('Sheet terpilih tidak memiliki baris data (header + data).');
      return;
    }

    setImporting(true);
    setErrorMsg(null);
    try {
      const headerRow = sheet.rows[0];
      const dataRows = sheet.rows.slice(1);

      let nameColIdx = -1;
      let timeColIdx = -1;
      const questionColMap = new Map<string, number>();

      headerRow.forEach((header, idx) => {
        const lower = header.toLowerCase().trim();
        if (lower.includes('nama') || lower.includes('pengguna') || lower.includes('responden')) {
          if (nameColIdx === -1) nameColIdx = idx;
        } else if (lower.includes('waktu') || lower.includes('tanggal') || lower.includes('submitted') || lower.includes('time')) {
          if (timeColIdx === -1) timeColIdx = idx;
        } else {
          for (const q of questions) {
            if (q.title.toLowerCase().trim() === lower || lower.startsWith(q.title.toLowerCase().trim())) {
              questionColMap.set(q.id, idx);
            }
          }
        }
      });

      if (nameColIdx === -1 && headerRow.length > 0) nameColIdx = 0;
      if (timeColIdx === -1 && headerRow.length > 1) timeColIdx = 1;

      const submissionsToImport = dataRows.map((row) => {
        const userName = (row[nameColIdx] ?? 'Responden').trim();
        const submittedAtRaw = timeColIdx !== -1 ? row[timeColIdx] : '';
        const answers: Record<string, unknown> = {};

        for (const q of questions) {
          const colIdx = questionColMap.get(q.id);
          if (colIdx !== undefined && row[colIdx] !== undefined) {
            answers[q.id] = row[colIdx];
          }
        }

        headerRow.forEach((header, idx) => {
          if (idx === nameColIdx || idx === timeColIdx) return;
          const matchedQ = questions.find((q) => q.title.trim().toLowerCase() === header.trim().toLowerCase());
          if (matchedQ && row[idx] !== undefined) {
            answers[matchedQ.id] = row[idx];
          } else if (!matchedQ && idx >= 2 && row[idx] !== undefined && row[idx].trim() !== '') {
            answers[header] = row[idx];
          }
        });

        return {
          userName: userName || 'Responden',
          submittedAt: submittedAtRaw ? new Date(submittedAtRaw).toISOString() : new Date().toISOString(),
          answers,
        };
      }).filter((s) => s.userName || Object.keys(s.answers).length > 0);

      if (submissionsToImport.length === 0) {
        throw new Error('Tidak ditemukan data respons yang valid untuk diimpor.');
      }

      const res = await apiFetch<{ importedCount: number }>(`/api/forms/${encodeURIComponent(formId)}/import-submissions`, {
        method: 'POST',
        body: { submissions: submissionsToImport },
      });

      setSuccessCount(res.importedCount);
      notifyTopic(`submissions:form:${formId}`, `form:${formId}`, `forms:mine`);
      onSuccess();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyelamatkan data respons.');
    } finally {
      setImporting(false);
    }
  };

  const currentSheet = sheets[selectedSheetIndex];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-sheet-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xl">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-brand-50 text-brand-600 flex items-center justify-center">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div>
              <h2 id="import-sheet-title" className="text-base font-semibold text-slate-900">
                Penyelamatan Data Respons Formulir
              </h2>
              <p className="text-xs text-slate-500">Impor & pulihkan respons dari file ekspor Live Sheet (.xlsx / .csv)</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="p-1.5 text-slate-400 hover:text-slate-900 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {errorMsg && (
            <div role="alert" className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successCount !== null ? (
            <div className="text-center py-6 space-y-3">
              <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h3 className="text-base font-semibold text-slate-900">Penyelamatan Data Berhasil!</h3>
              <p className="text-sm text-slate-600">
                Berhasil memulihkan dan mengimpor <span className="font-semibold text-slate-900">{successCount} respons</span> ke Live Sheet formulir ini.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-white bg-brand-600 hover:bg-brand-700 rounded-lg transition-colors cursor-pointer"
              >
                Tutup & Lihat Data
              </button>
            </div>
          ) : (
            <>
              {!file ? (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-slate-200 hover:border-brand-500 rounded-xl p-8 text-center cursor-pointer transition-colors bg-slate-50/50"
                >
                  <Upload className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-900">Pilih file ekspor Live Sheet</p>
                  <p className="mt-1 text-xs text-slate-500">Format yang didukung: .xlsx, .xls, .csv</p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.xls,.csv"
                    className="hidden"
                    onChange={handleFileChange}
                  />
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-lg">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileSpreadsheet className="w-5 h-5 text-brand-600 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">{file.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {sheets.length} sheet · {currentSheet ? currentSheet.rows.length - 1 : 0} baris data
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setFile(null);
                        setSheets([]);
                      }}
                      className="text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer shrink-0"
                    >
                      Ganti File
                    </button>
                  </div>

                  {sheets.length > 1 && (
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Pilih Sheet:</label>
                      <select
                        value={selectedSheetIndex}
                        onChange={(e) => setSelectedSheetIndex(Number(e.target.value))}
                        className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-500 cursor-pointer"
                      >
                        {sheets.map((s, idx) => (
                          <option key={idx} value={idx}>
                            {s.name} ({s.rows.length - 1} baris)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {currentSheet && (
                    <div className="p-3 bg-brand-50/50 border border-brand-100 rounded-lg text-xs text-brand-900 space-y-1">
                      <p className="font-semibold">Informasi Pemetaan Kolom:</p>
                      <p className="text-slate-600">
                        Sistem akan otomatis mencocokkan kolom <strong className="text-slate-900">Nama Pengguna</strong>, <strong className="text-slate-900">Waktu Pengiriman</strong>, serta kolom pertanyaan formulir ({questions.length} pertanyaan aktif).
                      </p>
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={importing || loading || sheets.length === 0}
                      onClick={() => void handleImport()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-brand-600 hover:bg-brand-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                    >
                      {importing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      Mulai Penyelamatan Data
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

import { useState } from "react";
import { AlertCircle, Download, FileSpreadsheet } from "lucide-react";
import { downloadBlob } from "../utils/download";
import { useToast } from "./ui/useToast";

const REPORT_EXPORTS = [
  { key: "employees", label: "Employees CSV", url: "/reports/employees/?export=csv", file: "employees-report.csv" },
  { key: "attendance", label: "Attendance CSV", url: "/reports/attendance/?export=csv", file: "attendance-report.csv" },
  { key: "leaves", label: "Leaves CSV", url: "/reports/leaves/?export=csv", file: "leaves-report.csv" },
  { key: "payroll", label: "Payroll CSV", url: "/reports/payroll/?export=csv", file: "payroll-report.csv" },
];

export default function ReportExportCard({ compact = false }) {
  const [downloadingKey, setDownloadingKey] = useState(null);
  const [error, setError] = useState(null);
  const toast = useToast();

  async function handleExport(item) {
    setDownloadingKey(item.key);
    setError(null);
    try {
      await downloadBlob(item.url, item.file);
      toast.success(`Exported ${item.file}.`);
    } catch (err) {
      const detail = err?.response?.data?.detail;
      const msg = typeof detail === "string" ? detail : `Failed to export ${item.label}.`;
      setError(msg);
      toast.error(msg);
    } finally {
      setDownloadingKey(null);
    }
  }

  if (compact) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            <h2 className="text-xs font-semibold tracking-tight text-slate-900">
              CSV Report Exports
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {REPORT_EXPORTS.map((item) => (
              <button
                key={item.key}
                type="button"
                disabled={downloadingKey !== null}
                onClick={() => handleExport(item)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-indigo-200 hover:bg-indigo-50/50 hover:text-indigo-700 disabled:cursor-not-allowed disabled:opacity-55"
              >
                <Download className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                <span>{downloadingKey === item.key ? "Exporting…" : item.label}</span>
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div
            className="mt-2.5 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
            role="alert"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 ring-1 ring-indigo-200/70">
            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-slate-900">
              CSV Report Exports
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Download current organizational datasets as CSV.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {REPORT_EXPORTS.map((item) => (
            <button
              key={item.key}
              type="button"
              disabled={downloadingKey !== null}
              onClick={() => handleExport(item)}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:border-indigo-200 hover:bg-indigo-50/50 hover:text-indigo-700 disabled:cursor-not-allowed disabled:opacity-55"
            >
              <Download className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span>{downloadingKey === item.key ? "Exporting…" : item.label}</span>
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="border-t border-slate-100 px-5 py-3.5">
          <div
            className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
            role="alert"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        </div>
      )}
    </section>
  );
}

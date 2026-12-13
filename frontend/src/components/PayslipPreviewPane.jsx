import { useRef, useState } from "react";
import { AlertCircle, ArrowRight, Download, FileText, Minus, Plus, Printer } from "lucide-react";
import { usePdfBlob } from "../hooks/usePdfBlob";

export default function PayslipPreviewPane({
  payrollRow,
  downloading,
  onDownload,
  onNextEmployee,
  hasNext = false,
}) {
  const iframeRef = useRef(null);
  const [zoom, setZoom] = useState(100);
  const endpoint = payrollRow ? `/payroll/${payrollRow.id}/slip/?inline=1` : null;
  const { blobUrl, loading, error } = usePdfBlob(endpoint);

  function handlePrint() {
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.focus();
      iframeRef.current.contentWindow.print();
    } else if (blobUrl) {
      window.open(blobUrl, "_blank", "noopener,noreferrer");
    }
  }

  return (
    <section className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="border-b border-slate-200 px-5 py-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold tracking-tight text-slate-900">
              {payrollRow
                ? `Payslip Preview · ${payrollRow.employee_name || "Employee"}`
                : "Payslip Preview"}
            </h2>
            <p className="mt-0.5 truncate text-xs text-slate-500">
              {payrollRow
                ? `${payrollRow.period_label || `${payrollRow.period_month}/${payrollRow.period_year}`} · ReportLab PDF`
                : "Select a payroll row to preview the generated PDF payslip."}
            </p>
          </div>
        </div>

        {payrollRow && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={downloading}
              onClick={() => onDownload?.(payrollRow.id)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-55"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{downloading ? "Downloading…" : "Download PDF"}</span>
            </button>

            <button
              type="button"
              disabled={!blobUrl}
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-55"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Print</span>
            </button>

            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => setZoom((z) => Math.max(75, z - 25))}
                className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-600 transition-colors hover:bg-white"
              >
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <span className="px-2 font-mono text-[11px] tabular-nums text-slate-700">
                {zoom}%
              </span>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => setZoom((z) => Math.min(150, z + 25))}
                className="inline-flex h-7 w-7 items-center justify-center rounded text-slate-600 transition-colors hover:bg-white"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {hasNext && (
              <button
                type="button"
                onClick={onNextEmployee}
                className="ml-auto inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <span>Next Employee</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>

      <div className="flex min-h-[420px] flex-1 flex-col bg-slate-100/70 p-4">
        {!payrollRow ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center text-slate-500">
            <FileText className="h-8 w-8 text-slate-300" aria-hidden="true" />
            <p className="text-xs font-medium text-slate-700">No payslip selected</p>
            <p className="max-w-xs text-xs text-slate-500">
              Click any row in the payroll ledger to stream the live ReportLab PDF preview.
            </p>
          </div>
        ) : loading ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-xs text-slate-500">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-300 border-t-indigo-600" />
            <span>Rendering PDF preview…</span>
          </div>
        ) : error ? (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs font-medium text-rose-700"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : blobUrl ? (
          <div className="flex-1 overflow-auto rounded-lg border border-slate-200 bg-white shadow-xs">
            <iframe
              ref={iframeRef}
              title={`Payslip PDF preview for ${payrollRow.employee_name || payrollRow.id}`}
              src={blobUrl}
              className="h-[460px] w-full origin-top-left border-0"
              style={
                zoom !== 100
                  ? { transform: `scale(${zoom / 100})`, width: `${10000 / zoom}%` }
                  : undefined
              }
            />
          </div>
        ) : null}
      </div>
    </section>
  );
}

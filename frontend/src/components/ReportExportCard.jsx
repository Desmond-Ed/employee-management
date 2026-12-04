import { useState } from "react";
import { downloadBlob } from "../utils/download";

const REPORT_EXPORTS = [
  { key: "employees", label: "Employees CSV", url: "/reports/employees/?export=csv", file: "employees-report.csv" },
  { key: "attendance", label: "Attendance CSV", url: "/reports/attendance/?export=csv", file: "attendance-report.csv" },
  { key: "leaves", label: "Leaves CSV", url: "/reports/leaves/?export=csv", file: "leaves-report.csv" },
  { key: "payroll", label: "Payroll CSV", url: "/reports/payroll/?export=csv", file: "payroll-report.csv" },
];

export default function ReportExportCard() {
  const [downloadingKey, setDownloadingKey] = useState(null);
  const [error, setError] = useState(null);

  async function handleExport(item) {
    setDownloadingKey(item.key);
    setError(null);
    try {
      await downloadBlob(item.url, item.file);
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setError(typeof detail === "string" ? detail : `Failed to export ${item.label}.`);
    } finally {
      setDownloadingKey(null);
    }
  }

  return (
    <section className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">CSV Report Exports</h2>
          <p className="card-subtitle">Download current organizational datasets as CSV.</p>
        </div>
        <div className="btn-group">
          {REPORT_EXPORTS.map((item) => (
            <button
              key={item.key}
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={downloadingKey !== null}
              onClick={() => handleExport(item)}
            >
              {downloadingKey === item.key ? "Exporting…" : item.label}
            </button>
          ))}
        </div>
      </div>
      {error && (
        <div className="card-body">
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        </div>
      )}
    </section>
  );
}

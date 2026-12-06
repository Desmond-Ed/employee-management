import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { downloadBlob } from "../utils/download";
import ReportExportCard from "./ReportExportCard";

vi.mock("../utils/download", () => ({
  downloadBlob: vi.fn(),
}));

describe("ReportExportCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("triggers CSV exports using ?export=csv (never ?format=csv) and passes fallback filenames", async () => {
    downloadBlob.mockResolvedValue();

    render(<ReportExportCard />);

    const expectedExports = [
      ["Employees CSV", "/reports/employees/?export=csv", "employees-report.csv"],
      ["Attendance CSV", "/reports/attendance/?export=csv", "attendance-report.csv"],
      ["Leaves CSV", "/reports/leaves/?export=csv", "leaves-report.csv"],
      ["Payroll CSV", "/reports/payroll/?export=csv", "payroll-report.csv"],
    ];

    for (const [label, expectedUrl, expectedFilename] of expectedExports) {
      fireEvent.click(screen.getByRole("button", { name: label }));

      await waitFor(() => {
        expect(downloadBlob).toHaveBeenCalledWith(expectedUrl, expectedFilename);
      });
      expect(expectedUrl).toContain("?export=csv");
      expect(expectedUrl).not.toContain("format=csv");
    }
  });

  it("surfaces API detail errors cleanly when export fails", async () => {
    downloadBlob.mockRejectedValueOnce({
      response: { data: { detail: "Export permission denied." } },
    });

    render(<ReportExportCard />);

    fireEvent.click(screen.getByRole("button", { name: "Payroll CSV" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Export permission denied.");
    });
  });

  it("shows fallback error message when rejection has no detail string", async () => {
    downloadBlob.mockRejectedValueOnce(new Error("Network error"));

    render(<ReportExportCard />);

    fireEvent.click(screen.getByRole("button", { name: "Employees CSV" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Failed to export Employees CSV.");
    });
  });
});

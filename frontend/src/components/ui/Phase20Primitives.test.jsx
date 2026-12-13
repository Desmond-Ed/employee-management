import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePdfBlob } from "../../hooks/usePdfBlob";
import api from "../../services/api";
import BrandLogo from "./BrandLogo";
import CommandPalette from "./CommandPalette";
import ProgressRing from "./ProgressRing";

vi.mock("../../services/api", () => ({
  default: {
    get: vi.fn(),
  },
}));

function PdfHarness({ endpoint }) {
  const { blobUrl, loading, error } = usePdfBlob(endpoint);
  return (
    <div>
      {loading && <span>Loading PDF</span>}
      {error && <span role="alert">{error}</span>}
      {blobUrl && <a href={blobUrl}>PDF Ready</a>}
    </div>
  );
}

describe("Phase 20A Shared Primitives", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("ProgressRing renders progressbar semantics and tabular ratio text", () => {
    render(<ProgressRing value={8} max={12} label="Casual leave remaining" />);
    const bar = screen.getByRole("progressbar", { name: "Casual leave remaining" });
    expect(bar).toHaveAttribute("aria-valuenow", "8");
    expect(bar).toHaveAttribute("aria-valuemax", "12");
    expect(screen.getByText("8/12")).toBeInTheDocument();
  });

  it("usePdfBlob fetches PDF blob via api and revokes object URL on unmount", async () => {
    const createSpy = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:payslip-1");
    const revokeSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    api.get.mockResolvedValueOnce({ data: new Blob(["%PDF-1.4"], { type: "application/pdf" }) });

    const { unmount } = render(<PdfHarness endpoint="/payroll/7/slip/?inline=1" />);

    await waitFor(() => {
      expect(screen.getByRole("link", { name: "PDF Ready" })).toHaveAttribute(
        "href",
        "blob:payslip-1",
      );
    });
    expect(api.get).toHaveBeenCalledWith("/payroll/7/slip/?inline=1", { responseType: "blob" });

    unmount();
    expect(revokeSpy).toHaveBeenCalledWith("blob:payslip-1");
    createSpy.mockRestore();
    revokeSpy.mockRestore();
  });

  it("CommandPalette scopes routes and directory queries by role and toggles via Ctrl+K / Escape", async () => {
    api.get.mockImplementation((url) => {
      if (url === "/employees/") {
        return Promise.resolve({
          data: { results: [{ id: 1, name: "Ada Lovelace", employee_code: "EMP-001" }] },
        });
      }
      if (url === "/departments/") {
        return Promise.resolve({
          data: { results: [{ id: 1, name: "Engineering" }] },
        });
      }
      return Promise.resolve({ data: { results: [] } });
    });

    const onOpenChange = vi.fn();
    const { rerender } = render(
      <MemoryRouter>
        <CommandPalette open={false} onOpenChange={onOpenChange} role="admin" />
      </MemoryRouter>,
    );

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(onOpenChange).toHaveBeenCalledWith(true);

    rerender(
      <MemoryRouter>
        <CommandPalette open onOpenChange={onOpenChange} role="admin" />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
      expect(screen.getByText("Engineering")).toBeInTheDocument();
      expect(screen.getByText("Audit Log")).toBeInTheDocument();
    });

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("CommandPalette does not fetch directory or show Admin/HR routes for Employee role", () => {
    render(
      <MemoryRouter>
        <CommandPalette open onOpenChange={vi.fn()} role="employee" />
      </MemoryRouter>,
    );

    expect(api.get).not.toHaveBeenCalled();
    expect(screen.queryByText("Departments")).not.toBeInTheDocument();
    expect(screen.queryByText("Users")).not.toBeInTheDocument();
    expect(screen.queryByText("Audit Log")).not.toBeInTheDocument();
    expect(screen.getByText("Leaves")).toBeInTheDocument();
  });

  it("BrandLogo renders Horizon Layers SVG with unique gradient IDs across variants", () => {
    const { container } = render(
      <div>
        <BrandLogo size={32} variant="light" />
        <BrandLogo size={36} variant="dark" />
      </div>,
    );

    const svgs = container.querySelectorAll("svg");
    expect(svgs).toHaveLength(2);
    expect(svgs[0]).toHaveAttribute("width", "32");
    expect(svgs[1]).toHaveAttribute("width", "36");

    const gradientIds = Array.from(container.querySelectorAll("linearGradient")).map((el) =>
      el.getAttribute("id"),
    );
    expect(gradientIds).toHaveLength(4);
    expect(new Set(gradientIds).size).toBe(4);
  });
});

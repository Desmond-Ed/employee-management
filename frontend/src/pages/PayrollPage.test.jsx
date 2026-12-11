import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../components/ui/ToastProvider";
import api from "../services/api";
import PayrollPage from "./PayrollPage";

const mockUseAuth = vi.fn();

vi.mock("../hooks/useAuth", () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock("../services/api", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
  },
}));

const DRAFT_PERIOD = {
  id: 3,
  month: 12,
  year: 2026,
  start_date: "2026-12-01",
  end_date: "2026-12-31",
  status: "draft",
};

const SAMPLE_PAYROLL_LINE = {
  id: 91,
  period: 3,
  period_month: 12,
  period_year: 2026,
  period_status: "paid",
  employee_code: "EMP-001",
  employee_name: "Ada Lovelace",
  basic_salary: "5000.00",
  gross_salary: "5500.00",
  total_deductions: "500.00",
  net_salary: "5000.00",
  is_flagged: false,
  flag_reason: null,
};

const FLAGGED_PAYROLL_LINE = {
  ...SAMPLE_PAYROLL_LINE,
  id: 92,
  employee_code: "EMP-002",
  employee_name: "Grace Hopper",
  net_salary: "5650.00",
  is_flagged: true,
  flag_reason: "High Overtime Pay ($650.00)",
};

function setupRole(role) {
  mockUseAuth.mockReturnValue({
    user: { email: `${role}@ems.local`, role },
    role,
    logout: vi.fn(),
  });
}

function renderPayrollPage() {
  return render(
    <ToastProvider defaultDuration={0}>
      <MemoryRouter initialEntries={["/payroll"]}>
        <PayrollPage />
      </MemoryRouter>
    </ToastProvider>,
  );
}

describe("PayrollPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:payslip-preview");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    api.get.mockImplementation((url) => {
      if (url === "/notifications/unread-count/") {
        return Promise.resolve({ data: { unread_count: 0 } });
      }
      if (url === "/payroll/me/") {
        return Promise.resolve({ data: [SAMPLE_PAYROLL_LINE] });
      }
      if (url === "/payroll/periods/") {
        return Promise.resolve({
          data: { count: 1, next: null, results: [DRAFT_PERIOD] },
        });
      }
      if (url === "/payroll/") {
        return Promise.resolve({
          data: { count: 2, next: null, results: [SAMPLE_PAYROLL_LINE, FLAGGED_PAYROLL_LINE] },
        });
      }
      if (url.includes("/slip/?inline=1")) {
        return Promise.resolve({ data: new Blob(["%PDF-1.4"], { type: "application/pdf" }) });
      }
      return Promise.resolve({ data: [] });
    });
  });

  it("loads /payroll/me/ only for Employee role and hides period management controls", async () => {
    setupRole("employee");

    renderPayrollPage();

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith("/payroll/me/");
    });

    expect(api.get).not.toHaveBeenCalledWith("/payroll/periods/");
    expect(screen.queryByRole("button", { name: "Create Draft Period" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Generate" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
  });

  it("allows HR role to create via SlideOverDrawer and generate a draft period while hiding Delete", async () => {
    setupRole("hr");
    api.post.mockResolvedValueOnce({ data: { ...DRAFT_PERIOD, id: 4, month: 1, year: 2027 } });
    api.post.mockResolvedValueOnce({ data: { ...DRAFT_PERIOD, status: "processing" } });

    renderPayrollPage();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Generate" })).toBeInTheDocument();
    });

    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Create Draft Period" }));
    const drawer = screen.getByRole("dialog", { name: "Create Draft Payroll Period" });
    fireEvent.change(within(drawer).getByLabelText("Month (1–12)"), {
      target: { value: "1" },
    });
    fireEvent.change(within(drawer).getByLabelText("Year"), {
      target: { value: "2027" },
    });
    fireEvent.change(within(drawer).getByLabelText("Start Date"), {
      target: { value: "2027-01-01" },
    });
    fireEvent.change(within(drawer).getByLabelText("End Date"), {
      target: { value: "2027-01-31" },
    });
    fireEvent.click(within(drawer).getByRole("button", { name: "Save Draft Period" }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith("/payroll/periods/", {
        month: 1,
        year: 2027,
        start_date: "2027-01-01",
        end_date: "2027-01-31",
      });
    });

    fireEvent.click(screen.getByRole("button", { name: "Generate" }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith("/payroll/periods/3/generate/");
    });
  });

  it("requires ConfirmDialog confirmation before Admin deletes a draft payroll period", async () => {
    setupRole("admin");
    api.delete.mockResolvedValueOnce({});

    renderPayrollPage();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = screen.getByRole("dialog", { name: "Delete draft payroll period?" });
    expect(api.delete).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm Delete" }));

    await waitFor(() => {
      expect(api.delete).toHaveBeenCalledWith("/payroll/periods/3/");
    });
  });

  it("renders 3-step stepper, filters Flagged overtime rows, and streams live PDF preview", async () => {
    setupRole("hr");

    renderPayrollPage();

    await waitFor(() => {
      expect(screen.getByText("1. Attendance & Overtime")).toBeInTheDocument();
      expect(screen.getByText("2. Review Net Salaries")).toBeInTheDocument();
      expect(screen.getByText("3. Finalize & Generate PDFs")).toBeInTheDocument();
      expect(api.get).toHaveBeenCalledWith("/payroll/91/slip/?inline=1", { responseType: "blob" });
    });

    expect(screen.getByTitle("Payslip PDF preview for Ada Lovelace")).toHaveAttribute(
      "src",
      "blob:payslip-preview",
    );

    fireEvent.click(screen.getByRole("button", { name: "Flagged (1)" }));
    expect(screen.getByText("High Overtime Pay ($650.00)")).toBeInTheDocument();
    expect(screen.queryByText("EMP-001")).not.toBeInTheDocument();
  });
});

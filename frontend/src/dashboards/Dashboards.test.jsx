import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "../services/api";
import { downloadBlob } from "../utils/download";
import AdminDashboard from "./AdminDashboard";
import EmployeeDashboard from "./EmployeeDashboard";
import HRDashboard from "./HRDashboard";

const mockUseAuth = vi.fn();

vi.mock("../hooks/useAuth", () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock("../services/api", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
  },
}));

vi.mock("../utils/download", () => ({
  downloadBlob: vi.fn(),
}));

const ORG_SUMMARY = {
  employees: { active: 18, total: 20, inactive: 2 },
  departments: { total: 4 },
  attendance_today: { present: 15, absent: 1, half_day: 1, leave: 1 },
  leaves: { pending: 3, approved_this_month: 5 },
  payroll: {
    total_net_payroll: "95000.00",
    latest_period: { label: "Dec 2026", status: "paid" },
  },
  performance: { average_rating: 4.5, total_reviews: 12 },
  department_headcount: [
    { department_id: 1, department_name: "Engineering", count: 12, percentage: 66.7 },
    { department_id: 2, department_name: "Product", count: 6, percentage: 33.3 },
  ],
  who_is_out_today: [
    {
      employee_id: 9,
      full_name: "Sophia Patel",
      designation: "Product Designer",
      leave_type: "paid",
      return_date: "2026-12-14",
    },
  ],
  pending_approvals: [],
};

const EMPLOYEE_SUMMARY = {
  linked: true,
  employee: {
    name: "Ada Lovelace",
    designation: "Staff Engineer",
    department: "Engineering",
    employee_code: "EMP-001",
  },
  attendance_this_month: {
    checked_in_today: false,
    checked_out_today: false,
    days_present: 16,
    total_working_hours: "128.00",
  },
  unread_notifications: 2,
  pending_acknowledgements: 1,
  leave_balances: [
    { leave_type: "casual", year: 2026, allocated_days: 12, used_days: 2, remaining_days: 10 },
  ],
  latest_payroll: {
    id: 77,
    period_label: "Nov 2026",
    period_status: "paid",
    gross_salary: "6000.00",
    total_deductions: "600.00",
    net_salary: "5400.00",
  },
};

function setupRole(role) {
  mockUseAuth.mockReturnValue({
    user: { email: `${role}@ems.local`, role },
    role,
    logout: vi.fn(),
  });
}

describe("Role Dashboards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("AdminDashboard renders org KPI summary, CSV report exports, and recent audit log", async () => {
    setupRole("admin");
    api.get.mockImplementation((url) => {
      if (url === "/notifications/unread-count/") {
        return Promise.resolve({ data: { unread_count: 0 } });
      }
      if (url === "/reports/dashboard-summary/") {
        return Promise.resolve({ data: ORG_SUMMARY });
      }
      if (url === "/audit/") {
        return Promise.resolve({
          data: {
            results: [
              {
                id: 1,
                timestamp: "2026-12-06T10:00:00Z",
                actor_email: "admin@ems.local",
                action: "update",
                model_name: "Employee",
                object_repr: "Ada Lovelace",
              },
            ],
          },
        });
      }
      return Promise.resolve({ data: {} });
    });

    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <AdminDashboard />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("18 / 20")).toBeInTheDocument();
      expect(screen.getByText("Department Headcount")).toBeInTheDocument();
      expect(screen.getByText("Who Is Out Today")).toBeInTheDocument();
      expect(screen.getByText("Sophia Patel")).toBeInTheDocument();
      expect(screen.getByText("CSV Report Exports")).toBeInTheDocument();
      expect(screen.getByText("Recent Audit Log")).toBeInTheDocument();
      expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    });

    expect(screen.getByRole("button", { name: "Employees CSV" })).toBeInTheDocument();
  });

  it("HRDashboard renders org KPI summary, pending leave queue, and CSV report exports", async () => {
    setupRole("hr");
    api.get.mockImplementation((url) => {
      if (url === "/notifications/unread-count/") {
        return Promise.resolve({ data: { unread_count: 0 } });
      }
      if (url === "/reports/dashboard-summary/") {
        return Promise.resolve({ data: ORG_SUMMARY });
      }
      if (url === "/leaves/?status=pending") {
        return Promise.resolve({
          data: {
            results: [
              {
                id: 42,
                employee_name: "Grace Hopper",
                employee_code: "EMP-002",
                department_name: "Engineering",
                leave_type: "sick",
                start_date: "2026-12-08",
                end_date: "2026-12-09",
                days_requested: 2,
                reason: "Flu",
              },
            ],
          },
        });
      }
      return Promise.resolve({ data: {} });
    });
    api.patch.mockResolvedValueOnce({ data: { id: 42, status: "approved" } });

    render(
      <MemoryRouter initialEntries={["/hr"]}>
        <HRDashboard />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("18 / 20")).toBeInTheDocument();
      expect(screen.getByText("Pending Leave Requests")).toBeInTheDocument();
      expect(screen.getByText("Grace Hopper")).toBeInTheDocument();
      expect(screen.getByText("CSV Report Exports")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Approve" }));

    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith("/leaves/42/approve/");
    });
  });

  it("EmployeeDashboard renders only own KPIs/payslip and does not expose org-wide CSV report exports", async () => {
    setupRole("employee");
    api.get.mockImplementation((url) => {
      if (url === "/notifications/unread-count/") {
        return Promise.resolve({ data: { unread_count: 2 } });
      }
      if (url === "/reports/dashboard-summary/") {
        return Promise.resolve({ data: EMPLOYEE_SUMMARY });
      }
      return Promise.resolve({ data: {} });
    });
    downloadBlob.mockResolvedValueOnce();

    render(
      <MemoryRouter initialEntries={["/employee"]}>
        <EmployeeDashboard />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
      expect(screen.getByText("16 days")).toBeInTheDocument();
      expect(screen.getByText("Latest Finalized Payslip")).toBeInTheDocument();
      expect(screen.getByText("83% remaining")).toBeInTheDocument();
    });

    expect(screen.queryByText("CSV Report Exports")).not.toBeInTheDocument();
    expect(screen.queryByText("Department Headcount")).not.toBeInTheDocument();
    expect(screen.queryByText("Who Is Out Today")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Employees CSV" })).not.toBeInTheDocument();
    expect(screen.queryByText("Recent Audit Log")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Download Payslip PDF" }));

    await waitFor(() => {
      expect(downloadBlob).toHaveBeenCalledWith("/payroll/77/slip/", "payslip-77.pdf");
    });
  });
});

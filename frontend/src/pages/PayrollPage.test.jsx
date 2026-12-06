import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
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
};

function setupRole(role) {
  mockUseAuth.mockReturnValue({
    user: { email: `${role}@ems.local`, role },
    role,
    logout: vi.fn(),
  });
}

describe("PayrollPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
          data: { count: 1, next: null, results: [SAMPLE_PAYROLL_LINE] },
        });
      }
      return Promise.resolve({ data: [] });
    });
  });

  it("loads /payroll/me/ only for Employee role and hides period management controls", async () => {
    setupRole("employee");

    render(
      <MemoryRouter initialEntries={["/payroll"]}>
        <PayrollPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith("/payroll/me/");
    });

    expect(api.get).not.toHaveBeenCalledWith("/payroll/periods/");
    expect(screen.queryByRole("button", { name: "Generate" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
  });

  it("allows HR role to generate a draft period while hiding Admin-only Delete", async () => {
    setupRole("hr");
    api.post.mockResolvedValueOnce({ data: { ...DRAFT_PERIOD, status: "processing" } });

    render(
      <MemoryRouter initialEntries={["/payroll"]}>
        <PayrollPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Generate" })).toBeInTheDocument();
    });

    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Generate" }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith("/payroll/periods/3/generate/");
    });
  });

  it("allows Admin role to delete a draft payroll period", async () => {
    setupRole("admin");
    api.delete.mockResolvedValueOnce({});

    render(
      <MemoryRouter initialEntries={["/payroll"]}>
        <PayrollPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => {
      expect(api.delete).toHaveBeenCalledWith("/payroll/periods/3/");
    });
  });
});

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "../services/api";
import AttendancePage from "./AttendancePage";

const mockUseAuth = vi.fn();

vi.mock("../hooks/useAuth", () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock("../services/api", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
  },
}));

const DAILY_RECORD = {
  id: 21,
  employee_code: "EMP-001",
  employee_name: "Ada Lovelace",
  department_name: "Engineering",
  date: "2026-12-06",
  check_in: "2026-12-06T08:55:00Z",
  check_out: null,
  status: "present",
  working_hours: "0.00",
  overtime_hours: "0.00",
  location: "HQ Office",
};

const MONTHLY_ROW = {
  employee_id: 1,
  employee_code: "EMP-001",
  employee_name: "Ada Lovelace",
  department_name: "Engineering",
  present_days: 18,
  late_days: 1,
  absent_days: 0,
  total_working_hours: "144.00",
  total_overtime_hours: "4.50",
};

function setupRole(role) {
  mockUseAuth.mockReturnValue({
    user: { email: `${role}@ems.local`, role },
    role,
    logout: vi.fn(),
  });
}

describe("AttendancePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.get.mockImplementation((url) => {
      if (url === "/notifications/unread-count/") {
        return Promise.resolve({ data: { unread_count: 0 } });
      }
      if (url === "/attendance/me/") {
        return Promise.resolve({ data: [] });
      }
      if (url === "/attendance/") {
        return Promise.resolve({
          data: { count: 1, next: null, results: [DAILY_RECORD] },
        });
      }
      if (url === "/attendance/report/monthly/") {
        return Promise.resolve({ data: [MONTHLY_ROW] });
      }
      return Promise.resolve({ data: [] });
    });
  });

  it("allows Employee role to check in via POST /attendance/check-in/", async () => {
    setupRole("employee");
    api.post.mockResolvedValueOnce({ data: DAILY_RECORD });

    render(
      <MemoryRouter initialEntries={["/attendance"]}>
        <AttendancePage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("My Attendance History")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText("Location (optional)"), {
      target: { value: "HQ Office" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Check In" }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith("/attendance/check-in/", {
        location: "HQ Office",
      });
    });
    expect(screen.getByRole("status")).toHaveTextContent("Checked in for today.");
    expect(screen.getByLabelText("Live attendance timer")).toHaveTextContent("Checked In");
  });

  it("loads daily records for HR role and switches to Monthly Summary report", async () => {
    setupRole("hr");

    render(
      <MemoryRouter initialEntries={["/attendance"]}>
        <AttendancePage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Daily Attendance Records")).toBeInTheDocument();
      expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Monthly Summary" }));

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith(
        "/attendance/report/monthly/",
        expect.objectContaining({
          params: expect.objectContaining({
            month: expect.any(Number),
            year: expect.any(Number),
          }),
        }),
      );
      expect(screen.getByText("Monthly Attendance Summary")).toBeInTheDocument();
    });
  });
});

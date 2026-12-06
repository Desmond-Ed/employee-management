import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "../services/api";
import LeavesPage from "./LeavesPage";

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

const SAMPLE_BALANCE = {
  id: 1,
  leave_type: "casual",
  year: 2026,
  total_days: 12,
  used_days: 2,
  remaining_days: 10,
};

const SAMPLE_LEAVE = {
  id: 55,
  employee_name: "Ada Lovelace",
  department_name: "Engineering",
  leave_type: "casual",
  start_date: "2026-12-10",
  end_date: "2026-12-12",
  days: 3,
  reason: "Family trip",
  status: "pending",
};

function setupRole(role) {
  mockUseAuth.mockReturnValue({
    user: { email: `${role}@ems.local`, role },
    role,
    logout: vi.fn(),
  });
}

describe("LeavesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.get.mockImplementation((url) => {
      if (url === "/notifications/unread-count/") {
        return Promise.resolve({ data: { unread_count: 0 } });
      }
      if (url === "/leaves/balance/") {
        return Promise.resolve({ data: [SAMPLE_BALANCE] });
      }
      if (url === "/leaves/me/") {
        return Promise.resolve({ data: [SAMPLE_LEAVE] });
      }
      if (url === "/leaves/") {
        return Promise.resolve({
          data: { count: 1, next: null, previous: null, results: [SAMPLE_LEAVE] },
        });
      }
      if (url === "/employees/") {
        return Promise.resolve({
          data: { count: 1, next: null, results: [{ id: 1, employee_code: "EMP-001", name: "Ada Lovelace" }] },
        });
      }
      return Promise.resolve({ data: [] });
    });
  });

  it("loads balances and submits POST /leaves/ for Employee role", async () => {
    setupRole("employee");
    api.post.mockResolvedValueOnce({ data: SAMPLE_LEAVE });

    render(
      <MemoryRouter initialEntries={["/leaves"]}>
        <LeavesPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("My Leave History")).toBeInTheDocument();
      expect(screen.getByText("10")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText("Start Date"), {
      target: { value: "2026-12-15" },
    });
    fireEvent.change(screen.getByLabelText("End Date"), {
      target: { value: "2026-12-16" },
    });
    fireEvent.change(screen.getByLabelText("Reason"), {
      target: { value: "Rest" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply for Leave" }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith("/leaves/", {
        leave_type: "casual",
        start_date: "2026-12-15",
        end_date: "2026-12-16",
        reason: "Rest",
      });
    });
    expect(screen.getByText("Leave request submitted.")).toBeInTheDocument();
  });

  it("allows HR role to approve a pending leave via PATCH /leaves/{id}/approve/", async () => {
    setupRole("hr");
    api.patch.mockResolvedValueOnce({ data: { ...SAMPLE_LEAVE, status: "approved" } });

    render(
      <MemoryRouter initialEntries={["/leaves"]}>
        <LeavesPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Leave Requests")).toBeInTheDocument();
      expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Approve" }));

    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith("/leaves/55/approve/");
    });
  });
});

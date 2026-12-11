import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../components/ui/ToastProvider";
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

function renderLeavesPage() {
  return render(
    <ToastProvider defaultDuration={0}>
      <MemoryRouter initialEntries={["/leaves"]}>
        <LeavesPage />
      </MemoryRouter>
    </ToastProvider>,
  );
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
          data: {
            count: 1,
            next: null,
            results: [{ id: 1, employee_code: "EMP-001", name: "Ada Lovelace" }],
          },
        });
      }
      return Promise.resolve({ data: [] });
    });
  });

  it("loads visual balances and submits POST /leaves/ via SlideOverDrawer for Employee role", async () => {
    setupRole("employee");
    api.post.mockResolvedValueOnce({ data: SAMPLE_LEAVE });

    renderLeavesPage();

    await waitFor(() => {
      expect(screen.getByText("My Leave History")).toBeInTheDocument();
      expect(screen.getByRole("progressbar", { name: "casual leave remaining" })).toBeInTheDocument();
      expect(screen.getByText("10")).toBeInTheDocument();
      expect(screen.getByText("83%")).toBeInTheDocument();
    });
    expect(api.get).not.toHaveBeenCalledWith("/leaves/", expect.anything());

    fireEvent.click(screen.getByRole("button", { name: "Apply for Leave" }));
    const drawer = screen.getByRole("dialog", { name: "Apply for Leave" });

    fireEvent.change(within(drawer).getByLabelText("Start Date"), {
      target: { value: "2026-12-15" },
    });
    fireEvent.change(within(drawer).getByLabelText("End Date"), {
      target: { value: "2026-12-16" },
    });
    fireEvent.change(within(drawer).getByLabelText("Reason"), {
      target: { value: "Rest" },
    });
    fireEvent.click(within(drawer).getByRole("button", { name: "Submit Request" }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith("/leaves/", {
        leave_type: "casual",
        start_date: "2026-12-15",
        end_date: "2026-12-16",
        reason: "Rest",
      });
    });
    expect(screen.getAllByText("Leave request submitted.").length).toBeGreaterThan(0);
  });

  it("allows HR role to approve a pending leave and shows Team Availability Gantt overlap alerts", async () => {
    setupRole("hr");
    const todayIso = new Date().toISOString().slice(0, 10);
    api.get.mockImplementation((url, config) => {
      if (url === "/notifications/unread-count/") {
        return Promise.resolve({ data: { unread_count: 0 } });
      }
      if (url === "/leaves/" && config?.params?.status === "approved") {
        return Promise.resolve({
          data: {
            results: [
              {
                id: 81,
                employee: 1,
                employee_name: "Ada Lovelace",
                department_name: "Engineering",
                leave_type: "paid",
                start_date: todayIso,
                end_date: todayIso,
                status: "approved",
              },
              {
                id: 82,
                employee: 2,
                employee_name: "Grace Hopper",
                department_name: "Engineering",
                leave_type: "sick",
                start_date: todayIso,
                end_date: todayIso,
                status: "approved",
              },
            ],
          },
        });
      }
      if (url === "/leaves/") {
        return Promise.resolve({
          data: { count: 1, next: null, previous: null, results: [SAMPLE_LEAVE] },
        });
      }
      if (url === "/employees/") {
        return Promise.resolve({
          data: {
            count: 1,
            next: null,
            results: [{ id: 1, employee_code: "EMP-001", name: "Ada Lovelace" }],
          },
        });
      }
      return Promise.resolve({ data: [] });
    });
    api.patch.mockResolvedValueOnce({ data: { ...SAMPLE_LEAVE, status: "approved" } });

    renderLeavesPage();

    await waitFor(() => {
      expect(screen.getByText("Team Availability Timeline")).toBeInTheDocument();
      expect(screen.getByText(/Department overlap alert: Engineering/i)).toBeInTheDocument();
      expect(screen.getByText("Leave Requests")).toBeInTheDocument();
    });

    fireEvent.click(screen.getAllByRole("button", { name: "Approve" })[0]);

    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith("/leaves/55/approve/");
    });
  });
});

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../components/ui/ToastProvider";
import api from "../services/api";
import EmployeesPage from "./EmployeesPage";

const mockUseAuth = vi.fn();

vi.mock("../hooks/useAuth", () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock("../services/api", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

const SAMPLE_EMPLOYEE = {
  id: 11,
  employee_code: "EMP-011",
  name: "Grace Hopper",
  email: "grace@ems.local",
  department: 1,
  department_name: "Engineering",
  designation: "Staff Engineer",
  status: "active",
  salary: "120000.00",
  date_of_joining: "2024-03-01",
};

function setupRole(role) {
  mockUseAuth.mockReturnValue({
    user: { email: `${role}@ems.local`, role },
    role,
    logout: vi.fn(),
  });
}

function renderEmployeesPage() {
  return render(
    <ToastProvider defaultDuration={0}>
      <MemoryRouter initialEntries={["/employees"]}>
        <EmployeesPage />
      </MemoryRouter>
    </ToastProvider>,
  );
}

describe("EmployeesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.get.mockImplementation((url) => {
      if (url === "/notifications/unread-count/") {
        return Promise.resolve({ data: { unread_count: 0 } });
      }
      if (url === "/employees/me/") {
        return Promise.resolve({ data: SAMPLE_EMPLOYEE });
      }
      if (url === "/departments/") {
        return Promise.resolve({
          data: { count: 1, next: null, results: [{ id: 1, name: "Engineering" }] },
        });
      }
      if (url === "/employees/") {
        return Promise.resolve({
          data: { count: 1, next: null, previous: null, results: [SAMPLE_EMPLOYEE] },
        });
      }
      return Promise.resolve({ data: {} });
    });
  });

  it("loads /employees/me/ for Employee role and hides directory management controls", async () => {
    setupRole("employee");

    renderEmployeesPage();

    await waitFor(() => {
      expect(screen.getByText("My Employee Profile")).toBeInTheDocument();
      expect(screen.getByText("EMP-011")).toBeInTheDocument();
    });

    expect(api.get).toHaveBeenCalledWith("/employees/me/");
    expect(api.get).not.toHaveBeenCalledWith("/employees/", expect.anything());
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add Employee" })).not.toBeInTheDocument();
  });

  it("loads directory for HR role, opens SlideOverDrawer to create employee, and hides Delete", async () => {
    setupRole("hr");
    api.post.mockResolvedValueOnce({
      data: { ...SAMPLE_EMPLOYEE, id: 12, employee_code: "EMP-012", name: "Alan Turing" },
    });

    renderEmployeesPage();

    await waitFor(() => {
      expect(screen.getByText("Grace Hopper")).toBeInTheDocument();
    });

    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Add Employee" }));
    const drawer = screen.getByRole("dialog", { name: "Add Employee" });

    fireEvent.change(within(drawer).getByLabelText("Employee Code"), {
      target: { value: "EMP-012" },
    });
    fireEvent.change(within(drawer).getByLabelText("Full Name"), {
      target: { value: "Alan Turing" },
    });
    fireEvent.change(within(drawer).getByLabelText("Email"), {
      target: { value: "alan@ems.local" },
    });
    fireEvent.change(within(drawer).getByLabelText("Date of Joining"), {
      target: { value: "2026-01-15" },
    });
    fireEvent.change(within(drawer).getByLabelText("Salary"), {
      target: { value: "110000.00" },
    });
    fireEvent.click(within(drawer).getByRole("button", { name: "Create Employee" }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith("/employees/", {
        employee_code: "EMP-012",
        name: "Alan Turing",
        email: "alan@ems.local",
        phone: "",
        department: null,
        designation: "",
        date_of_joining: "2026-01-15",
        salary: "110000.00",
        status: "active",
      });
    });
  });

  it("requires ConfirmDialog confirmation before Admin deletes an employee", async () => {
    setupRole("admin");
    api.delete.mockResolvedValueOnce({});

    renderEmployeesPage();

    await waitFor(() => {
      expect(screen.getByText("Grace Hopper")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    const dialog = screen.getByRole("dialog", { name: "Delete employee?" });
    expect(api.delete).not.toHaveBeenCalled();

    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm Delete" }));

    await waitFor(() => {
      expect(api.delete).toHaveBeenCalledWith("/employees/11/");
    });
  });

  it("supports Table/Grid toggle, department filter chips, and 5-tab Employee Details dossier", async () => {
    setupRole("hr");
    api.get.mockImplementation((url) => {
      if (url === "/notifications/unread-count/") {
        return Promise.resolve({ data: { unread_count: 0 } });
      }
      if (url === "/departments/") {
        return Promise.resolve({
          data: { count: 1, next: null, results: [{ id: 1, name: "Engineering" }] },
        });
      }
      if (url === "/employees/") {
        return Promise.resolve({
          data: { count: 1, next: null, previous: null, results: [SAMPLE_EMPLOYEE] },
        });
      }
      if (url === "/leaves/balance/") {
        return Promise.resolve({
          data: [
            {
              leave_type: "paid",
              year: 2026,
              allocated_days: 15,
              used_days: 5,
              remaining_days: 10,
            },
          ],
        });
      }
      if (url === "/attendance/") {
        return Promise.resolve({
          data: {
            results: [
              { id: 1, date: "2026-12-10", working_hours: "8.00", overtime_hours: "0.00", status: "present" },
            ],
          },
        });
      }
      return Promise.resolve({ data: { results: [] } });
    });

    renderEmployeesPage();

    await waitFor(() => {
      expect(screen.getByText("Grace Hopper")).toBeInTheDocument();
    });

    // Switch to Grid view and back to Table view
    fireEvent.click(screen.getByRole("button", { name: "Grid" }));
    expect(screen.getByRole("button", { name: "Grid" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Table" }));

    // Click Department filter chip
    fireEvent.click(screen.getByRole("button", { name: "Engineering" }));
    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith("/employees/", { params: { department: "1" } });
    });

    // Open 5-tab Employee Details dossier
    fireEvent.click(screen.getByRole("button", { name: "View" }));
    const dossier = screen.getByRole("dialog", { name: "Employee Details" });
    await waitFor(() => {
      expect(within(dossier).getByText("Leave Balances & PTO")).toBeInTheDocument();
      expect(within(dossier).getByText("10 days remaining")).toBeInTheDocument();
    });

    // Switch to Attendance tab
    fireEvent.click(within(dossier).getByRole("tab", { name: "Attendance" }));
    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith("/attendance/", { params: { employee: 11 } });
      expect(within(dossier).getByText("2026-12-10")).toBeInTheDocument();
    });
  });
});

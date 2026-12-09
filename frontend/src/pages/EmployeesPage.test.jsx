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
});

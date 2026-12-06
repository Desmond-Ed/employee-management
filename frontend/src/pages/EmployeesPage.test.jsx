import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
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
  position: "Staff Engineer",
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

    render(
      <MemoryRouter initialEntries={["/employees"]}>
        <EmployeesPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("My Employee Profile")).toBeInTheDocument();
      expect(screen.getByText("EMP-011")).toBeInTheDocument();
    });

    expect(api.get).toHaveBeenCalledWith("/employees/me/");
    expect(api.get).not.toHaveBeenCalledWith("/employees/", expect.anything());
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    expect(screen.queryByText("Add Employee")).not.toBeInTheDocument();
  });

  it("loads directory for HR role with Edit but without Admin-only Delete", async () => {
    setupRole("hr");

    render(
      <MemoryRouter initialEntries={["/employees"]}>
        <EmployeesPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Grace Hopper")).toBeInTheDocument();
    });

    expect(screen.getByText("Add Employee")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
  });

  it("allows Admin role to delete an employee via DELETE /employees/{id}/", async () => {
    setupRole("admin");
    api.delete.mockResolvedValueOnce({});

    render(
      <MemoryRouter initialEntries={["/employees"]}>
        <EmployeesPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Grace Hopper")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => {
      expect(api.delete).toHaveBeenCalledWith("/employees/11/");
    });
  });
});

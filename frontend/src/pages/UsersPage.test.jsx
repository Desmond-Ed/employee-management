import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../components/ui/ToastProvider";
import api from "../services/api";
import UsersPage from "./UsersPage";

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

const ADMIN_ROW = {
  id: 1,
  email: "admin@ems.local",
  username: "admin",
  first_name: "Admin",
  last_name: "User",
  role: "admin",
  employee: null,
  is_active: true,
  date_joined: "2025-01-01T00:00:00Z",
};

const EMPLOYEE_ROW = {
  id: 2,
  email: "ada@ems.local",
  username: "ada",
  first_name: "Ada",
  last_name: "Lovelace",
  role: "employee",
  employee: 10,
  employee_code: "EMP-010",
  employee_name: "Ada Lovelace",
  is_active: true,
  date_joined: "2025-02-01T00:00:00Z",
};

function renderUsersPage() {
  return render(
    <ToastProvider defaultDuration={0}>
      <MemoryRouter initialEntries={["/users"]}>
        <UsersPage />
      </MemoryRouter>
    </ToastProvider>,
  );
}

describe("UsersPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue({
      user: { id: 1, email: "admin@ems.local", role: "admin" },
      role: "admin",
      logout: vi.fn(),
    });
    api.get.mockImplementation((url) => {
      if (url === "/notifications/unread-count/") {
        return Promise.resolve({ data: { unread_count: 0 } });
      }
      if (url === "/auth/users/") {
        return Promise.resolve({
          data: { count: 2, next: null, results: [ADMIN_ROW, EMPLOYEE_ROW] },
        });
      }
      if (url === "/employees/") {
        return Promise.resolve({
          data: {
            count: 1,
            next: null,
            results: [{ id: 10, employee_code: "EMP-010", name: "Ada Lovelace" }],
          },
        });
      }
      return Promise.resolve({ data: [] });
    });
  });

  it("disables self role-change and self deactivation on the current admin row", async () => {
    renderUsersPage();

    await waitFor(() => {
      expect(screen.getByText("ada@ems.local")).toBeInTheDocument();
    });

    expect(screen.getByText("You")).toBeInTheDocument();
    expect(screen.getByLabelText("Role for admin@ems.local")).toBeDisabled();
    expect(screen.getByLabelText("Role for ada@ems.local")).not.toBeDisabled();

    const deactivateButtons = screen.getAllByRole("button", { name: "Deactivate" });
    expect(deactivateButtons[0]).toBeDisabled();
    expect(deactivateButtons[1]).not.toBeDisabled();
  });

  it("creates a new user via SlideOverDrawer and POST /auth/users/", async () => {
    api.post.mockResolvedValueOnce({ data: { id: 3, email: "hr2@ems.local", role: "hr" } });

    renderUsersPage();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Create User" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Create User" }));
    const drawer = screen.getByRole("dialog", { name: "Create User Account" });

    fireEvent.change(within(drawer).getByLabelText("Email"), {
      target: { value: "hr2@ems.local" },
    });
    fireEvent.change(within(drawer).getByLabelText("Username"), {
      target: { value: "hr2" },
    });
    fireEvent.change(within(drawer).getByLabelText("Password"), {
      target: { value: "StrongPass#123" },
    });
    fireEvent.change(within(drawer).getByLabelText("First Name"), {
      target: { value: "Hannah" },
    });
    fireEvent.change(within(drawer).getByLabelText("Last Name"), {
      target: { value: "Reid" },
    });
    fireEvent.change(within(drawer).getByLabelText("Role"), {
      target: { value: "hr" },
    });
    fireEvent.click(within(drawer).getByRole("button", { name: "Save User" }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith("/auth/users/", {
        email: "hr2@ems.local",
        username: "hr2",
        password: "StrongPass#123",
        first_name: "Hannah",
        last_name: "Reid",
        role: "hr",
        employee: null,
      });
    });
  });

  it("updates another user's role and active status via PATCH /auth/users/{id}/", async () => {
    api.patch.mockResolvedValue({ data: { ...EMPLOYEE_ROW, role: "hr" } });

    renderUsersPage();

    await waitFor(() => {
      expect(screen.getByLabelText("Role for ada@ems.local")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText("Role for ada@ems.local"), {
      target: { value: "hr" },
    });

    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith("/auth/users/2/", { role: "hr" });
    });

    const deactivateButtons = screen.getAllByRole("button", { name: "Deactivate" });
    fireEvent.click(deactivateButtons[1]);

    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith("/auth/users/2/", { is_active: false });
    });
  });
});

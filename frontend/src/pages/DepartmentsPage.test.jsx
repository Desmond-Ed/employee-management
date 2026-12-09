import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../components/ui/ToastProvider";
import api from "../services/api";
import DepartmentsPage from "./DepartmentsPage";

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

const SAMPLE_DEPT = {
  id: 4,
  name: "Engineering",
  manager: 1,
  manager_name: "Ada Lovelace",
  employee_count: 12,
  budget: "250000.00",
};

function setupRole(role) {
  mockUseAuth.mockReturnValue({
    user: { email: `${role}@ems.local`, role },
    role,
    logout: vi.fn(),
  });
}

function renderDepartmentsPage() {
  return render(
    <ToastProvider defaultDuration={0}>
      <MemoryRouter initialEntries={["/departments"]}>
        <DepartmentsPage />
      </MemoryRouter>
    </ToastProvider>,
  );
}

describe("DepartmentsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.get.mockImplementation((url) => {
      if (url === "/notifications/unread-count/") {
        return Promise.resolve({ data: { unread_count: 0 } });
      }
      if (url === "/departments/") {
        return Promise.resolve({
          data: { count: 1, next: null, results: [SAMPLE_DEPT] },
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

  it("renders read-only directory for HR role without Admin create/edit/delete controls", async () => {
    setupRole("hr");

    renderDepartmentsPage();

    await waitFor(() => {
      expect(screen.getByText("Engineering")).toBeInTheDocument();
      expect(screen.getByText("Read-only department directory.")).toBeInTheDocument();
    });

    expect(api.get).not.toHaveBeenCalledWith("/employees/", expect.anything());
    expect(screen.queryByRole("button", { name: "Create Department" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
  });

  it("allows Admin role to create via SlideOverDrawer and delete after ConfirmDialog", async () => {
    setupRole("admin");
    api.post.mockResolvedValueOnce({ data: { id: 5, name: "Product", budget: "100000.00" } });
    api.delete.mockResolvedValueOnce({});

    renderDepartmentsPage();

    await waitFor(() => {
      expect(screen.getByText("Engineering")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Create Department" }));
    const drawer = screen.getByRole("dialog", { name: "Create Department" });

    fireEvent.change(within(drawer).getByLabelText("Department Name"), {
      target: { value: "Product" },
    });
    fireEvent.change(within(drawer).getByLabelText("Budget"), {
      target: { value: "100000.00" },
    });
    fireEvent.click(within(drawer).getByRole("button", { name: "Save Department" }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith("/departments/", {
        name: "Product",
        manager: null,
        budget: "100000.00",
      });
    });

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    const confirm = screen.getByRole("dialog", { name: "Delete department?" });
    expect(api.delete).not.toHaveBeenCalled();

    fireEvent.click(within(confirm).getByRole("button", { name: "Confirm Delete" }));

    await waitFor(() => {
      expect(api.delete).toHaveBeenCalledWith("/departments/4/");
    });
  });

  it("passes search query to GET /departments/", async () => {
    setupRole("hr");

    renderDepartmentsPage();

    await waitFor(() => {
      expect(screen.getByText("Engineering")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText("Search departments"), {
      target: { value: "Eng" },
    });

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith("/departments/", {
        params: { search: "Eng" },
      });
    });
  });
});

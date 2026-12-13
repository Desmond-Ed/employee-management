import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "../services/api";
import DashboardLayout from "./DashboardLayout";

const mockUseAuth = vi.fn();

vi.mock("../hooks/useAuth", () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock("../services/api", () => ({
  default: {
    get: vi.fn(),
  },
}));

function renderLayout(role) {
  mockUseAuth.mockReturnValue({
    user: { email: `${role}@ems.local` },
    role,
    logout: vi.fn(),
  });
  api.get.mockResolvedValueOnce({ data: { unread_count: 3 } });

  return render(
    <MemoryRouter initialEntries={[`/${role}`]}>
      <DashboardLayout title="Workspace">
        <div>Body</div>
      </DashboardLayout>
    </MemoryRouter>,
  );
}

describe("DashboardLayout RBAC navigation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows Departments, Users, and Audit Log for Admin plus unread badge", async () => {
    renderLayout("admin");
    expect(screen.getAllByText("Departments").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Users").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Audit Log").length).toBeGreaterThan(0);

    await waitFor(() => {
      expect(screen.getAllByLabelText("3 unread").length).toBeGreaterThan(0);
    });
  });

  it("shows Departments for HR but hides Users and Audit Log", () => {
    renderLayout("hr");
    expect(screen.getAllByText("Departments").length).toBeGreaterThan(0);
    expect(screen.queryByText("Users")).not.toBeInTheDocument();
    expect(screen.queryByText("Audit Log")).not.toBeInTheDocument();
  });

  it("hides Departments, Users, and Audit Log for Employee", () => {
    renderLayout("employee");
    expect(screen.queryByText("Departments")).not.toBeInTheDocument();
    expect(screen.queryByText("Users")).not.toBeInTheDocument();
    expect(screen.queryByText("Audit Log")).not.toBeInTheDocument();
  });

  it("opens and closes the mobile slide-over navigation drawer", () => {
    renderLayout("admin");
    expect(screen.queryByRole("dialog", { name: "Mobile navigation menu" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Open navigation menu" }));
    expect(screen.getByRole("dialog", { name: "Mobile navigation menu" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Close navigation menu" }));
    expect(screen.queryByRole("dialog", { name: "Mobile navigation menu" })).not.toBeInTheDocument();
  });

  it("renders a skip-to-main-content link and GitHub source link", () => {
    renderLayout("employee");
    const skipLink = screen.getByRole("link", { name: "Skip to main content" });
    expect(skipLink).toHaveAttribute("href", "#main-content");
    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");

    const githubLink = screen.getByRole("link", { name: "View source on GitHub" });
    expect(githubLink).toHaveAttribute(
      "href",
      "https://github.com/Desmond-Ed/employee-management",
    );
  });
});

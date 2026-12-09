import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LoginPage from "./LoginPage";

const mockUseAuth = vi.fn();

vi.mock("../hooks/useAuth", () => ({
  useAuth: () => mockUseAuth(),
}));

describe("LoginPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("submits credentials and redirects to the user's role home", async () => {
    const login = vi.fn().mockResolvedValueOnce({ email: "hr@ems.local", role: "hr" });
    mockUseAuth.mockReturnValue({ user: null, loading: false, login });

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/hr" element={<div>HR Dashboard Home</div>} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "hr@ems.local" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "Secret#123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(login).toHaveBeenCalledWith("hr@ems.local", "Secret#123");
      expect(screen.getByText("HR Dashboard Home")).toBeInTheDocument();
    });
  });

  it("shows an error alert when login fails", async () => {
    const login = vi.fn().mockRejectedValueOnce(new Error("401"));
    mockUseAuth.mockReturnValue({ user: null, loading: false, login });

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <LoginPage />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "bad@ems.local" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "wrong" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Invalid email or password.");
    });
  });

  it("redirects immediately when already authenticated", () => {
    mockUseAuth.mockReturnValue({
      user: { email: "admin@ems.local", role: "admin" },
      loading: false,
      login: vi.fn(),
    });

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/admin" element={<div>Admin Dashboard Home</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("Admin Dashboard Home")).toBeInTheDocument();
  });

  it("hides demo quick-fill buttons when VITE_DEMO_MODE is not true", () => {
    vi.stubEnv("VITE_DEMO_MODE", "false");
    mockUseAuth.mockReturnValue({ user: null, loading: false, login: vi.fn() });

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <LoginPage />
      </MemoryRouter>,
    );

    expect(screen.queryByText("Demo Accounts")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Admin/i })).not.toBeInTheDocument();
  });

  it("populates email and password when clicking a demo account button under VITE_DEMO_MODE=true", () => {
    vi.stubEnv("VITE_DEMO_MODE", "true");
    mockUseAuth.mockReturnValue({ user: null, loading: false, login: vi.fn() });

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <LoginPage />
      </MemoryRouter>,
    );

    expect(screen.getByText("Demo Accounts")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /HR/i }));
    expect(screen.getByLabelText("Email")).toHaveValue("hr@ems.local");
    expect(screen.getByLabelText("Password")).toHaveValue("DemoPassword#2026");

    fireEvent.click(screen.getByRole("button", { name: /Employee/i }));
    expect(screen.getByLabelText("Email")).toHaveValue("employee@ems.local");
    expect(screen.getByLabelText("Password")).toHaveValue("DemoPassword#2026");

    fireEvent.click(screen.getByRole("button", { name: /Admin/i }));
    expect(screen.getByLabelText("Email")).toHaveValue("admin@ems.local");
    expect(screen.getByLabelText("Password")).toHaveValue("DemoPassword#2026");
  });
});

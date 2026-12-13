import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

  it("shows waking-server progress banner when sign-in takes longer than 2 seconds", async () => {
    vi.useFakeTimers();
    try {
      let resolveLogin;
      const login = vi.fn().mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveLogin = resolve;
          }),
      );
      mockUseAuth.mockReturnValue({ user: null, loading: false, login });

      render(
        <MemoryRouter initialEntries={["/login"]}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/admin" element={<div>Admin Home</div>} />
          </Routes>
        </MemoryRouter>,
      );

      fireEvent.change(screen.getByLabelText("Email"), {
        target: { value: "admin@ems.local" },
      });
      fireEvent.change(screen.getByLabelText("Password"), {
        target: { value: "DemoPassword#2026" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

      act(() => {
        vi.advanceTimersByTime(3000);
      });

      expect(screen.getByRole("status")).toHaveTextContent(/Waking up the backend server/i);
      expect(screen.getByRole("button", { name: /Waking server/i })).toBeDisabled();

      await act(async () => {
        resolveLogin({ email: "admin@ems.local", role: "admin" });
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows a helpful cold-start error message on network or 503 failures", async () => {
    const netErr = Object.assign(new Error("Network Error"), { code: "ERR_NETWORK" });
    const login = vi.fn().mockRejectedValueOnce(netErr);
    mockUseAuth.mockReturnValue({ user: null, loading: false, login });

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <LoginPage />
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "admin@ems.local" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "DemoPassword#2026" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/waking up/i);
    });
  });

  it("toggles password visibility with accessible label", () => {
    mockUseAuth.mockReturnValue({ user: null, loading: false, login: vi.fn() });

    render(
      <MemoryRouter initialEntries={["/login"]}>
        <LoginPage />
      </MemoryRouter>,
    );

    const passwordInput = screen.getByLabelText("Password");
    expect(passwordInput).toHaveAttribute("type", "password");

    const toggleBtn = screen.getByRole("button", { name: "Show password" });
    fireEvent.click(toggleBtn);
    expect(passwordInput).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Hide password" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});

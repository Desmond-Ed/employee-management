import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LoginPage from "./LoginPage";

const mockUseAuth = vi.fn();

vi.mock("../hooks/useAuth", () => ({
  useAuth: () => mockUseAuth(),
}));

describe("LoginPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
});

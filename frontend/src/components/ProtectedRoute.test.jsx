import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import ProtectedRoute from "./ProtectedRoute";

const mockUseAuth = vi.fn();

vi.mock("../hooks/useAuth", () => ({
  useAuth: () => mockUseAuth(),
}));

function renderWithRouter(allowedRoles) {
  return render(
    <MemoryRouter initialEntries={["/secret"]}>
      <Routes>
        <Route path="/login" element={<div>Login Screen</div>} />
        <Route path="/unauthorized" element={<div>Unauthorized Screen</div>} />
        <Route
          path="/secret"
          element={
            <ProtectedRoute allowedRoles={allowedRoles}>
              <div>Protected Content</div>
            </ProtectedRoute>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("ProtectedRoute", () => {
  it("shows loading indicator while session is verifying", () => {
    mockUseAuth.mockReturnValue({ user: null, role: null, loading: true });
    renderWithRouter(["admin"]);
    expect(screen.getByText(/verifying session/i)).toBeInTheDocument();
  });

  it("redirects unauthenticated users to /login", () => {
    mockUseAuth.mockReturnValue({ user: null, role: null, loading: false });
    renderWithRouter(["admin"]);
    expect(screen.getByText("Login Screen")).toBeInTheDocument();
  });

  it("redirects users with disallowed role to /unauthorized", () => {
    mockUseAuth.mockReturnValue({
      user: { email: "emp@test.com" },
      role: "employee",
      loading: false,
    });
    renderWithRouter(["admin", "hr"]);
    expect(screen.getByText("Unauthorized Screen")).toBeInTheDocument();
  });

  it("renders children when user role is allowed", () => {
    mockUseAuth.mockReturnValue({
      user: { email: "admin@test.com" },
      role: "admin",
      loading: false,
    });
    renderWithRouter(["admin"]);
    expect(screen.getByText("Protected Content")).toBeInTheDocument();
  });
});

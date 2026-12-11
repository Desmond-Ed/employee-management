import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "../services/api";
import AuditLogPage from "./AuditLogPage";

vi.mock("../hooks/useAuth", () => ({
  useAuth: () => ({
    user: { email: "admin@ems.local" },
    role: "admin",
    logout: vi.fn(),
  }),
}));

vi.mock("../services/api", () => ({
  default: {
    get: vi.fn(),
  },
}));

const SAMPLE_AUDIT_RESPONSE = {
  count: 1,
  next: null,
  previous: null,
  results: [
    {
      id: 42,
      actor_email: "admin@ems.local",
      action: "update",
      model_name: "Employee",
      object_id: "7",
      object_repr: "EMP-007 — Jane Doe",
      changes: {
        salary: { old: "5000.00", new: "5500.00" },
      },
      timestamp: "2026-12-06T09:00:00Z",
    },
  ],
};

describe("AuditLogPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.get.mockImplementation((url) => {
      if (url === "/notifications/unread-count/") {
        return Promise.resolve({ data: { unread_count: 0 } });
      }
      return Promise.resolve({ data: SAMPLE_AUDIT_RESPONSE });
    });
  });

  it("loads audit events and expands field-level diffs", async () => {
    render(
      <MemoryRouter initialEntries={["/audit"]}>
        <AuditLogPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("EMP-007 — Jane Doe")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "1 field" }));
    expect(screen.getByText("PREVIOUS STATE (-)")).toBeInTheDocument();
    expect(screen.getByText("NEW STATE (+)")).toBeInTheDocument();
    expect(screen.getAllByText(/salary:/).length).toBe(2);
    expect(screen.getByText("5000.00")).toBeInTheDocument();
    expect(screen.getByText("5500.00")).toBeInTheDocument();
  });

  it("sends model_name and action filters via select and semantic action pills to /audit/", async () => {
    render(
      <MemoryRouter initialEntries={["/audit"]}>
        <AuditLogPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("EMP-007 — Jane Doe")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "DELETE" }));
    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith("/audit/", {
        params: { page: 1, action: "delete" },
      });
    });

    fireEvent.change(screen.getByLabelText("Model"), { target: { value: "Payroll" } });
    fireEvent.change(screen.getByLabelText("Action"), { target: { value: "create" } });

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith("/audit/", {
        params: { page: 1, model_name: "Payroll", action: "create" },
      });
    });
  });
});

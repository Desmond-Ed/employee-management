import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "../services/api";
import NotificationsPage from "./NotificationsPage";

const mockUseAuth = vi.fn();

vi.mock("../hooks/useAuth", () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock("../services/api", () => ({
  default: {
    get: vi.fn(),
    patch: vi.fn(),
  },
}));

const UNREAD_ITEM = {
  id: 101,
  notification_type: "leave_approved",
  message: "Your casual leave request was approved.",
  is_read: false,
  created_at: "2026-12-06T09:00:00Z",
};

const READ_ITEM = {
  id: 102,
  notification_type: "payroll_processed",
  message: "December payroll has been processed.",
  is_read: true,
  created_at: "2026-12-05T15:00:00Z",
};

describe("NotificationsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue({
      user: { email: "employee@ems.local", role: "employee" },
      role: "employee",
      logout: vi.fn(),
    });
    api.get.mockImplementation((url) => {
      if (url === "/notifications/unread-count/") {
        return Promise.resolve({ data: { unread_count: 1 } });
      }
      if (url === "/notifications/") {
        return Promise.resolve({
          data: { count: 2, next: null, results: [UNREAD_ITEM, READ_ITEM] },
        });
      }
      return Promise.resolve({ data: [] });
    });
  });

  it("loads inbox and filters by Unread Only", async () => {
    render(
      <MemoryRouter initialEntries={["/notifications"]}>
        <NotificationsPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Your casual leave request was approved.")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Unread Only" }));

    await waitFor(() => {
      expect(api.get).toHaveBeenCalledWith("/notifications/", {
        params: { is_read: "false" },
      });
    });
  });

  it("marks a single notification as read via PATCH /notifications/{id}/mark-read/", async () => {
    api.patch.mockResolvedValueOnce({ data: { ...UNREAD_ITEM, is_read: true } });

    render(
      <MemoryRouter initialEntries={["/notifications"]}>
        <NotificationsPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Mark read" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Mark read" }));

    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith("/notifications/101/mark-read/");
    });
  });

  it("marks all notifications as read via PATCH /notifications/mark-all-read/", async () => {
    api.patch.mockResolvedValueOnce({ data: { marked_read: 2 } });

    render(
      <MemoryRouter initialEntries={["/notifications"]}>
        <NotificationsPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Mark all read" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Mark all read" }));

    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith("/notifications/mark-all-read/");
      expect(screen.getByRole("status")).toHaveTextContent("Marked 2 notifications as read.");
    });
  });
});

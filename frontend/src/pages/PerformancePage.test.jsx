import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "../services/api";
import PerformancePage from "./PerformancePage";

const mockUseAuth = vi.fn();

vi.mock("../hooks/useAuth", () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock("../services/api", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
  },
}));

const SUBMITTED_REVIEW = {
  id: 31,
  employee_code: "EMP-001",
  employee_name: "Ada Lovelace",
  review_period: "2026 Q4",
  review_date: "2026-12-01",
  rating: 5,
  status: "submitted",
  reviewer_email: "hr@ems.local",
  goals: "Lead architecture migration",
  comments: "Outstanding delivery",
};

const DRAFT_REVIEW = {
  ...SUBMITTED_REVIEW,
  id: 32,
  status: "draft",
};

function setupRole(role) {
  mockUseAuth.mockReturnValue({
    user: { email: `${role}@ems.local`, role },
    role,
    logout: vi.fn(),
  });
}

describe("PerformancePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.get.mockImplementation((url) => {
      if (url === "/notifications/unread-count/") {
        return Promise.resolve({ data: { unread_count: 0 } });
      }
      if (url === "/performance/me/") {
        return Promise.resolve({ data: [SUBMITTED_REVIEW] });
      }
      if (url === "/performance/summary/") {
        return Promise.resolve({
          data: {
            total_reviews: 1,
            average_rating: 5,
            status_counts: { draft: 1, submitted: 0, acknowledged: 0 },
          },
        });
      }
      if (url === "/performance/") {
        return Promise.resolve({
          data: { count: 1, next: null, results: [DRAFT_REVIEW] },
        });
      }
      if (url === "/employees/") {
        return Promise.resolve({
          data: { count: 1, next: null, results: [{ id: 1, employee_code: "EMP-001", name: "Ada Lovelace" }] },
        });
      }
      return Promise.resolve({ data: [] });
    });
  });

  it("allows Employee role to acknowledge a submitted review via POST /performance/{id}/acknowledge/", async () => {
    setupRole("employee");
    api.post.mockResolvedValueOnce({ data: { ...SUBMITTED_REVIEW, status: "acknowledged" } });

    render(
      <MemoryRouter initialEntries={["/performance"]}>
        <PerformancePage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("2026 Q4")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Acknowledge/i }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith("/performance/31/acknowledge/");
    });
  });

  it("allows HR role to submit a draft review via POST /performance/{id}/submit/", async () => {
    setupRole("hr");
    api.post.mockResolvedValueOnce({ data: { ...DRAFT_REVIEW, status: "submitted" } });

    render(
      <MemoryRouter initialEntries={["/performance"]}>
        <PerformancePage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { level: 2, name: "Performance Reviews" }),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Submit to Employee" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Submit to Employee" }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith("/performance/32/submit/");
    });
  });
});

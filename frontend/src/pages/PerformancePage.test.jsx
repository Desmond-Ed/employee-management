import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../components/ui/ToastProvider";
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

function renderPerformancePage() {
  return render(
    <ToastProvider defaultDuration={0}>
      <MemoryRouter initialEntries={["/performance"]}>
        <PerformancePage />
      </MemoryRouter>
    </ToastProvider>,
  );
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

  it("allows Employee role to acknowledge a submitted review and hides Create Review", async () => {
    setupRole("employee");
    api.post.mockResolvedValueOnce({ data: { ...SUBMITTED_REVIEW, status: "acknowledged" } });

    renderPerformancePage();

    await waitFor(() => {
      expect(screen.getByText("2026 Q4")).toBeInTheDocument();
    });

    expect(screen.queryByRole("button", { name: "Create Review" })).not.toBeInTheDocument();
    expect(screen.queryByText("Performance Review Cycle Tracker")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Acknowledge/i }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith("/performance/31/acknowledge/");
    });
  });

  it("allows HR role to create via SlideOverDrawer, submit a draft review, and confirm deletion", async () => {
    setupRole("hr");
    api.post.mockResolvedValue({ data: { ...DRAFT_REVIEW, status: "submitted" } });
    api.delete.mockResolvedValueOnce({});

    renderPerformancePage();

    await waitFor(() => {
      expect(screen.getByText("Performance Review Cycle Tracker")).toBeInTheDocument();
      expect(screen.getByText("1. Draft")).toBeInTheDocument();
      expect(screen.getByText("2. Submitted")).toBeInTheDocument();
      expect(screen.getByText("3. Acknowledged")).toBeInTheDocument();
      expect(
        screen.getByRole("heading", { level: 2, name: "Performance Reviews" }),
      ).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Submit to Employee" })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Create Review" }));
    const drawer = screen.getByRole("dialog", { name: "Create Performance Review" });

    fireEvent.change(within(drawer).getByLabelText("Employee"), {
      target: { value: "1" },
    });
    fireEvent.change(within(drawer).getByLabelText("Review Period"), {
      target: { value: "2027 Q1" },
    });
    fireEvent.change(within(drawer).getByLabelText("Rating (1–5)"), {
      target: { value: "4" },
    });
    fireEvent.click(within(drawer).getByRole("button", { name: "Create Draft Review" }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        "/performance/",
        expect.objectContaining({
          employee: 1,
          review_period: "2027 Q1",
          rating: 4,
        }),
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "Submit to Employee" }));

    await waitFor(() => {
      expect(api.post).toHaveBeenCalledWith("/performance/32/submit/");
    });

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    const confirm = screen.getByRole("dialog", { name: "Delete performance review?" });
    expect(api.delete).not.toHaveBeenCalled();

    fireEvent.click(within(confirm).getByRole("button", { name: "Confirm Delete" }));

    await waitFor(() => {
      expect(api.delete).toHaveBeenCalledWith("/performance/32/");
    });
  });
});

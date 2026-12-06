import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "../services/api";
import ProfilePage from "./ProfilePage";

const mockUseAuth = vi.fn();

vi.mock("../hooks/useAuth", () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock("../services/api", () => ({
  default: {
    get: vi.fn(),
    patch: vi.fn(),
    post: vi.fn(),
  },
}));

function renderProfilePage(overrides = {}) {
  const updateUser = vi.fn();
  mockUseAuth.mockReturnValue({
    user: {
      id: 7,
      email: "ada@ems.local",
      username: "adalovelace",
      first_name: "Ada",
      last_name: "Byron",
      role: "employee",
    },
    role: "employee",
    logout: vi.fn(),
    updateUser,
    ...overrides,
  });
  api.get.mockResolvedValue({ data: { unread_count: 0 } });

  const result = render(
    <MemoryRouter initialEntries={["/profile"]}>
      <ProfilePage />
    </MemoryRouter>,
  );

  return { ...result, updateUser };
}

describe("ProfilePage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders read-only account summary and pre-populated name fields", () => {
    renderProfilePage();

    expect(screen.getByTestId("profile-email")).toHaveTextContent("ada@ems.local");
    expect(screen.getByTestId("profile-username")).toHaveTextContent("adalovelace");
    expect(screen.getByTestId("profile-role")).toHaveTextContent("Employee");
    expect(screen.getByLabelText("First name")).toHaveValue("Ada");
    expect(screen.getByLabelText("Last name")).toHaveValue("Byron");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
  });

  it("submits PATCH /auth/me/ via updateMe, syncs AuthContext, and clears success on edit", async () => {
    const updatedUser = {
      id: 7,
      email: "ada@ems.local",
      username: "adalovelace",
      first_name: "Augusta",
      last_name: "Lovelace",
      role: "employee",
    };
    api.patch.mockResolvedValueOnce({ data: updatedUser });

    const { updateUser } = renderProfilePage();

    fireEvent.change(screen.getByLabelText("First name"), {
      target: { value: "  Augusta  " },
    });
    fireEvent.change(screen.getByLabelText("Last name"), {
      target: { value: "  Lovelace  " },
    });
    const saveButton = screen.getByRole("button", { name: "Save changes" });
    expect(saveButton).not.toBeDisabled();
    fireEvent.click(saveButton);

    await waitFor(() => {
      expect(api.patch).toHaveBeenCalledWith("/auth/me/", {
        first_name: "Augusta",
        last_name: "Lovelace",
      });
    });

    expect(updateUser).toHaveBeenCalledWith(updatedUser);
    expect(screen.getByRole("status")).toHaveTextContent("Profile updated successfully.");

    fireEvent.change(screen.getByLabelText("First name"), {
      target: { value: "Ada" },
    });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("shows API error alert when PATCH /auth/me/ fails", async () => {
    api.patch.mockRejectedValueOnce({
      response: { data: { detail: "Profile service unavailable." } },
    });

    const { updateUser } = renderProfilePage();

    fireEvent.change(screen.getByLabelText("First name"), {
      target: { value: "Grace" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Profile service unavailable.");
    });
    expect(updateUser).not.toHaveBeenCalled();
  });

  it("opens the ChangePasswordModal when clicking Update password", () => {
    renderProfilePage();

    fireEvent.click(screen.getByRole("button", { name: "Update password" }));

    expect(screen.getByRole("dialog", { name: "Change Password" })).toBeInTheDocument();
  });
});

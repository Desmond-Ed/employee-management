import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "../services/api";
import ChangePasswordModal from "./ChangePasswordModal";

vi.mock("../services/api", () => ({
  default: {
    post: vi.fn(),
  },
}));

describe("ChangePasswordModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("blocks submit when new password and confirmation do not match", async () => {
    render(<ChangePasswordModal onClose={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("Current password"), {
      target: { value: "OldPassword#99" },
    });
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "NewStrong#Password99" },
    });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "Different#Password99" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));

    expect(screen.getByRole("alert")).toHaveTextContent("do not match");
    expect(api.post).not.toHaveBeenCalled();
  });

  it("submits valid password update and shows success alert", async () => {
    api.post.mockResolvedValueOnce({ data: { detail: "Password updated successfully." } });
    render(<ChangePasswordModal onClose={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("Current password"), {
      target: { value: "OldPassword#99" },
    });
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "NewStrong#Password99" },
    });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "NewStrong#Password99" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent("Password updated successfully.");
    });
    expect(api.post).toHaveBeenCalledWith("/auth/change-password/", {
      current_password: "OldPassword#99",
      new_password: "NewStrong#Password99",
    });
  });

  it("renders API error message on failure", async () => {
    api.post.mockRejectedValueOnce({
      response: { data: { current_password: ["Current password is incorrect."] } },
    });
    render(<ChangePasswordModal onClose={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("Current password"), {
      target: { value: "Wrong#Password1" },
    });
    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "NewStrong#Password99" },
    });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "NewStrong#Password99" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "current_password: Current password is incorrect.",
      );
    });
  });
});

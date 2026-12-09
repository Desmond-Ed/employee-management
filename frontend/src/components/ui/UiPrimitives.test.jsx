import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ConfirmDialog from "./ConfirmDialog";
import SlideOverDrawer from "./SlideOverDrawer";
import { ToastProvider } from "./ToastProvider";
import { useToast } from "./useToast";

function ToastHarness() {
  const { success, error } = useToast();
  return (
    <div>
      <button type="button" onClick={() => success("Employee created")}>
        Trigger Success
      </button>
      <button type="button" onClick={() => error("Request failed")}>
        Trigger Error
      </button>
    </div>
  );
}

describe("SaaS UI Primitives", () => {
  it("SlideOverDrawer renders when open and closes on button click or Escape", () => {
    const onClose = vi.fn();
    render(
      <SlideOverDrawer
        open
        onClose={onClose}
        title="Add Employee"
        subtitle="Create a new staff profile"
        footer={<button type="button">Save</button>}
      >
        <p>Drawer body</p>
      </SlideOverDrawer>,
    );

    expect(screen.getByRole("dialog", { name: "Add Employee" })).toBeInTheDocument();
    expect(screen.getByText("Drawer body")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Close drawer" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("ConfirmDialog fires onConfirm and onClose appropriately", () => {
    const onClose = vi.fn();
    const onConfirm = vi.fn();
    render(
      <ConfirmDialog
        open
        danger
        title="Delete employee?"
        description="This action cannot be undone."
        confirmLabel="Delete"
        onClose={onClose}
        onConfirm={onConfirm}
      />,
    );

    expect(screen.getByRole("dialog", { name: "Delete employee?" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("ToastProvider displays success/error toasts and dismisses them", () => {
    render(
      <ToastProvider defaultDuration={0}>
        <ToastHarness />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Trigger Success" }));
    expect(screen.getByRole("status")).toHaveTextContent("Employee created");

    fireEvent.click(screen.getByRole("button", { name: "Trigger Error" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Request failed");

    const dismissButtons = screen.getAllByRole("button", { name: "Dismiss notification" });
    fireEvent.click(dismissButtons[0]);
    expect(screen.queryByText("Employee created")).not.toBeInTheDocument();
  });
});

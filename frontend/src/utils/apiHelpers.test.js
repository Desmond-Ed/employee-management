import { describe, expect, it, vi } from "vitest";
import api from "../services/api";
import { extractApiError, fetchAllPages, unwrapRows } from "./apiHelpers";

vi.mock("../services/api", () => ({
  default: {
    get: vi.fn(),
  },
}));

describe("unwrapRows", () => {
  it("returns array directly when response is an array", () => {
    expect(unwrapRows([{ id: 1 }])).toEqual([{ id: 1 }]);
  });

  it("extracts results from DRF paginated payload", () => {
    expect(unwrapRows({ count: 2, results: [{ id: 1 }, { id: 2 }] })).toEqual([
      { id: 1 },
      { id: 2 },
    ]);
  });

  it("returns empty array for null/undefined", () => {
    expect(unwrapRows(null)).toEqual([]);
    expect(unwrapRows(undefined)).toEqual([]);
  });
});

describe("extractApiError", () => {
  it("returns detail string when present", () => {
    const err = { response: { data: { detail: "Forbidden." } } };
    expect(extractApiError(err, "Fallback")).toBe("Forbidden.");
  });

  it("formats field validation array", () => {
    const err = { response: { data: { new_password: ["Too common."] } } };
    expect(extractApiError(err, "Fallback")).toBe("new_password: Too common.");
  });

  it("omits prefix for non_field_errors", () => {
    const err = { response: { data: { non_field_errors: ["Dates overlap."] } } };
    expect(extractApiError(err, "Fallback")).toBe("Dates overlap.");
  });

  it("falls back when response data is missing", () => {
    expect(extractApiError({}, "Fallback")).toBe("Fallback");
  });
});

describe("fetchAllPages", () => {
  it("follows next links until null", async () => {
    api.get
      .mockResolvedValueOnce({ data: { results: [{ id: 1 }], next: "/employees/?page=2" } })
      .mockResolvedValueOnce({ data: { results: [{ id: 2 }], next: null } });

    const rows = await fetchAllPages("/employees/");
    expect(rows).toEqual([{ id: 1 }, { id: 2 }]);
    expect(api.get).toHaveBeenCalledTimes(2);
  });
});

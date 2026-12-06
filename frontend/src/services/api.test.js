import axios from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import api from "./api";

function make401Error(config) {
  const err = new Error("Unauthorized");
  err.config = config;
  err.response = { status: 401, data: { detail: "Token expired" } };
  err.isAxiosError = true;
  return err;
}

describe("api Axios JWT & refresh interceptors", () => {
  const originalAdapter = api.defaults.adapter;

  beforeEach(() => {
    localStorage.clear();
    // Keep pathname on /login so clearAuthAndRedirect does not trigger jsdom navigation errors.
    window.history.replaceState({}, "", "/login");
    vi.restoreAllMocks();
  });

  afterEach(() => {
    api.defaults.adapter = originalAdapter;
    localStorage.clear();
  });

  it("attaches Authorization Bearer header when access_token exists", async () => {
    localStorage.setItem("access_token", "initial-access-token");

    const adapter = vi.fn(async (config) => ({
      data: { ok: true },
      status: 200,
      statusText: "OK",
      headers: {},
      config,
    }));
    api.defaults.adapter = adapter;

    const response = await api.get("/employees/");

    expect(response.data).toEqual({ ok: true });
    expect(adapter).toHaveBeenCalledTimes(1);
    expect(adapter.mock.calls[0][0].headers.Authorization).toBe("Bearer initial-access-token");
  });

  it("refreshes once on 401, updates tokens, and replays concurrent requests with the new token", async () => {
    localStorage.setItem("access_token", "expired-access");
    localStorage.setItem("refresh_token", "valid-refresh");

    const refreshSpy = vi.spyOn(axios, "post").mockResolvedValueOnce({
      data: { access: "fresh-access", refresh: "rotated-refresh" },
    });

    const adapter = vi.fn(async (config) => {
      if (config.headers.Authorization === "Bearer expired-access") {
        throw make401Error(config);
      }
      return {
        data: { url: config.url, auth: config.headers.Authorization },
        status: 200,
        statusText: "OK",
        headers: {},
        config,
      };
    });
    api.defaults.adapter = adapter;

    const [res1, res2] = await Promise.all([api.get("/employees/"), api.get("/departments/")]);

    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(refreshSpy).toHaveBeenCalledWith(expect.stringMatching(/\/auth\/refresh\/$/), {
      refresh: "valid-refresh",
    });
    expect(localStorage.getItem("access_token")).toBe("fresh-access");
    expect(localStorage.getItem("refresh_token")).toBe("rotated-refresh");
    expect(res1.data).toEqual({ url: "/employees/", auth: "Bearer fresh-access" });
    expect(res2.data).toEqual({ url: "/departments/", auth: "Bearer fresh-access" });
    expect(adapter).toHaveBeenCalledTimes(4);
  });

  it("clears stored tokens on failed refresh and does not enter an infinite retry loop", async () => {
    localStorage.setItem("access_token", "expired-access");
    localStorage.setItem("refresh_token", "bad-refresh");

    const refreshFailure = new Error("Refresh rejected");
    const refreshSpy = vi.spyOn(axios, "post").mockRejectedValueOnce(refreshFailure);

    const adapter = vi.fn(async (config) => {
      throw make401Error(config);
    });
    api.defaults.adapter = adapter;

    await expect(api.get("/employees/")).rejects.toThrow("Refresh rejected");

    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(adapter).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("access_token")).toBeNull();
    expect(localStorage.getItem("refresh_token")).toBeNull();
  });

  it("bypasses refresh interceptor for /auth/login/ 401 errors", async () => {
    localStorage.setItem("refresh_token", "valid-refresh");
    const refreshSpy = vi.spyOn(axios, "post");

    const adapter = vi.fn(async (config) => {
      throw make401Error(config);
    });
    api.defaults.adapter = adapter;

    await expect(api.post("/auth/login/", { email: "a@b.com", password: "bad" })).rejects.toThrow(
      "Unauthorized",
    );

    expect(refreshSpy).not.toHaveBeenCalled();
    expect(adapter).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("refresh_token")).toBe("valid-refresh");
  });
});

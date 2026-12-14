import {afterEach, describe, expect, it, vi} from "vitest";
import {ApiError, apiFetch} from "../lib/api";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("apiFetch", () => {
  it("sends bearer auth and parses JSON responses", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ok: true}), {
        status: 200,
        headers: {"content-type": "application/json"},
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const data = await apiFetch<{ok: boolean}>("/api/session", "tok-123");
    expect(data).toEqual({ok: true});
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer tok-123");
  });

  it("raises structured ApiError for JSON error payloads", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({error: {code: "forbidden", message: "Insufficient role."}}),
          {status: 403}
        )
      )
    );

    await expect(apiFetch("/api/admin/staff", "tok")).rejects.toMatchObject({
      name: "Error",
      status: 403,
      code: "forbidden",
      message: "Insufficient role.",
    });
  });

  it("raises ApiError instead of SyntaxError on non-JSON gateway errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("<html>502 Bad Gateway</html>", {
          status: 502,
          statusText: "Bad Gateway",
        })
      )
    );

    try {
      await apiFetch("/api/session", "tok");
      expect.fail("expected apiFetch to throw");
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      const apiErr = error as ApiError;
      expect(apiErr.status).toBe(502);
      expect(apiErr.code).toBe("internal");
      expect(apiErr.message).toBe("Bad Gateway");
    }
  });
});

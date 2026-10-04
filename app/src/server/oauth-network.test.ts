import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { connect } from "cloudflare:sockets";
import { fetchClientMetadataResource } from "./oauth-network";

vi.mock("cloudflare:sockets", () => ({ connect: vi.fn() }));
const dnsFetch = vi.fn<typeof fetch>();
let sent: string;
let tls: {
  opened: Promise<{ remoteAddress: null; localAddress: null }>;
  closed: Promise<void>;
  close: ReturnType<typeof vi.fn<() => Promise<void>>>;
  readable: ReadableStream<Uint8Array>;
  writable: WritableStream<Uint8Array>;
};
const startTls = vi.fn();

function serve(response: string) {
  tls.readable = new ReadableStream({
    start(controller) {
      // Split framing and body across reads to exercise the incremental parser.
      for (let offset = 0; offset < response.length; offset += 13) {
        controller.enqueue(new TextEncoder().encode(response.slice(offset, offset + 13)));
      }
      controller.close();
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  sent = "";
  tls = {
    opened: Promise.resolve({ remoteAddress: null, localAddress: null }),
    closed: Promise.resolve(),
    close: vi.fn(async () => {}),
    readable: new ReadableStream(),
    writable: new WritableStream({
      write(chunk) {
        sent += new TextDecoder().decode(chunk);
      },
    }),
  };
  startTls.mockReturnValue(tls);
  vi.mocked(connect).mockReturnValue({ ...tls, startTls });
  vi.stubGlobal("fetch", dnsFetch);
  dnsFetch.mockImplementation(async (input) =>
    Response.json({
      Status: 0,
      Answer:
        new URL(String(input)).searchParams.get("type") === "A"
          ? [{ type: 1, data: "8.8.8.8" }]
          : [],
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("Worker CIMD transport", () => {
  it("pins the validated peer and preserves the TLS and HTTP hostname", async () => {
    serve("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 2\r\n\r\n{}");
    const response = await fetchClientMetadataResource("https://client.example/metadata.json", {
      headers: { "If-None-Match": "version-1" },
    });
    expect(await response.json()).toEqual({});
    expect(connect).toHaveBeenCalledWith(
      { hostname: "8.8.8.8", port: 443 },
      { secureTransport: "starttls" },
    );
    expect(startTls).toHaveBeenCalledWith({ expectedServerHostname: "client.example" });
    expect(sent).toContain("GET /metadata.json HTTP/1.1\r\n");
    expect(sent).toContain("host: client.example\r\n");
    expect(sent).toContain("if-none-match: version-1\r\n");
    expect(dnsFetch).toHaveBeenCalledTimes(2);
    expect(tls.close).toHaveBeenCalled();
  });

  it.each(["127.0.0.1", "10.0.0.1", "169.254.169.254", "::ffff:127.0.0.1", "2001:db8::1"])(
    "rejects a DNS answer containing a special-use address: %s",
    async (address) => {
      // Each lookup needs an independent Response body.
      dnsFetch.mockImplementation(async () =>
        Response.json({
          Status: 0,
          Answer: [
            { type: 1, data: "8.8.8.8" },
            { type: address.includes(":") ? 28 : 1, data: address },
          ],
        }),
      );
      await expect(fetchClientMetadataResource("https://client.example/metadata")).rejects.toThrow(
        "only public addresses",
      );
      expect(connect).not.toHaveBeenCalled();
    },
  );

  it.each([
    "http://client.example/metadata",
    "https://localhost/metadata",
    "https://user:password@client.example/metadata",
  ])("rejects unsafe metadata URLs before DNS: %s", async (url) => {
    await expect(fetchClientMetadataResource(url)).rejects.toThrow();
    expect(dnsFetch).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();
  });

  it("refuses redirects without fetching their target", async () => {
    serve("HTTP/1.1 302 Found\r\nLocation: https://127.0.0.1/private\r\n\r\n");
    await expect(fetchClientMetadataResource("https://client.example/metadata")).rejects.toThrow(
      "redirects are forbidden",
    );
    expect(dnsFetch).toHaveBeenCalledTimes(2);
    expect(tls.close).toHaveBeenCalled();
  });

  it("decodes chunked responses and handles conditional revalidation", async () => {
    serve("HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n2\r\n{}\r\n0\r\n\r\n");
    expect(
      await (await fetchClientMetadataResource("https://client.example/metadata")).json(),
    ).toEqual({});
    serve("HTTP/1.1 304 Not Modified\r\nETag: v1\r\n\r\n");
    expect((await fetchClientMetadataResource("https://client.example/metadata")).status).toBe(304);
  });

  it.each([
    "HTTP/1.1 200 OK\r\nContent-Length: 9999999\r\n\r\n",
    "HTTP/1.1 200 OK\r\nContent-Length: 10\r\n\r\n{}",
    "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\nContent-Length: 2\r\n\r\n{}",
  ])("fails closed on oversized, truncated, or ambiguous framing", async (response) => {
    serve(response);
    await expect(fetchClientMetadataResource("https://client.example/metadata")).rejects.toThrow();
    expect(tls.close).toHaveBeenCalled();
  });

  it("honors a pre-aborted request", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      fetchClientMetadataResource("https://8.8.8.8/metadata", { signal: controller.signal }),
    ).rejects.toThrow();
    expect(connect).not.toHaveBeenCalled();
  });
});

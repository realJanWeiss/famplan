import { connect } from "cloudflare:sockets";
import { classifyHost, isPublicRoutableHost } from "@better-auth/core/utils/host";
import type { ClientMetadataResourceFetch } from "@better-auth/oauth-provider";
import { Buffer } from "node:buffer";

const MAX_RESPONSE_BYTES = 64 * 1024;

async function resolvePublicAddresses(hostname: string, signal: AbortSignal) {
  const host = classifyHost(hostname);
  if (!isPublicRoutableHost(hostname)) throw new TypeError("Metadata host must be public");
  if (host.literal !== "fqdn") return [host.canonical];
  const answers = await Promise.all(
    ["A", "AAAA"].map(async (type) => {
      const url = new URL("https://cloudflare-dns.com/dns-query");
      url.searchParams.set("name", hostname);
      url.searchParams.set("type", type);
      const response = await fetch(url, {
        headers: { accept: "application/dns-json" },
        redirect: "error",
        signal,
      });
      if (!response.ok) throw new TypeError("Metadata DNS lookup failed");
      const result = (await response.json()) as {
        Status: number;
        Answer?: Array<{ type: number; data: string }>;
      };
      if (result.Status !== 0) throw new TypeError("Metadata DNS lookup failed");
      return (result.Answer ?? [])
        .filter((answer) => [1, 28].includes(answer.type))
        .map((answer) => answer.data);
    }),
  );
  const addresses = answers.flat();
  if (
    !addresses.length ||
    addresses.some(
      (address) => classifyHost(address).literal === "fqdn" || !isPublicRoutableHost(address),
    )
  )
    throw new TypeError("Metadata DNS must return only public addresses");
  return addresses;
}

// A bounded HTTP/1.1 reader for the pinned TLS connection. No redirects,
// connection pooling, re-resolution, compressed responses, or request bodies.
class HttpReader {
  private buffer = Buffer.alloc(0);
  private total = 0;
  constructor(private reader: ReadableStreamDefaultReader<Uint8Array>) {}

  private async more() {
    const { value, done } = await this.reader.read();
    if (done) throw new TypeError("Truncated metadata response");
    this.total += value.byteLength;
    if (this.total > MAX_RESPONSE_BYTES) throw new TypeError("Metadata response too large");
    this.buffer = Buffer.concat([this.buffer, value]);
  }

  async until(delimiter: string) {
    let end: number;
    while ((end = this.buffer.indexOf(delimiter)) < 0) await this.more();
    const result = this.buffer.subarray(0, end);
    this.buffer = this.buffer.subarray(end + delimiter.length);
    return result;
  }

  async bytes(length: number) {
    if (!Number.isSafeInteger(length) || length < 0 || length > MAX_RESPONSE_BYTES) {
      throw new TypeError("Invalid metadata response length");
    }
    while (this.buffer.length < length) await this.more();
    const result = this.buffer.subarray(0, length);
    this.buffer = this.buffer.subarray(length);
    return result;
  }

  async toEnd() {
    const chunks = [this.buffer];
    this.buffer = Buffer.alloc(0);
    while (true) {
      const { value, done } = await this.reader.read();
      if (done) return Buffer.concat(chunks);
      this.total += value.byteLength;
      if (this.total > MAX_RESPONSE_BYTES) throw new TypeError("Metadata response too large");
      chunks.push(Buffer.from(value));
    }
  }

  async response(method: string) {
    const header = (await this.until("\r\n\r\n")).toString("latin1");
    const [statusLine, ...lines] = header.split("\r\n");
    const match = /^HTTP\/1\.[01] (\d{3})(?: .*)?$/.exec(statusLine);
    if (!match) throw new TypeError("Invalid metadata HTTP response");
    const status = Number(match[1]);
    if (status < 200 || status >= 400) throw new TypeError("Metadata fetch failed");
    if (status >= 300 && status !== 304) throw new TypeError("Metadata redirects are forbidden");
    const headers = new Headers();
    for (const line of lines) {
      const colon = line.indexOf(":");
      if (colon < 1 || /^\s/.test(line)) throw new TypeError("Invalid metadata header");
      headers.append(line.slice(0, colon), line.slice(colon + 1).trim());
    }
    if (method === "HEAD" || [204, 205, 304].includes(status))
      return new Response(null, { status, headers });
    if (headers.has("content-encoding") && headers.get("content-encoding") !== "identity") {
      throw new TypeError("Compressed metadata is unsupported");
    }
    let body: Buffer;
    const transfer = headers.get("transfer-encoding");
    if (transfer) {
      if (transfer !== "chunked" || headers.has("content-length"))
        throw new TypeError("Invalid metadata framing");
      const chunks: Buffer[] = [];
      while (true) {
        const line = (await this.until("\r\n")).toString("ascii");
        if (!/^[0-9a-f]+(?:;[^\r\n]*)?$/i.test(line)) throw new TypeError("Invalid metadata chunk");
        const size = Number.parseInt(line, 16);
        if (!size) {
          // Consume the final empty line (or bounded trailers) before accepting.
          while ((await this.until("\r\n")).length) {
            /* trailers */
          }
          break;
        }
        chunks.push(await this.bytes(size));
        if ((await this.bytes(2)).toString() !== "\r\n")
          throw new TypeError("Invalid metadata chunk terminator");
      }
      body = Buffer.concat(chunks);
      headers.delete("transfer-encoding");
    } else if (headers.has("content-length")) {
      const length = headers.get("content-length")!;
      if (!/^\d+$/.test(length)) throw new TypeError("Invalid metadata response length");
      body = await this.bytes(Number(length));
    } else body = await this.toEnd();
    return new Response(new Uint8Array(body), { status, headers });
  }
}

/** Worker CIMD transport: resolve once, reject special-use IPs, pin the peer,
 * and retain the original hostname for SNI and certificate verification.
 * node:https in Workers uses fetch and ignores lookup/createConnection.
 */
export const fetchClientMetadataResource: ClientMetadataResourceFetch = async (input, init) => {
  const request = new Request(input, init);
  const url = new URL(request.url);
  if (url.protocol !== "https:" || url.username || url.password || url.hash)
    throw new TypeError("Metadata requires HTTPS");
  if (!["GET", "HEAD"].includes(request.method))
    throw new TypeError("Metadata requires GET or HEAD");
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]);
  const addresses = await resolvePublicAddresses(url.hostname, signal);
  signal.throwIfAborted();
  const plain = connect(
    { hostname: addresses[0], port: Number(url.port || 443) },
    { secureTransport: "starttls" },
  );
  let socket = plain;
  const abort = () => {
    void socket.close().catch(() => {});
  };
  signal.addEventListener("abort", abort, { once: true });
  // Observe connection errors even if abort wins before opened is awaited.
  void plain.closed.catch(() => {});
  try {
    await plain.opened;
    signal.throwIfAborted();
    socket = plain.startTls({ expectedServerHostname: url.hostname.replace(/^\[|\]$/g, "") });
    void socket.closed.catch(() => {});
    await socket.opened;
    signal.throwIfAborted();
    const headers = new Headers(request.headers);
    headers.set("host", url.host);
    headers.set("connection", "close");
    headers.set("accept-encoding", "identity");
    headers.delete("content-length");
    headers.delete("transfer-encoding");
    const writer = socket.writable.getWriter();
    await writer.write(
      new TextEncoder().encode(
        `${request.method} ${url.pathname}${url.search} HTTP/1.1\r\n` +
          [...headers].map(([name, value]) => `${name}: ${value}\r\n`).join("") +
          "\r\n",
      ),
    );
    writer.releaseLock();
    return await new HttpReader(socket.readable.getReader()).response(request.method);
  } finally {
    signal.removeEventListener("abort", abort);
    await socket.close().catch(() => {});
  }
};

export function connect(): never {
  throw new Error("Cloudflare sockets must be mocked in unit tests");
}

/**
 * What the request log keeps of a request: the method, the path and the address of the caller.
 * The query string is cut off. It can hold what a person searched for (a name, "visa", "NIF"), and that must never be written to a log.
 */
export function requestForLog(req: { method: string; url: string; ip: string }): { method: string; url: string; remoteAddress: string } {
  return { method: req.method, url: req.url.split('?')[0] ?? '', remoteAddress: req.ip };
}

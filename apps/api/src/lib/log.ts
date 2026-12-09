/**
 * The last part of these paths is a secret (a private CV link, the code in a CV's QR, the link of a reference, the short link to a marked copy).
 * Anyone who reads it can open the page.
 */
const SECRET_PATH = /^(\/v1\/(?:public\/(?:cv|trust|references)\/|companies\/mine\/private-view\/))[^/]+/;

/**
 * What the request log keeps of a request: the method, the path and the address of the caller.
 *  - The query string is cut off. It can hold what a person searched for (a name, "visa", "NIF"), and that must never be written to a log.
 *  - The secret in a private link is replaced, so a copy of the log cannot open anybody's CV.
 */
export function requestForLog(req: { method: string; url: string; ip: string }): { method: string; url: string; remoteAddress: string } {
  const path = req.url.split('?')[0] ?? '';
  return { method: req.method, url: path.replace(SECRET_PATH, '$1[secret]'), remoteAddress: req.ip };
}

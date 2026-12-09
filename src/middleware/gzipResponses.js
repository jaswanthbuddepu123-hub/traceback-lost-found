import { gzipSync } from "node:zlib";

function acceptsGzip(header = "") {
  const encodings = String(header).split(",").map((entry) => {
    const [name, ...parameters] = entry.trim().toLowerCase().split(";");
    const quality = parameters
      .map((parameter) => parameter.trim().match(/^q=([0-9.]+)$/)?.[1])
      .find((value) => value !== undefined);
    return [name, quality === undefined ? 1 : Number(quality)];
  });
  const explicit = encodings.find(([name]) => name === "gzip");
  return (explicit || encodings.find(([name]) => name === "*"))?.[1] > 0;
}

export function gzipResponses(req, res, next) {
  const shouldCompress = acceptsGzip(req.get("accept-encoding"));
  const originalSend = res.send.bind(res);

  res.send = function sendWithOptionalGzip(body) {
    const contentType = String(this.getHeader("Content-Type") || "");
    const isJson = /^application\/(?:[\w.-]+\+)?json(?:;|$)/i.test(contentType);
    if (!shouldCompress || !isJson || this.getHeader("Content-Encoding") ||
        this.statusCode === 204 || this.statusCode === 304) {
      return originalSend(body);
    }

    this.vary("Accept-Encoding");
    const payload = Buffer.isBuffer(body) ? body : Buffer.from(String(body ?? ""));
    if (payload.length < 1024) return originalSend(body);

    this.setHeader("Content-Encoding", "gzip");
    this.removeHeader("Content-MD5");
    return originalSend(gzipSync(payload));
  };

  next();
}

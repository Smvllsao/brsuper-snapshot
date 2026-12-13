import { timingSafeEqual } from "node:crypto";

const ALLOWED_METHODS = "GET,POST,OPTIONS";

export function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", ALLOWED_METHODS);
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  res.setHeader("Access-Control-Max-Age", "86400");
}

export function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(payload));
}

export function handleOptions(req, res) {
  if (req.method !== "OPTIONS") return false;
  res.statusCode = 204;
  res.end();
  return true;
}

export function readJson(req, maxBytes = 64 * 1024) {
  // Vercel may expose an already-parsed body depending on the runtime adapter.
  if (req.body !== undefined) {
    if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
      return Promise.resolve(req.body);
    }
    const rawBody = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : String(req.body || "");
    if (Buffer.byteLength(rawBody, "utf8") > maxBytes) {
      return Promise.reject(Object.assign(new Error("Payload muito grande."), { statusCode: 413 }));
    }
    if (!rawBody) return Promise.resolve({});
    try {
      return Promise.resolve(JSON.parse(rawBody));
    } catch {
      return Promise.reject(Object.assign(new Error("JSON inválido."), { statusCode: 400 }));
    }
  }

  return new Promise((resolve, reject) => {
    let raw = "";
    let size = 0;

    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      size += Buffer.byteLength(chunk, "utf8");
      if (size > maxBytes) {
        reject(Object.assign(new Error("Payload muito grande."), { statusCode: 413 }));
        req.destroy();
        return;
      }
      raw += chunk;
    });
    req.on("end", () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error("JSON inválido."), { statusCode: 400 }));
      }
    });
    req.on("error", reject);
  });
}

export function authorize(req) {
  const expected = process.env.SNAPSHOT_INGEST_TOKEN;
  const header = req.headers.authorization || "";
  const supplied = header.startsWith("Bearer ") ? header.slice(7).trim() : "";

  if (!expected || !supplied) return false;

  const a = Buffer.from(expected);
  const b = Buffer.from(supplied);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function requireMethod(req, res, method) {
  if (req.method === method) return true;
  sendJson(res, 405, { error: "method_not_allowed", allowed: method });
  return false;
}

export function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw Object.assign(new Error("Configuração do Supabase ausente na Vercel."), {
      statusCode: 503,
      code: "supabase_not_configured"
    });
  }
  return { url: url.replace(/\/$/, ""), key };
}

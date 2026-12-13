import { handleOptions, sendJson, setCors } from "../lib/http.js";

export default function handler(req, res) {
  setCors(res);
  if (handleOptions(req, res)) return;

  if (req.method !== "GET") {
    return sendJson(res, 405, { error: "method_not_allowed", allowed: "GET" });
  }

  return sendJson(res, 200, {
    status: "ok",
    service: "brsuper-snapshot-api",
    version: "0.2.0",
    configured: {
      supabase: Boolean(process.env.SUPABASE_URL &&
        (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)),
      ingestAuth: Boolean(process.env.SNAPSHOT_INGEST_TOKEN)
    }
  });
}

import {
  authorize, getSupabaseConfig, handleOptions, readJson, requireMethod, sendJson, setCors
} from "../../lib/http.js";
import { findSnapshot, updateSnapshot } from "../../lib/supabase.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function handler(req, res) {
  setCors(res);
  if (handleOptions(req, res)) return;
  if (!requireMethod(req, res, "POST")) return;

  if (!authorize(req)) {
    return sendJson(res, 401, { error: "unauthorized", message: "Token de ingestão inválido." });
  }

  try {
    getSupabaseConfig();
    const body = await readJson(req);
    const id = String(body.snapshotId || "");

    if (!UUID_RE.test(id)) {
      return sendJson(res, 400, { error: "invalid_snapshot_id" });
    }

    const snapshot = await findSnapshot(id);
    if (!snapshot) {
      return sendJson(res, 404, { error: "snapshot_not_found" });
    }
    if (snapshot.status === "ready") {
      return sendJson(res, 200, { snapshotId: id, status: "ready" });
    }

    if (body.htmlUploaded !== true ||
        (snapshot.manifest_path && body.manifestUploaded !== true)) {
      return sendJson(res, 400, {
        error: "uploads_incomplete",
        required: snapshot.manifest_path ? ["htmlUploaded", "manifestUploaded"] : ["htmlUploaded"]
      });
    }

    await updateSnapshot(id, {
      status: "ready",
      completed_at: new Date().toISOString()
    });

    return sendJson(res, 200, { snapshotId: id, status: "ready" });
  } catch (error) {
    console.error("[snapshot:complete]", error);
    return sendJson(res, error.statusCode || 500, {
      error: error.code || "snapshot_complete_failed",
      message: error.statusCode ? error.message : "Não foi possível concluir o snapshot."
    });
  }
}

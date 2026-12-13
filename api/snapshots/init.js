import { randomUUID } from "node:crypto";
import {
  authorize, getSupabaseConfig, handleOptions, readJson, requireMethod, sendJson, setCors
} from "../../lib/http.js";
import {
  createSignedUpload, ensureSnapshotBucket, insertSnapshot, MAX_FILE_BYTES
} from "../../lib/supabase.js";

function safeName(value) {
  const normalized = String(value || "snapshot")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
  return normalized || "snapshot";
}

function validBytes(value, required) {
  if (value === undefined || value === null) return !required;
  return Number.isSafeInteger(value) && value > 0 && value <= MAX_FILE_BYTES;
}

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
    const name = safeName(body.name);
    const sourceUrl = String(body.sourceUrl || "");
    let parsedUrl;

    try {
      parsedUrl = new URL(sourceUrl);
      if (!["http:", "https:"].includes(parsedUrl.protocol)) throw new Error("invalid protocol");
    } catch {
      return sendJson(res, 400, { error: "invalid_source_url" });
    }

    const hasManifest = Number.isSafeInteger(body.manifestBytes) &&
      body.manifestBytes > 0 && body.manifestBytes <= MAX_FILE_BYTES;

    if (!validBytes(body.htmlBytes, true) ||
        (body.manifestBytes !== undefined && body.manifestBytes !== null && !hasManifest)) {
      return sendJson(res, 400, {
        error: "invalid_file_size",
        maxBytes: MAX_FILE_BYTES
      });
    }

    const capturedAt = body.capturedAt ? new Date(body.capturedAt) : new Date();
    if (Number.isNaN(capturedAt.getTime())) {
      return sendJson(res, 400, { error: "invalid_captured_at" });
    }

    await ensureSnapshotBucket();

    const id = randomUUID();
    const htmlPath = `${id}/${name}.html`;
    const manifestPath = hasManifest
      ? `${id}/${name}.manifest.json`
      : null;

    const record = {
      id,
      name,
      source_url: sourceUrl.slice(0, 2048),
      source_host: parsedUrl.hostname.slice(0, 255),
      captured_at: capturedAt.toISOString(),
      extractor_version: String(body.extractorVersion || "unknown").slice(0, 32),
      status: "pending",
      html_path: htmlPath,
      manifest_path: manifestPath,
      html_bytes: body.htmlBytes,
      manifest_bytes: manifestPath ? body.manifestBytes : null
    };

    await insertSnapshot(record);

    const uploads = {
      html: await createSignedUpload(htmlPath, "text/html")
    };
    if (manifestPath) {
      uploads.manifest = await createSignedUpload(manifestPath, "application/json");
    }

    return sendJson(res, 201, {
      snapshotId: id,
      status: "pending",
      bucket: "snapshots",
      uploads
    });
  } catch (error) {
    console.error("[snapshot:init]", error);
    return sendJson(res, error.statusCode || 500, {
      error: error.code || "snapshot_init_failed",
      message: error.statusCode ? error.message : "Não foi possível iniciar o snapshot."
    });
  }
}

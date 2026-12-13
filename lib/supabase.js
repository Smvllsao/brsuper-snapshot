import { getSupabaseConfig } from "./http.js";

const BUCKET = "snapshots";
const MAX_FILE_BYTES = 25 * 1024 * 1024;

function headers(key, extra = {}) {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    ...extra
  };
}

async function supabaseRequest(path, options = {}) {
  const { url, key } = getSupabaseConfig();
  const response = await fetch(`${url}${path}`, {
    ...options,
    headers: headers(key, options.headers || {})
  });

  const text = await response.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = text; }
  }

  if (!response.ok) {
    const message = typeof data === "object" && data?.message
      ? data.message
      : `Supabase respondeu HTTP ${response.status}.`;
    throw Object.assign(new Error(message), {
      statusCode: 502,
      code: "supabase_request_failed",
      upstreamStatus: response.status
    });
  }

  return data;
}

export async function ensureSnapshotBucket() {
  const buckets = await supabaseRequest("/storage/v1/bucket");
  if (Array.isArray(buckets) && buckets.some((bucket) => bucket.id === BUCKET)) {
    return;
  }

  try {
    await supabaseRequest("/storage/v1/bucket", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: BUCKET,
        name: BUCKET,
        public: false,
        file_size_limit: MAX_FILE_BYTES,
        allowed_mime_types: ["text/html", "application/json"]
      })
    });
  } catch (error) {
    // Another concurrent request may have created the bucket after the list call.
    if (error.upstreamStatus !== 409) throw error;
  }
}

export async function createSignedUpload(path, contentType) {
  const { url } = getSupabaseConfig();
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  const result = await supabaseRequest(
    `/storage/v1/object/upload/sign/${BUCKET}/${encodedPath}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}"
    }
  );

  const signedUrl = result?.url?.startsWith("http")
    ? result.url
    : `${url}/storage/v1${result.url}`;

  if (!result?.url) {
    throw Object.assign(new Error("Supabase não retornou uma URL de upload."), {
      statusCode: 502,
      code: "signed_upload_url_missing"
    });
  }

  return { url: signedUrl, path, contentType };
}

export async function insertSnapshot(record) {
  return supabaseRequest("/rest/v1/snapshots?select=id,status,html_path,manifest_path", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Prefer: "return=representation"
    },
    body: JSON.stringify(record)
  });
}

export async function updateSnapshot(id, values) {
  const query = new URLSearchParams({ id: `eq.${id}` });
  return supabaseRequest(`/rest/v1/snapshots?${query}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Prefer: "return=representation"
    },
    body: JSON.stringify(values)
  });
}

export async function findSnapshot(id) {
  const query = new URLSearchParams({
    id: `eq.${id}`,
    select: "id,status,html_path,manifest_path,html_bytes,manifest_bytes"
  });
  const rows = await supabaseRequest(`/rest/v1/snapshots?${query}`);
  return Array.isArray(rows) ? rows[0] || null : null;
}

export async function getObjectInfo(path) {
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  return supabaseRequest(`/storage/v1/object/info/${BUCKET}/${encodedPath}`);
}

export { BUCKET, MAX_FILE_BYTES };

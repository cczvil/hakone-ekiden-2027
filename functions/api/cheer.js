// Cloudflare Pages Function: /api/cheer
// Backed by Cloudflare D1 binding `CHEER_DB` (database: hakone-cheer-db)

const VALID_TEAM_IDS = new Set([
  "aoyama",
  "kokugakuin",
  "juntendo",
  "waseda",
  "chuo",
  "komazawa",
  "josai",
  "soka",
  "teikyo",
  "nihon",
  "toyo",
  "chuogakuin",
  "tokai",
  "senshu",
  "nodai",
  "yamanashi",
  "daito",
  "kanagawa",
  "nittai",
  "hosei",
  "kanto-gakusei",
  "newyear",
]);

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

let _schemaReady = false;

function jsonResp(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function getCstDate() {
  const now = new Date(Date.now() + 8 * 3600 * 1000);
  return now.toISOString().slice(0, 10);
}

async function sha256Hex(str) {
  const buf = new TextEncoder().encode(str);
  const hash = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function ensureSchema(db) {
  if (_schemaReady) return;
  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS cheer_counts (
        kind TEXT NOT NULL,
        target_id TEXT NOT NULL,
        label TEXT NOT NULL,
        team_id TEXT NOT NULL,
        votes INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (kind, target_id)
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS cheer_dedupe (
        dedupe_key TEXT PRIMARY KEY,
        created_at TEXT NOT NULL
      )
    `),
  ]);
  _schemaReady = true;
}

async function fetchCounts(db) {
  const { results } = await db
    .prepare(
      "SELECT kind, target_id, label, team_id, votes FROM cheer_counts WHERE votes > 0 ORDER BY votes DESC, target_id ASC"
    )
    .all();
  const teams = {};
  const athletes = [];
  for (const row of results || []) {
    if (row.kind === "team") {
      teams[row.target_id] = Number(row.votes) || 0;
    } else if (row.kind === "athlete") {
      athletes.push({
        targetId: row.target_id,
        label: row.label,
        teamId: row.team_id,
        votes: Number(row.votes) || 0,
      });
    }
  }
  return { teams, athletes };
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestGet({ env }) {
  if (!env?.CHEER_DB) {
    return jsonResp(
      { ok: false, fallback: true, teams: {}, athletes: [], updatedAt: new Date().toISOString() },
      200,
      { "Cache-Control": "no-store" }
    );
  }
  try {
    await ensureSchema(env.CHEER_DB);
    const { teams, athletes } = await fetchCounts(env.CHEER_DB);
    return jsonResp(
      { ok: true, teams, athletes, updatedAt: new Date().toISOString() },
      200,
      { "Cache-Control": "public, max-age=10, stale-while-revalidate=20" }
    );
  } catch (err) {
    return jsonResp(
      { ok: false, fallback: true, error: String(err?.message || err), teams: {}, athletes: [] },
      200,
      { "Cache-Control": "no-store" }
    );
  }
}

export async function onRequestPost({ request, env }) {
  if (!env?.CHEER_DB) {
    return jsonResp({ ok: false, fallback: true, error: "CHEER_DB binding missing" }, 503);
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResp({ ok: false, error: "Invalid JSON body" }, 400);
  }

  const kind = String(body?.kind || "").trim();
  const teamId = String(body?.teamId || "").trim();
  const label = String(body?.label || "").trim();
  const rawTargetId = String(body?.targetId || "").trim();

  if (kind !== "team" && kind !== "athlete") {
    return jsonResp({ ok: false, error: "kind must be 'team' or 'athlete'" }, 400);
  }
  if (!VALID_TEAM_IDS.has(teamId)) {
    return jsonResp({ ok: false, error: "Invalid teamId" }, 400);
  }
  if (!label || label.length > 24) {
    return jsonResp({ ok: false, error: "label must be 1-24 characters" }, 400);
  }

  const targetId = kind === "team" ? teamId : rawTargetId;
  if (!targetId || targetId.length > 64) {
    return jsonResp({ ok: false, error: "targetId must be 1-64 characters" }, 400);
  }

  try {
    await ensureSchema(env.CHEER_DB);
    const ip =
      request.headers.get("CF-Connecting-IP") ||
      request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ||
      "unknown";
    const cstDate = getCstDate();
    const dedupeKey = await sha256Hex(`hakone2027|${cstDate}|${kind}|${targetId}|${ip}`);
    const nowIso = new Date().toISOString();

    const dedupeRes = await env.CHEER_DB.prepare(
      "INSERT OR IGNORE INTO cheer_dedupe (dedupe_key, created_at) VALUES (?, ?)"
    )
      .bind(dedupeKey, nowIso)
      .run();

    const inserted = (dedupeRes?.meta?.changes ?? 0) > 0;
    if (inserted) {
      await env.CHEER_DB.prepare(`
        INSERT INTO cheer_counts (kind, target_id, label, team_id, votes, updated_at)
        VALUES (?, ?, ?, ?, 1, ?)
        ON CONFLICT(kind, target_id) DO UPDATE SET
          votes = cheer_counts.votes + 1,
          label = excluded.label,
          team_id = excluded.team_id,
          updated_at = excluded.updated_at
      `)
        .bind(kind, targetId, label, teamId, nowIso)
        .run();
    }

    const { teams, athletes } = await fetchCounts(env.CHEER_DB);
    return jsonResp(
      { ok: true, alreadyVoted: !inserted, teams, athletes, updatedAt: nowIso },
      200,
      { "Cache-Control": "no-store" }
    );
  } catch (err) {
    return jsonResp({ ok: false, error: String(err?.message || err) }, 500);
  }
}

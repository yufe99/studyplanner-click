interface D1DatabaseLike {
  prepare(sql: string): D1PreparedStatementLike;
}

interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  run(): Promise<unknown>;
}

interface EventEnv {
  DB?: D1DatabaseLike;
  SHIPSITE_EVENT_VERSION?: string;
  SHIPSITE_DEPLOY_COMMIT?: string;
}

const SITE_VERSION_PATTERN = /^[A-Za-z0-9._-]{1,80}$/;
const COMMIT_PATTERN = /^[0-9a-f]{40}$/;
const EVENT_NAME_PATTERN = /^[a-z][a-z0-9_]{1,39}$/;
const SERVER_ONLY_NAMES = new Set([
  "checkout_started",
  "checkout_completed",
  "purchase",
  "refund",
  "paid_task",
  "checkout_error",
]);

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function trustedMarker(env: EventEnv): { site_version_id?: string; site_commit_sha?: string } {
  const version = env.SHIPSITE_EVENT_VERSION;
  if (version && SITE_VERSION_PATTERN.test(version)) {
    return { site_version_id: version };
  }
  const commit = env.SHIPSITE_DEPLOY_COMMIT;
  if (commit && COMMIT_PATTERN.test(commit)) {
    return { site_commit_sha: commit };
  }
  return {};
}

function safePath(value: unknown): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 512) return "/";
  if (!value.startsWith("/") || value.includes("\n") || value.includes("\r")) return "/";
  return value;
}

function safeProps(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const source = value as Record<string, unknown>;
  const props: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(source)) {
    if (!/^[a-z][a-z0-9_]{0,39}$/.test(key)) continue;
    if (typeof item === "string") {
      if (item.length <= 160) props[key] = item;
    } else if (typeof item === "number") {
      if (Number.isFinite(item)) props[key] = item;
    } else if (typeof item === "boolean") {
      props[key] = item;
    }
  }
  return props;
}

function eventId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return "evt_" + Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function onRequestPost(context: { request: Request; env: EventEnv }): Promise<Response> {
  if (!context.env.DB) return json({ error: "events database unavailable" }, 503);

  let body: unknown;
  try {
    body = await context.request.json();
  } catch {
    return json({ error: "invalid JSON" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ error: "invalid event" }, 400);
  }

  const input = body as Record<string, unknown>;
  const name = input.name;
  if (typeof name !== "string" || !EVENT_NAME_PATTERN.test(name)) {
    return json({ error: "invalid event name" }, 400);
  }
  if (SERVER_ONLY_NAMES.has(name)) {
    return json({ error: "server-only event" }, 400);
  }

  const props = safeProps(input.props);
  const marker = trustedMarker(context.env);
  if (marker.site_version_id) props.site_version_id = marker.site_version_id;
  if (marker.site_commit_sha) props.site_commit_sha = marker.site_commit_sha;
  delete props.site_commit_sha;
  if (!marker.site_version_id) delete props.site_version_id;

  const sid = typeof input.sid === "string" && /^[0-9a-f]{16}$/.test(input.sid) ? input.sid : null;
  const id = eventId();
  const occurredAt = new Date().toISOString();

  try {
    await context.env.DB.prepare(
      "INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)"
    )
      .bind(id, name, safePath(input.path), JSON.stringify(props), occurredAt, sid)
      .run();
  } catch {
    return json({ error: "event storage failed" }, 500);
  }

  return json({ ok: true, id });
}

import { createHmac } from "node:crypto";

/**
 * UserJot: feedback, roadmap and changelog. The widget runs in the dashboard, and agents
 * file feedback through POST /v1/feedback, so agents never hold the UserJot API token.
 * Docs: https://feedback.userjot.com/help/articles/signed-identity.md and
 * https://userjot.com/docs/api/openapi.json (POST /members/sync, POST /requests).
 */

export type UserJotConfig = {
  projectId: string;
  /** The Project secret. It signs the widget identity token. Server only. */
  secret?: string;
  /** A `uj_live_` API token. It lets agents file feedback. Server only. */
  apiToken?: string;
  /** The board that ideas and other feedback go to. */
  boardId?: string;
  /** The board that bug reports go to. Falls back to boardId. */
  bugBoardId?: string;
};

/** Null when UserJot is off: the dashboard then shows no widget. */
export function userJotConfig(env: Record<string, string | undefined> = process.env): UserJotConfig | null {
  const projectId = env.EMULY_USERJOT_PROJECT_ID?.trim();
  if (!projectId) return null;
  const pick = (value: string | undefined) => value?.trim() || undefined;
  return { projectId, secret: pick(env.EMULY_USERJOT_SECRET), apiToken: pick(env.EMULY_USERJOT_API_TOKEN),
    boardId: pick(env.EMULY_USERJOT_BOARD_ID), bugBoardId: pick(env.EMULY_USERJOT_BUG_BOARD_ID) };
}

export type FeedbackUser = { id: number; login: string; name: string | null; avatarUrl: string | null };

/** The same id in the widget token and in the API, so one person is one UserJot member. */
export const externalId = (user: FeedbackUser) => `emuly-${user.id}`;

function splitName(user: FeedbackUser) {
  const parts = (user.name?.trim() || user.login).split(/\s+/);
  return { first: parts[0], last: parts.slice(1).join(" ") || undefined };
}

const base64url = (value: string | Buffer) => Buffer.from(value).toString("base64url");

/** HS256 identity token for `uj.identify({ token })`. It lives 1 hour, the UserJot maximum. */
export function signIdentity(user: FeedbackUser, config: UserJotConfig, now = Date.now()): string | null {
  if (!config.secret) return null;
  const iat = Math.floor(now / 1000);
  const { first, last } = splitName(user);
  const payload = { sub: externalId(user), iss: config.projectId, aud: "userjot", iat, exp: iat + 3600,
    firstName: first, ...(last ? { lastName: last } : {}),
    ...(user.avatarUrl?.startsWith("https://") ? { avatar: user.avatarUrl } : {}),
    traits: { github_login: user.login } };
  const unsigned = `${base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }))}.${base64url(JSON.stringify(payload))}`;
  return `${unsigned}.${base64url(createHmac("sha256", config.secret).update(unsigned).digest())}`;
}

export type FeedbackKind = "bug" | "idea" | "other";
export type FeedbackInput = { title: string; body: string; kind: FeedbackKind };

/** Pure: check the agent's body. Throws a message that names the field. */
export function parseFeedback(value: Record<string, unknown>): FeedbackInput {
  const title = typeof value.title === "string" ? value.title.trim() : "";
  const body = typeof value.body === "string" ? value.body.trim() : "";
  const kind = value.kind ?? "other";
  if (!title || title.length > 200) throw Object.assign(new Error("title must be 1 to 200 characters."), { field: "title" });
  if (body.length > 10_000) throw Object.assign(new Error("body must be 10000 characters or fewer."), { field: "body" });
  if (kind !== "bug" && kind !== "idea" && kind !== "other") throw Object.assign(new Error("kind must be bug, idea or other."), { field: "kind" });
  return { title, body, kind };
}

const API = "https://api.userjot.com/v1";

/** Sync the member, then create the request on the board. Returns the public URL of the post. */
export async function submitFeedback(user: FeedbackUser, input: FeedbackInput, config: UserJotConfig,
  options: { client?: string; fetchImpl?: typeof fetch; idempotencyKey?: string } = {}): Promise<{ id: string; url: string | null }> {
  if (!config.apiToken || !config.boardId) throw new Error("UserJot API is not configured.");
  const call = options.fetchImpl ?? fetch;
  const headers = { authorization: `Bearer ${config.apiToken}`, "content-type": "application/json" };
  const { first, last } = splitName(user);
  const sync = await call(`${API}/members/sync`, { method: "POST", headers, signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({ external_id: externalId(user), first_name: first, last_name: last ?? null,
      avatar_url: user.avatarUrl?.startsWith("https://") ? user.avatarUrl : null, traits: { github_login: user.login } }) });
  if (!sync.ok) throw new Error(`UserJot member sync returned ${sync.status}.`);
  const label = input.kind === "bug" ? "Bug" : input.kind === "idea" ? "Idea" : "Feedback";
  const footer = `\n\n---\n${label} sent by an agent${options.client ? ` (${options.client.slice(0, 80)})` : ""} through the Emuly API.`;
  const created = await call(`${API}/requests`, { method: "POST", signal: AbortSignal.timeout(10_000),
    headers: { ...headers, ...(options.idempotencyKey ? { "idempotency-key": options.idempotencyKey } : {}) },
    body: JSON.stringify({ author: { external_id: externalId(user) }, board_id: input.kind === "bug" ? config.bugBoardId ?? config.boardId : config.boardId,
      title: input.title, body: `${input.body || input.title}${footer}` }) });
  if (!created.ok) throw new Error(`UserJot returned ${created.status}.`);
  const value = await created.json() as { request?: { id?: string; url?: string } };
  return { id: String(value.request?.id ?? ""), url: value.request?.url ?? null };
}

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { findRoute, routeKey, V1_API_SPEC } from "./v1-api-spec.ts";
import { indexBody, indexResponse, openApiDocument, openApiResponse } from "./v1-index.ts";
import { ERROR_CODES } from "./error-codes.ts";
import { parseFeedback } from "./feedback/userjot.ts";
import { DEVICE_PRESETS } from "./shared/device-presets.ts";
import { IDLE_MAX, IDLE_MIN } from "./shared/idle.ts";

const BASE = "https://emuly.example";
const SKILL = "content/skills/emuly-playbook";

function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? routeFiles(path) : name === "route.ts" ? [path] : [];
  });
}

/** Each route file as `/v1/phones/{}` with the methods it exports. Catch-alls keep their `[...x]` segment. */
const FILES = routeFiles("app/v1").map(file => {
  const path = file.replaceAll("\\", "/").replace(/^app/, "").replace(/\/route\.ts$/, "").replace(/\[(?!\.\.\.)[^\]]+\]/g, "{}");
  const source = readFileSync(file, "utf8");
  const methods = [...source.matchAll(/export (?:async function|const) (GET|POST|PUT|PATCH|DELETE)\b/g)].map(match => match[1]);
  return { path, methods };
});

test("each spec entry has a route file that exports its method", () => {
  for (const route of V1_API_SPEC) {
    const parts = route.path.split("/").map(part => part.startsWith("{") ? "{}" : part);
    // Longest file path that is the route itself, or a catch-all parent of it.
    const file = FILES.find(f => f.path === parts.join("/"))
      ?? FILES.find(f => f.path.includes("[...") && parts.join("/").startsWith(f.path.split("/[...")[0] + "/"));
    assert.ok(file, `${routeKey(route)} has no route file`);
    if (!file.path.includes("[...")) assert.ok(file.methods.includes(route.method), `${file.path} does not export ${route.method}`);
  }
});

test("each spec entry is listed once", () => {
  const keys = V1_API_SPEC.map(routeKey);
  assert.deepEqual(keys.filter((key, i) => keys.indexOf(key) !== i), []);
});

test("each docs link points to a skill file, and each error is a known code", () => {
  for (const route of V1_API_SPEC) {
    if (route.docs) assert.ok(existsSync(join(SKILL, route.docs)), `${routeKey(route)}: ${route.docs} does not exist`);
    for (const code of route.errors ?? []) assert.ok((ERROR_CODES as readonly string[]).includes(code), `${routeKey(route)}: ${code} is not in ERROR_CODES`);
  }
});

test("each example body uses only spec fields and has every required field", () => {
  for (const route of V1_API_SPEC.filter(r => r.example)) {
    const names = new Set(route.body?.map(f => f.name));
    for (const key of Object.keys(route.example!)) assert.ok(names.has(key), `${routeKey(route)}: example field ${key} is not in body`);
    for (const field of route.body ?? []) if (field.required) assert.ok(field.name in route.example!, `${routeKey(route)}: example lacks ${field.name}`);
  }
});

test("examples pass the handlers' own checks, and a missing field is named as in the spec", () => {
  const feedback = findRoute("POST /v1/feedback")!;
  assert.doesNotThrow(() => parseFeedback(feedback.example!));
  assert.throws(() => parseFeedback({}), (error: Error & { field?: string }) => feedback.body!.some(f => f.name === error.field && f.required));
  const create = findRoute("POST /v1/phones")!;
  const preset = create.body!.find(f => f.name === "device_preset")!;
  assert.deepEqual([...preset.values!], DEVICE_PRESETS.map(p => p.id));
  const idle = create.example!.idle_timeout_min as number;
  assert.ok(idle >= IDLE_MIN && idle <= IDLE_MAX);
});

test("findRoute takes real ids, templates and fixed choices", () => {
  assert.equal(findRoute("post /v1/phones/phone-a1b2/adb/")?.path, "/v1/phones/{id}/adb");
  assert.equal(findRoute("POST /v1/phones/{id}/adb")?.path, "/v1/phones/{id}/adb");
  assert.equal(findRoute("POST /v1/phones/x/recording/stop")?.method, "POST");
  assert.equal(findRoute("GET /v1/phones/x/recording/stop"), undefined);
  assert.equal(findRoute("bad"), undefined);
});

test("GET /v1 stays small and lists every route", () => {
  const text = JSON.stringify(indexBody(BASE));
  assert.ok(text.length < 8 * 1024, `the index is ${text.length} bytes`);
  assert.equal(indexBody(BASE).routes.length, V1_API_SPEC.length);
});

test("GET /v1 answers 304 to its own ETag, and ?route= gives one route or the nearest", async () => {
  const first = indexResponse(new Request(`${BASE}/v1`), BASE);
  assert.equal(first.status, 200);
  assert.equal(first.headers.get("cache-control"), "public, max-age=300");
  const again = indexResponse(new Request(`${BASE}/v1`, { headers: { "if-none-match": first.headers.get("etag")! } }), BASE);
  assert.equal(again.status, 304);
  const one = await indexResponse(new Request(`${BASE}/v1?route=${encodeURIComponent("POST /v1/phones/{id}/adb")}`), BASE).json();
  assert.equal(one.route, "POST /v1/phones/{id}/adb");
  assert.ok(one.example && one.docs.startsWith(`${BASE}/.well-known/skills/emuly-playbook/`));
  const miss = indexResponse(new Request(`${BASE}/v1?route=GET%20/v1/phonez`), BASE);
  assert.equal(miss.status, 404);
  assert.ok((await miss.json()).near.includes("GET /v1/phones"));
});

test("the OpenAPI file has a sound 3.1 structure", async () => {
  const doc = openApiDocument(BASE);
  assert.equal(doc.openapi, "3.1.0");
  const ids = new Set<string>();
  for (const [path, operations] of Object.entries(doc.paths)) {
    assert.ok(path.startsWith("/v1"));
    const braces = [...path.matchAll(/\{([^}]+)\}/g)].map(m => m[1]);
    for (const [method, raw] of Object.entries(operations)) {
      const op = raw as { operationId: string; responses: object; parameters?: { name: string; in: string }[] };
      assert.ok(["get", "post", "put", "patch", "delete"].includes(method));
      assert.ok(!ids.has(op.operationId), `duplicate operationId ${op.operationId}`);
      ids.add(op.operationId);
      assert.ok(Object.keys(op.responses).length);
      assert.deepEqual((op.parameters ?? []).filter(p => p.in === "path").map(p => p.name), braces, `${method} ${path}`);
    }
  }
  const text = JSON.stringify(doc);
  for (const [, ref] of text.matchAll(/"\$ref":"#\/([^"]+)"/g)) {
    const target = ref.split("/").reduce<unknown>((node, key) => (node as Record<string, unknown>)?.[key], doc);
    assert.ok(target, `$ref #/${ref} does not resolve`);
  }
  const response = openApiResponse(new Request(`${BASE}/v1/openapi.json`), BASE);
  assert.equal((await response.json()).openapi, "3.1.0");
});

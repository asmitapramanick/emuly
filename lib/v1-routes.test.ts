import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { nearRoutes, routeMethods, unknownRouteBody, v1Refusal, V1_ROUTES } from "./v1-routes.ts";

function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? routeFiles(path) : name === "route.ts" ? [path] : [];
  });
}

test("the route list covers every method that each app/v1 route file exports", () => {
  const listed = new Set(V1_ROUTES.map(route => route.replace(/\{[^}]+\}/g, "{}")));
  for (const file of routeFiles("app/v1")) {
    const dir = file.replaceAll("\\", "/").replace(/^app/, "").replace(/\/route\.ts$/, "");
    // Catch-alls and the recording actions are listed by hand.
    if (dir.includes("[...") || dir.includes("[action]")) continue;
    const path = dir.replace(/\[[^\]]+\]/g, "{}");
    const source = readFileSync(file, "utf8");
    const methods = [...source.matchAll(/export (?:async function|const) (GET|POST|PUT|PATCH|DELETE)\b/g)].map(match => match[1]);
    assert.ok(methods.length, file);
    for (const method of methods) assert.ok(listed.has(`${method} ${path}`), `${method} ${path} is missing from V1_ROUTES`);
  }
});

test("a wrong path names the nearest real routes", () => {
  assert.equal(nearRoutes("/v1/phones/phone-a1b2/screenshoot")[0], "GET /v1/phones/{id}/screenshot");
  assert.equal(nearRoutes("/v1/phone")[0].split(" ")[1], "/v1/phones");
  assert.ok(nearRoutes("/v1/phones/phone-a1b2/adb/uplod").includes("POST /v1/phones/{id}/adb/upload"));
  const body = unknownRouteBody("POST", "/v1/nope");
  assert.equal(body.error, "not_found");
  assert.equal(body.routes, V1_ROUTES);
});

test("routeMethods matches ids and fixed choices from V1_ROUTES", () => {
  assert.deepEqual(routeMethods("/v1/me"), ["GET"]);
  assert.deepEqual(routeMethods("/v1/phones/phone-a").sort(), ["DELETE", "GET"]);
  assert.deepEqual(routeMethods("/v1/phones/phone-a/recording/stop"), ["POST"]);
  assert.deepEqual(routeMethods("/v1/phones/phone-a/recording/notes"), ["GET"]);
  assert.deepEqual(routeMethods("/v1/phones/phone-a/agent-device-proxy/x"), []);
});

test("v1Refusal answers JSON where Next would send HTML or an empty body, and nothing else", () => {
  const encoded = v1Refusal("GET", "/v1/phones/%ZZ")!;
  assert.equal(encoded.status, 400);
  assert.equal(encoded.body.error, "invalid_input");
  const method = v1Refusal("PATCH", "/v1/me")!;
  assert.equal(method.status, 405);
  assert.deepEqual(method.body.allowed, ["GET"]);
  assert.equal(method.headers?.Allow, "GET");
  assert.equal(v1Refusal("GET", "/v1/me"), null);
  assert.equal(v1Refusal("HEAD", "/v1/me"), null, "Next answers HEAD itself");
  assert.equal(v1Refusal("POST", "/v1/nowhere"), null, "an unknown path goes on to the JSON 404");
});

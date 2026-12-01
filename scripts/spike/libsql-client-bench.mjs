// Spike only: compare @libsql/client (node) with @libsql/client/web against a DISPOSABLE Turso database.
// Credentials come from files and are never printed.
// Usage:
//   node libsql-client-bench.mjs cold <url-file> <token-file> [runs]   fresh Node process per run
//   node libsql-client-bench.mjs warm <url-file> <token-file> [n]      one process, repeated queries
//   node libsql-client-bench.mjs child <node|web> <scheme> <url-file> <token-file>   (internal)
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const [mode, ...args] = process.argv.slice(2);
const read = async f => (await readFile(f, "utf8")).trim();
const withScheme = (url, scheme) => url.replace(/^[a-z]+:\/\//, `${scheme}://`);
const load = async kind => {
  const t = performance.now();
  const mod = await import(kind === "web" ? "@libsql/client/web" : "@libsql/client");
  return { createClient: mod.createClient, importMs: performance.now() - t };
};
const stats = times => {
  const s = [...times].sort((a, b) => a - b);
  const q = p => +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(1);
  return { n: s.length, min: q(0), p50: q(0.5), p95: q(0.95), max: q(1) };
};
// Each config: client package + URL scheme. libsql:// is what production uses today.
// Both resolve libsql:// to HTTP in client 0.18. Turso refused wss:// with HTTP 400 in this test.
const CONFIGS = [["node", "libsql"], ["web", "libsql"]];

if (mode === "child") {
  const [kind, scheme, urlFile, tokenFile] = args;
  const t0 = performance.now();
  const { createClient, importMs } = await load(kind);
  const client = createClient({ url: withScheme(await read(urlFile), scheme), authToken: await read(tokenFile) });
  const t1 = performance.now();
  await client.execute("SELECT 1");
  const firstQueryMs = performance.now() - t1;
  client.close();
  console.log(JSON.stringify({ importMs, firstQueryMs, totalMs: performance.now() - t0, protocol: client.protocol }));
} else if (mode === "cold") {
  const [urlFile, tokenFile, runs = "20"] = args;
  const self = fileURLToPath(import.meta.url);
  const out = {};
  for (let i = 0; i < +runs; i++) {
    for (const [kind, scheme] of CONFIGS) { // interleave so network drift hits every config the same
      const r = JSON.parse(execFileSync(process.execPath, [self, "child", kind, scheme, urlFile, tokenFile]).toString());
      const key = `${kind}+${scheme} (${r.protocol})`;
      (out[key] ??= { importMs: [], firstQueryMs: [] }).importMs.push(r.importMs);
      out[key].firstQueryMs.push(r.firstQueryMs);
    }
  }
  for (const [k, v] of Object.entries(out)) console.log(k, "\n  import   ", stats(v.importMs), "\n  1st query", stats(v.firstQueryMs));
} else if (mode === "warm") {
  const [urlFile, tokenFile, n = "100"] = args;
  const url = await read(urlFile), authToken = await read(tokenFile);
  const clients = [];
  for (const [kind, scheme] of CONFIGS) {
    const { createClient } = await load(kind);
    const c = createClient({ url: withScheme(url, scheme), authToken });
    await c.execute("CREATE TABLE IF NOT EXISTS bench (id INTEGER PRIMARY KEY, v TEXT)");
    await c.execute("SELECT 1"); // warm the connection
    clients.push({ key: `${kind}+${scheme} (${c.protocol})`, c, t: { select: [], batch5: [], tx4: [] } });
  }
  const tests = {
    select: c => c.execute("SELECT 1"),
    batch5: c => c.batch(Array.from({ length: 5 }, (_, i) => ({ sql: "SELECT ?", args: [i] })), "read"),
    // Like lib/data/async-database.ts transaction(): interactive write tx, one round trip per statement.
    tx4: async c => {
      const tx = await c.transaction("write");
      try {
        await tx.execute({ sql: "INSERT INTO bench (v) VALUES (?)", args: ["x"] });
        await tx.execute("SELECT count(*) FROM bench");
        await tx.execute({ sql: "UPDATE bench SET v = ? WHERE id = last_insert_rowid()", args: ["y"] });
        await tx.commit();
      } finally { tx.close(); }
    },
  };
  for (let i = 0; i < +n; i++) {
    for (const [name, fn] of Object.entries(tests)) {
      for (const x of clients) { const t = performance.now(); await fn(x.c); x.t[name].push(performance.now() - t); }
    }
  }
  for (const x of clients) {
    console.log(x.key);
    for (const [name, times] of Object.entries(x.t)) console.log(" ", name.padEnd(7), stats(times));
    x.c.close();
  }
} else {
  console.error("mode must be cold, warm or child");
  process.exit(1);
}

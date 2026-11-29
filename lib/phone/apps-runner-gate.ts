import { runnerUpdateMessage } from "./phone-response.ts";

type Capabilities = { get(userId: number, id: string): Promise<string[]> };

/**
 * The Apps route's runner call. It reads the cached runner capabilities (not a /health call per
 * request or upload chunk) and refuses with runner_update_required when the runner is too old.
 */
export function appsRunnerGate<Path extends string, Options>(capabilities: Capabilities,
  apps: (userId: number, id: string, path: Path, options: Options) => Promise<Response>) {
  return async (userId: number, id: string, path: Path, options: Options): Promise<Response> => {
    const can = await capabilities.get(userId, id);
    if (!can.includes("apkUpload")) return Response.json({ error: runnerUpdateMessage(id, "Apps"), errorCode: "runner_update_required" }, { status: 503 });
    if (path.startsWith("/file-fetches") && !can.includes("fileFetch"))
      return Response.json({ error: runnerUpdateMessage(id, "File fetch"), errorCode: "runner_update_required" }, { status: 503 });
    return apps(userId, id, path, options);
  };
}

type RunnerRequest = (userId: number, id: string, path: "/screenshot" | "/ui", init: undefined,
  query: Record<string, string> | undefined, codespaceName?: string) => Promise<Response>;

/** Screenshot and ui reads. The handlers pass the codespace of the phone row they just checked, so the runner does not read it again. */
export function runnerReads(request: RunnerRequest) {
  return {
    screenshot: (userId: number, id: string, scale?: number, codespaceName?: string) =>
      request(userId, id, "/screenshot", undefined, scale === undefined ? undefined : { scale: String(scale) }, codespaceName),
    ui: (userId: number, id: string, all?: boolean, codespaceName?: string) =>
      request(userId, id, "/ui", undefined, all ? { all: "1" } : undefined, codespaceName),
  };
}

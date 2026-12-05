// Shared by the Vercel server and the edge Worker (workers/edge). Only node:crypto, which the
// Worker gets from Cloudflare's nodejs_compat. No other Node-only import may go in lib/edge/.
import { createHmac } from "node:crypto";
import { isCodespaceName } from "../../phone/runner/contracts.mjs";

/**
 * The phone key for one codespace. It comes from EMULY_DIRECT_SECRET, so Emuly stores no
 * key per phone. With no secret there is no key, and the runner keeps port 8791 closed.
 */
export function directPhoneKey(codespaceName: string, secret: string | undefined): string | undefined {
  if (!secret || secret.length < 32 || !isCodespaceName(codespaceName)) return undefined;
  return createHmac("sha256", secret).update(`emuly-direct-phone-v1:${codespaceName}`).digest("hex");
}

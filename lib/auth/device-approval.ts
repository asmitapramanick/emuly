import type { DatabaseQueries } from "../data/async-database.ts";
import { approveDeviceCode, denyDeviceCode } from "../data/agents.ts";
import { AGENT_DEVICE_MESSAGE, forbidAgent } from "./scope.ts";

export type DeviceActionResult = { ok: boolean; message: string };
type DeviceUser = { id: number; authKind?: "session" | "agent" };

/** A browser session approves a device login. An agent bearer key is never allowed to. */
export async function approveDeviceRequest(database: DatabaseQueries, user: DeviceUser,
  code: unknown, now = Date.now()): Promise<DeviceActionResult> {
  if (forbidAgent(user, AGENT_DEVICE_MESSAGE, "/link")) return { ok: false, message: AGENT_DEVICE_MESSAGE };
  switch (await approveDeviceCode(database, code, user.id, now)) {
    case "approved": return { ok: true, message: "Approved. You can go back to your agent." };
    case "expired": return { ok: false, message: "This code expired. Ask your agent for a new link." };
    case "denied": return { ok: false, message: "This sign-in request was already denied." };
    case "used": return { ok: false, message: "This code was already used." };
    default: return { ok: false, message: "That code doesn't match a sign-in request." };
  }
}

/** A browser session denies a pending device login. An agent bearer key is never allowed to. */
export async function denyDeviceRequest(database: DatabaseQueries, user: DeviceUser,
  code: unknown, now = Date.now()): Promise<DeviceActionResult> {
  if (forbidAgent(user, AGENT_DEVICE_MESSAGE, "/link")) return { ok: false, message: AGENT_DEVICE_MESSAGE };
  switch (await denyDeviceCode(database, code, now)) {
    case "denied": return { ok: true, message: "Denied. Your agent was not connected." };
    case "expired": return { ok: false, message: "This code expired. Ask your agent for a new link." };
    case "approved": return { ok: false, message: "This sign-in request was already approved." };
    case "used": return { ok: false, message: "This code was already used." };
    default: return { ok: false, message: "That code doesn't match a sign-in request." };
  }
}

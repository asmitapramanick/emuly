"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "../../lib/auth/auth";
import { approveDeviceRequest, denyDeviceRequest, type DeviceActionResult } from "../../lib/auth/device-approval";
import { asyncDb } from "../../lib/data/async-db";

export type { DeviceActionResult };

/** A browser session approves a device login. An agent bearer key is never allowed to. */
export async function approveDevice(_previous: DeviceActionResult, form: FormData): Promise<DeviceActionResult> {
  const result = await approveDeviceRequest(asyncDb(), await requireUser(), form.get("code"));
  revalidatePath("/link");
  return result;
}

/** A browser session denies a pending device login. */
export async function denyDevice(_previous: DeviceActionResult, form: FormData): Promise<DeviceActionResult> {
  const result = await denyDeviceRequest(asyncDb(), await requireUser(), form.get("code"));
  revalidatePath("/link");
  return result;
}

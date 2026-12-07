import { redirect } from "next/navigation";

/** /app/settings has no page of its own: send it to the first tab. */
export default function SettingsIndex(): never {
  redirect("/app/settings/hours");
}

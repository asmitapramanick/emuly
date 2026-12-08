import { ConsoleLoading } from "@/components/ui/console-loading";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "../../lib/auth/auth";
import s from "../../components/console.module.css";
import { asyncDb } from "../../lib/data/async-db";
import { unreadAutoStops } from "../../lib/shared/hours";
import { AutoStopNotice } from "@/components/shell/auto-stop-notice";
import { webhookControl } from "../../lib/webhooks/webhook-control";
import { signIdentity, userJotConfig } from "../../lib/feedback/userjot";
import { UserJotWidget } from "@/components/shell/userjot-widget";
import { UpdateEdge } from "@/components/shell/update-edge";
import { hasOutdatedAgent } from "../../lib/data/agents";
import { latestVersions } from "../../lib/client-outdated";
import { UPDATE_PROMPT } from "../../lib/update-prompt";
import { CHANGELOG } from "../../lib/changelog";

/** Console shell wrapper + mobile tabbar (board 05).
    Topbars are rendered per page (dashboard nav vs phone breadcrumb). */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<ConsoleLoading />}><AuthenticatedShell>{children}</AuthenticatedShell></Suspense>;
}

async function AuthenticatedShell({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const [hooks, autoStops, outdated] = await Promise.all([webhookControl().list(user.id), unreadAutoStops(asyncDb(), user.id),
    hasOutdatedAgent(asyncDb(), user.id, latestVersions()).catch((error: unknown) => {
      // The update tab is optional, so the page still loads. Log the class of error only, never row data.
      console.error(`outdated-agent-check-failed: ${error instanceof Error ? error.name : "unknown"}`);
      return false;
    })]);
  const userJot = userJotConfig();
  const disabledWebhooks = hooks.filter(hook => !hook.enabled && hook.failing_since);
  return (
    <div className={s.app}>
      <AutoStopNotice notices={autoStops} />
      {disabledWebhooks.length > 0 && <aside className={s.hoursBanner} role="status">
        {disabledWebhooks.length} webhook endpoint{disabledWebhooks.length === 1 ? " is" : "s are"} disabled after 3 days of only failures.{" "}
        <Link href="/app/settings/webhooks">Review Webhooks</Link>
      </aside>}
      {children}
      {outdated && <UpdateEdge prompt={UPDATE_PROMPT} title="Your agent is out of date"
        sub={`It uses an old Emuly skill or CLI. Update to v${CHANGELOG[0]?.version ?? ""}.`} />}
      {userJot && <UserJotWidget projectId={userJot.projectId} token={signIdentity(user, userJot)} />}
      <nav className={s.tabbar} aria-label="Console">
        <Link href="/app" className={s.tabOn}>Phones</Link>
        
        <Link href="/app#usage">Usage</Link>
        <Link href="/app/settings/hours">Hours</Link>
      </nav>
    </div>
  );
}

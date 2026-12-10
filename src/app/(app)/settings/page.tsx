import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePagePermission, requirePermission } from "@/server/auth/guard";
import { parseRole, ROLE_LABEL, STAFF_DOMAIN } from "@/server/auth/rbac";
import { db } from "@/server/db";
import { clearCache } from "@/server/cache";
import { getEnv } from "@/server/env";
import { siteUrl } from "@/server/site-url";
import { federationState } from "@/server/google/federation";
import { oauthState } from "@/server/google/oauth";
import { supabaseConfigured } from "@/lib/supabase/server";
import { supabaseAdmin, supabaseAdminConfigured } from "@/lib/supabase/admin";
import { logAuthError } from "@/server/auth/log";
import { emailProblem, normalizeEmail } from "@/lib/account-input";
import { Badge, Button, CALLOUT_CRITICAL, Card, CardHeader, Input, Select } from "@/components/ui/primitives";
import { UserRowMenu } from "@/components/settings/user-row-menu";
import { SubmitButton } from "@/components/ui/submit-button";
import { SaveWhenChanged } from "@/components/settings/save-when-changed";
import { SalesforceImport } from "@/components/settings/salesforce-import";
import { SalesforceDataTable } from "@/components/settings/salesforce-data-table";
import { accountsSummary, importAccounts, listedAccounts, loadSampleAccounts, removeSampleAccounts, sampleCount, type ImportResult } from "@/server/services/salesforce-accounts";
import { cn } from "@/lib/utils";

const MESSAGES: Record<string, string> = {
  email: "Enter a valid email address.",
  role: "Choose a role.",
  client: "Choose the client this person belongs to.",
  staff: `Admin and Member accounts need a ${STAFF_DOMAIN} email address.`,
  exists: "Someone with that email already has an account. Change their role in the list below.",
  config: "Sending invitations needs SUPABASE_SERVICE_ROLE_KEY on the server. Add it to the environment and restart.",
  failed: "The invitation could not be sent. Try again in a minute, or check the Supabase email settings.",
  unknown: "That user could not be found.",
  self: "You cannot remove your own account.",
  history: "That person has notes or tasks under their name, so they cannot be removed. Untick Active and save to take away their access instead.",
  removeFailed: "The login could not be deleted in Supabase, so nothing was removed. Try again in a minute.",
};

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ invited?: string; resent?: string; removed?: string; error?: string }> }) {
  const me = await requirePagePermission("settings:manage");
  const raw = await searchParams;
  // Only an email address may be echoed back from the address bar, so a crafted link cannot put its own words on the page.
  const sp = { ...raw, invited: raw.invited && !emailProblem(raw.invited) ? raw.invited : undefined, resent: raw.resent && !emailProblem(raw.resent) ? raw.resent : undefined, removed: raw.removed && !emailProblem(raw.removed) ? raw.removed : undefined };
  const users = await db.appUser.findMany({ orderBy: { email: "asc" } });
  const clientOptions = await db.clientMapping.findMany({ select: { id: true, displayName: true }, orderBy: { displayName: "asc" } });
  const env = getEnv();

  async function setRole(form: FormData) {
    "use server";
    const actor = await requirePermission("settings:manage");
    const id = String(form.get("id"));
    const role = parseRole(form.get("role"));
    const active = form.get("active") === "on";
    const clientId = role === "CLIENT" ? String(form.get("clientId") ?? "") || null : null;
    if (!role) return;
    // A client user without a client would see nothing, so require the link.
    if (role === "CLIENT" && !clientId) return;
    // Prevent an admin from locking themselves out.
    if (id === actor.id && (role !== "ADMIN" || !active)) return;
    await db.appUser.update({ where: { id }, data: { role, active, clientId } });
    clearCache("user:");
    revalidatePath("/settings");
  }

  /** Creates the login in Supabase, which emails the person a link to choose their password, and stores the role chosen here. */
  async function addUser(form: FormData) {
    "use server";
    await requirePermission("settings:manage");
    const email = normalizeEmail(form.get("email"));
    const role = parseRole(form.get("role"));
    const clientId = String(form.get("clientId") ?? "") || null;
    const bad = emailProblem(email) ? "email" : !role ? "role" : role !== "CLIENT" && !email.endsWith(STAFF_DOMAIN) ? "staff" : role === "CLIENT" && !clientId ? "client" : null;
    if (bad || !role) redirect(`/settings?error=${bad}`);
    if (await db.appUser.findUnique({ where: { email } })) redirect("/settings?error=exists");
    if (!supabaseAdminConfigured()) redirect("/settings?error=config");

    const { data, error } = await supabaseAdmin().auth.admin.inviteUserByEmail(email, { redirectTo: `${await siteUrl()}/auth/confirm?next=/set-password` });
    if (error || !data.user) {
      if (error) logAuthError("invite", error);
      // Already registered in Supabase (for example through the sign-up page) but with no profile yet: nothing to invite.
      redirect(`/settings?error=${error?.status === 422 ? "exists" : "failed"}`);
    }
    await db.appUser.create({ data: { id: data.user.id, email, role, clientId: role === "CLIENT" ? clientId : null, lastLogin: null } });
    clearCache("user:");
    revalidatePath("/settings");
    redirect(`/settings?invited=${encodeURIComponent(email)}`);
  }

  /** A fresh link for someone who has not signed in yet (the first one expired or went missing). */
  async function resend(form: FormData) {
    "use server";
    await requirePermission("settings:manage");
    const user = await db.appUser.findUnique({ where: { id: String(form.get("id")) } });
    if (!user || user.lastLogin) redirect("/settings?error=unknown");
    if (!supabaseAdminConfigured()) redirect("/settings?error=config");
    const { error } = await supabaseAdmin().auth.resetPasswordForEmail(user.email, { redirectTo: `${await siteUrl()}/auth/confirm?next=/set-password` });
    if (error) logAuthError("resend link", error);
    redirect(error ? "/settings?error=failed" : `/settings?resent=${encodeURIComponent(user.email)}`);
  }

  /**
   * Deletes a person's login in Supabase and their profile here. Someone with notes or tasks under their name is kept,
   * so that history keeps its author; switch them to inactive instead.
   */
  async function removeUser(form: FormData) {
    "use server";
    const actor = await requirePermission("settings:manage");
    const user = await db.appUser.findUnique({ where: { id: String(form.get("id")) }, include: { _count: { select: { notes: true, created: true } } } });
    if (!user) redirect("/settings?error=unknown");
    if (user.id === actor.id) redirect("/settings?error=self");
    if (user._count.notes > 0 || user._count.created > 0) redirect("/settings?error=history");

    // The login goes first: if that fails nothing is removed, and a login without a profile is never left able to sign in.
    if (!user.id.startsWith("dev-")) {
      if (!supabaseAdminConfigured()) redirect("/settings?error=config");
      const { error } = await supabaseAdmin().auth.admin.deleteUser(user.id);
      // 404: the login was already deleted in the Supabase dashboard, which is fine.
      if (error && error.status !== 404) {
        logAuthError("remove user", error);
        redirect("/settings?error=removeFailed");
      }
    }
    await db.$transaction([
      db.alertAck.deleteMany({ where: { userId: user.id } }),
      db.task.updateMany({ where: { ownerId: user.id }, data: { ownerId: null } }),
      db.appUser.delete({ where: { id: user.id } }),
    ]);
    clearCache("user:");
    revalidatePath("/settings");
    redirect(`/settings?removed=${encodeURIComponent(user.email)}`);
  }

  async function importSalesforce(_prev: ImportResult | null, form: FormData): Promise<ImportResult> {
    "use server";
    await requirePermission("settings:manage");
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) return { imported: 0, blank: 0, errors: ["Choose a CSV file first."] };
    if (file.size > 1_000_000) return { imported: 0, blank: 0, errors: ["That file is larger than 1 MB. It should only hold one row per client."] };
    const result = await importAccounts(await file.text());
    if (result.imported) revalidatePath("/", "layout");
    return result;
  }

  /** Fills the accounts that have no real Salesforce row with made-up data, so the internal pages have something to show. */
  async function loadSample() {
    "use server";
    await requirePermission("settings:manage");
    await loadSampleAccounts();
    revalidatePath("/", "layout");
  }

  /** Removes only the made-up rows. Real rows are never touched. */
  async function removeSample() {
    "use server";
    await requirePermission("settings:manage");
    await removeSampleAccounts();
    revalidatePath("/", "layout");
  }

  const [sf, sample, sfRows] = await Promise.all([accountsSummary(), sampleCount(), listedAccounts()]);

  const google = federationState();
  const oauth = oauthState();
  const scheduled = google.kind === "ready" && !!process.env.CRON_SECRET;
  const status = [
    { name: "Data Adapter", value: env.DATA_ADAPTER === "mock" ? "Mock (development only)" : "Synced summaries (Postgres)", ok: env.DATA_ADAPTER !== "mock" },
    { name: "Supabase Auth", value: supabaseConfigured() ? "Configured" : "Not configured", ok: supabaseConfigured() },
    { name: "User Invitations", value: supabaseAdminConfigured() ? "Configured" : "Needs SUPABASE_SERVICE_ROLE_KEY", ok: supabaseAdminConfigured() },
    { name: "BigQuery Project", value: process.env.BQ_PROJECT_ID || "Not configured", ok: !!process.env.BQ_PROJECT_ID },
    {
      name: "Google Sign-In for Refresh",
      value: google.kind === "ready" ? "Keyless (Workload Identity Federation)"
        : google.kind === "partial" ? `Half configured, missing ${google.missing.join(", ")}`
        : oauth.kind === "ready" ? "Your own Google account, asked each time you press Refresh Data"
        : oauth.kind === "partial" ? `Google sign-in half configured, missing ${oauth.missing.join(", ")}`
        : "This machine's own Google sign-in",
      ok: google.kind !== "partial" && oauth.kind !== "partial",
    },
    { name: "Scheduled Daily Refresh on Vercel", value: scheduled ? "On (22:00 UTC)" : google.kind === "ready" ? "Needs CRON_SECRET" : "Off (needs the Google setup, see DATA_REFRESH.md)", ok: scheduled },
  ];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
      <Card>
        <CardHeader title="Configuration Status" subtitle="Status only; secrets are never shown or sent to the browser" />
        <ul className="divide-y divide-line text-sm">
          {status.map((i) => <li key={i.name} className="flex items-center justify-between px-4 py-2"><span>{i.name}</span><span className="flex items-center gap-2 text-slate-600">{i.value}<Badge tone={i.ok ? "good" : "warn"}>{i.ok ? "OK" : "Needs Attention"}</Badge></span></li>)}
        </ul>
      </Card>
      <Card>
        <CardHeader title="Salesforce Accounts" subtitle="Static account data until the live Salesforce link is built: CSM, industry, licences, licence value and renewal dates" />
        <p className="px-4 pt-3 text-xs text-slate-600">
          {sf.count === 0 ? "Nothing loaded yet." : `${sf.count} account${sf.count === 1 ? "" : "s"} loaded${sf.updatedAt ? `, last updated ${sf.updatedAt.toISOString().slice(0, 16).replace("T", " ")} UTC` : ""}${sample > 0 ? `, ${sample} of them sample data` : ""}.`}{" "}
          <a href="/api/salesforce-accounts" className="underline">Download CSV</a> for every client with the loaded values filled in, edit it, and import it again. Re-importing replaces a client&rsquo;s row; clients missing from the file are left as they are.
        </p>
        <p className="px-4 pt-2 text-[11px] text-slate-500">
          Columns: client_id (the Axonify tenant ID, never change it), client_name (for reference), salesforce_account_id, industry, region, csm_name, csm_email, licenses, license_value (annual), currency (USD, AED…), contract_start and renewal_date (YYYY-MM-DD).
          A client with no Axonify data on the platform can be added as a Salesforce-only account: give it a client_id starting SF- (such as SF-ALMARAI) and a client_name. It shows on the contract pages, labelled Salesforce Only, and never in health or usage figures.
        </p>
        <SalesforceImport action={importSalesforce} />
        <div className="border-t hairline px-4 py-3">
          <p className="text-xs font-semibold">Sample Data</p>
          <p className="mt-1 text-xs text-slate-600">
            {sample > 0
              ? `Made-up Salesforce data is loaded for ${sample} account${sample === 1 ? "" : "s"}: four sample CSMs, licences, values and renewal dates. The internal pages are marked Sample Data while it is there. Importing a real file replaces a client's sample row; this button removes the rest.`
              : "Load made-up CSMs, licences, values and renewal dates so the internal pages have something to show. Clients that already have real data are skipped, and one button removes it all again."}
          </p>
          <form action={sample > 0 ? removeSample : loadSample} className="mt-2">
            <Button variant={sample > 0 ? "outline" : "primary"}>{sample > 0 ? "Remove Sample Data" : "Load Sample Data"}</Button>
          </form>
        </div>
      </Card>
      <Card>
        <CardHeader title="Salesforce Data" subtitle="What is loaded now for every client, read-only. To change it, download the CSV above, edit it and import it again" />
        <SalesforceDataTable rows={sfRows} />
      </Card>
      <Card>
        <CardHeader title="User Management" subtitle="Add a person and they receive an email with a link to choose their password. Save on a row stores that person's role, client and active setting; the three dots hold Resend Link and Remove User" />
        {sp.error && <p role="alert" className={cn("glass mx-4 mt-3 !rounded-xl px-3 py-2 text-xs", CALLOUT_CRITICAL)}>{MESSAGES[sp.error] ?? MESSAGES.failed}</p>}
        {sp.invited && <p role="status" className="glass mx-4 mt-3 !rounded-xl border-emerald-300/60 !bg-emerald-50/80 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-300/20 dark:!bg-emerald-400/10 dark:text-emerald-100">Invitation sent to {sp.invited}.</p>}
        {sp.resent && <p role="status" className="glass mx-4 mt-3 !rounded-xl border-emerald-300/60 !bg-emerald-50/80 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-300/20 dark:!bg-emerald-400/10 dark:text-emerald-100">A new link was sent to {sp.resent}.</p>}
        {sp.removed && <p role="status" className="glass mx-4 mt-3 !rounded-xl border-emerald-300/60 !bg-emerald-50/80 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-300/20 dark:!bg-emerald-400/10 dark:text-emerald-100">{sp.removed} was removed.</p>}
        <form action={addUser} className="flex flex-wrap items-end gap-3 border-b hairline px-4 py-3">
          <label className="flex min-w-[14rem] flex-1 flex-col gap-1 text-xs font-medium">Email
            <Input name="email" type="email" placeholder="name@company.com" autoComplete="off" required />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium">Role
            <Select name="role" defaultValue="MEMBER">{(Object.keys(ROLE_LABEL) as (keyof typeof ROLE_LABEL)[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium">Client (Client role only)
            <Select name="clientId" defaultValue="" className="max-w-[12rem]">
              <option value="">No client</option>
              {clientOptions.map((c) => <option key={c.id} value={c.id}>{c.displayName}</option>)}
            </Select>
          </label>
          <SubmitButton variant="primary" pendingText="Sending…">Add User</SubmitButton>
        </form>
        <ul className="divide-y divide-line text-sm">
          {users.length === 0 && <li className="p-4 text-xs text-slate-500">No users yet.</li>}
          {users.map((u) => (
            <li key={u.id}>
              <form action={setRole} className="flex flex-wrap items-center gap-3 px-4 py-2">
                <input type="hidden" name="id" value={u.id} />
                <span className="min-w-0 flex-1 basis-48 [overflow-wrap:anywhere]">{u.name ?? u.email}<span className="ml-2 text-xs text-slate-500">{u.email}{u.id === me.id ? " (you)" : ""}</span>{!u.lastLogin && <Badge tone="warn" className="ml-2">Invited</Badge>}</span>
                <Select name="role" defaultValue={u.role} aria-label={`Role for ${u.email}`}>{(Object.keys(ROLE_LABEL) as (keyof typeof ROLE_LABEL)[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select>
                <Select name="clientId" defaultValue={u.clientId ?? ""} aria-label={`Client for ${u.email} (Client role only)`} className="max-w-[12rem]">
                  <option value="">No client</option>
                  {clientOptions.map((c) => <option key={c.id} value={c.id}>{c.displayName}</option>)}
                </Select>
                <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="active" defaultChecked={u.active} /> Active</label>
                <SaveWhenChanged key={`${u.role}|${u.clientId ?? ""}|${u.active}`} />
                <UserRowMenu email={u.email} canResend={!u.lastLogin} canRemove={u.id !== me.id} resend={resend} remove={removeUser} />
              </form>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

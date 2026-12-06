import { createClient } from "npm:@supabase/supabase-js@2.120.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);

  const authorization = req.headers.get("Authorization") ?? "";
  const publishableKey = req.headers.get("apikey") ?? "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!authorization.startsWith("Bearer ") || !publishableKey || !supabaseUrl || !serviceRoleKey) {
    return json({ error: "AUTH_REQUIRED" }, 401);
  }

  let payload: Record<string, unknown>;
  try { payload = await req.json(); }
  catch { return json({ error: "INVALID_JSON" }, 400); }

  const email = String(payload.email ?? "").trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ error: "VALID_EMAIL_REQUIRED" }, 400);
  }

  // Verify the caller with their own JWT and confirm the admin role in the database.
  const caller = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } },
  });
  const { data: userResult, error: authError } = await caller.auth.getUser();
  if (authError || !userResult?.user) return json({ error: "AUTH_REQUIRED" }, 401);

  const { data: adminRow, error: adminError } = await caller
    .from("admin_users")
    .select("user_id")
    .eq("user_id", userResult.user.id)
    .maybeSingle();
  if (adminError || !adminRow) return json({ error: "ADMIN_REQUIRED" }, 403);

  // The service-role client is used only on the server to issue an Auth invitation.
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const configuredRedirect = Deno.env.get("JIB_COURIER_INVITE_REDIRECT_URL");
  const requestOrigin = req.headers.get("origin");
  let requestRedirect: string | undefined;
  if (requestOrigin) {
    try {
      const origin = new URL(requestOrigin);
      if (origin.protocol === "https:" || origin.hostname === "localhost") {
        requestRedirect = new URL("/courier", origin).toString();
      }
    } catch { /* Ignore malformed Origin headers; Supabase uses its configured Site URL. */ }
  }
  const redirectTo = configuredRedirect || requestRedirect;
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
    ...(redirectTo ? { redirectTo } : {}),
    data: { invited_for: "jib_courier" },
  });
  if (error) {
    const message = error.message || "INVITE_FAILED";
    const status = /already|registered|exists/i.test(message) ? 409 : 400;
    return json({ error: message }, status);
  }

  return json({ ok: true, invited_user_id: data.user?.id ?? null });
});

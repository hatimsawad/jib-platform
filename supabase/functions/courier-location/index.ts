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

  if (!authorization.startsWith("Bearer ") || !publishableKey || !supabaseUrl) {
    return json({ error: "AUTH_REQUIRED" }, 401);
  }

  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return json({ error: "INVALID_JSON" }, 400);
  }

  const latitude = Number(payload.latitude);
  const longitude = Number(payload.longitude);
  const accuracy = payload.accuracy == null ? null : Number(payload.accuracy);

  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      !Number.isFinite(longitude) || longitude < -180 || longitude > 180 ||
      (accuracy !== null && (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 100000))) {
    return json({ error: "VALID_LOCATION_REQUIRED" }, 400);
  }

  // Forward the courier's own JWT and public key. No service-role key is used:
  // the database RPC still enforces auth.uid(), approval, and online status.
  const supabase = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } },
  });

  const { data: userResult, error: authError } = await supabase.auth.getUser();
  if (authError || !userResult?.user) return json({ error: "AUTH_REQUIRED" }, 401);

  const { error } = await supabase.rpc("courier_heartbeat", {
    p_latitude: latitude,
    p_longitude: longitude,
    p_accuracy_m: accuracy,
  });

  if (error) {
    const status = error.message?.includes("COURIER_NOT_ONLINE") ? 409 : 403;
    return json({ error: "LOCATION_UPDATE_REJECTED", code: error.code ?? "RPC_REJECTED" }, status);
  }

  return json({ ok: true });
});

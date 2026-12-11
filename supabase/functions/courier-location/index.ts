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

function locationEventId(timeMs: number, latitude: number, longitude: number) {
  return `${Math.trunc(timeMs)}:${latitude.toFixed(6)}:${longitude.toFixed(6)}`;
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
  try { payload = await req.json(); }
  catch { return json({ error: "INVALID_JSON" }, 400); }

  const latitude = Number(payload.latitude);
  const longitude = Number(payload.longitude);
  const accuracy = payload.accuracy == null ? null : Number(payload.accuracy);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      !Number.isFinite(longitude) || longitude < -180 || longitude > 180 ||
      (accuracy !== null && (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 100000))) {
    return json({ error: "VALID_LOCATION_REQUIRED" }, 400);
  }

  // Use the courier's own JWT. No service-role key is used.
  const supabase = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } },
  });
  const { data: userResult, error: authError } = await supabase.auth.getUser();
  if (authError || !userResult?.user) return json({ error: "AUTH_REQUIRED" }, 401);

  const timeMs = payload.time == null ? null : Number(payload.time);
  const recordedAt = timeMs === null ? null : new Date(timeMs);
  if (timeMs !== null && (!Number.isFinite(timeMs) || timeMs <= 0 ||
      !Number.isFinite(recordedAt?.getTime()))) {
    return json({ error: "INVALID_LOCATION_TIMESTAMP" }, 400);
  }

  // Older app builds that omit native sample time keep working, but cannot
  // safely replay history. New builds use a stable event key and source time.
  const { data, error } = timeMs === null
    ? await supabase.rpc("courier_heartbeat", {
        p_latitude: latitude,
        p_longitude: longitude,
        p_accuracy_m: accuracy,
      })
    : await supabase.rpc("courier_ingest_location", {
        p_event_id: locationEventId(timeMs, latitude, longitude),
        p_latitude: latitude,
        p_longitude: longitude,
        p_accuracy_m: accuracy,
        p_recorded_at: recordedAt!.toISOString(),
      });

  if (error) {
    const message = String(error.message || "");
    const status = message.includes("COURIER_NOT_ONLINE") ? 409
      : message.includes("LOCATION_TIMESTAMP") ? 400
      : 403;
    return json({ error: "LOCATION_UPDATE_REJECTED", code: (error.code ?? message) || "RPC_REJECTED" }, status);
  }

  return json({ ok: true, recorded: timeMs === null ? true : data === true });
});

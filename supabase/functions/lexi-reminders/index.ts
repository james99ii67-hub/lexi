import { createClient } from "npm:@supabase/supabase-js@2.120.1";
import { buildPushPayload } from "npm:@block65/webcrypto-web-push@2.0.0";
import { allowed, pending, deliver } from "./tasks.ts";
const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
  "Cache-Control": "no-store",
};
function reply(body: object, status = 200) {
  return Response.json(body, { headers, status });
}
const error = (code: string, status = 400) => reply({ error: code }, status);
async function keys(scheduler: string | null = null) {
  const get = async (candidate: object | null) => {
    const { data, error } = await db.rpc("lexi_reminder_keys", {
      candidate,
      scheduler,
    });
    if (error) throw Error("key");
    return data;
  };
  const existing = await get(null);
  if (existing) return existing;
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  const key = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const raw = await crypto.subtle.exportKey("raw", pair.publicKey);
  return get({
    publicKey: btoa(String.fromCharCode(...new Uint8Array(raw)))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replace(/=+$/, ""),
    privateKey: key.d,
  });
}
type Sub = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  expirationTime: null;
};
type Row = {
  owner: string;
  deck: string;
  handled: string;
  subscription: Sub;
  endpoint: string;
};
async function send(
  row: Row,
  data: { test: true } | { due: number; fresh: number; day: string },
  vapid: { publicKey: string; privateKey: string },
) {
  if (!allowed(row.endpoint) || row.endpoint !== row.subscription.endpoint)
    throw Error("invalid");
  const req = await buildPushPayload(
    { data, options: { ttl: 300 } },
    row.subscription,
    { ...vapid, subject: "https://james99ii67-hub.github.io/lexi/" },
  );
  const post = () =>
    fetch(row.endpoint, {
      ...req,
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
  const result =
    "test" in data
      ? await post().then(async (response) => {
          await response.body?.cancel();
          return response.ok
            ? "sent"
            : [404, 410].includes(response.status)
              ? "expired"
              : "failed";
        })
      : await deliver(post, data.day);
  if (result === "expired") {
    await db
      .from("lexi_reminders")
      .delete()
      .eq("owner", row.owner)
      .eq("endpoint", row.endpoint);
  }
  return result;
}
async function dispatch(vapid: Awaited<ReturnType<typeof keys>>) {
  const { data: rows, error: claimError } = await db.rpc(
    "lexi_claim_reminders",
  );
  if (claimError) return error("claim", 500);
  let sent = 0,
    failed = 0;
  for (const row of rows as Row[]) {
    try {
      const { data, error } = await db
        .from("lexi_versions")
        .select("payload")
        .eq("owner", row.owner)
        .order("revision", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw Error("data");
      const deck = data?.payload.decks.find(
        (d: { name: string }) => d.name === row.deck,
      );
      const task = deck && pending(deck);
      if (task && task.day === row.handled) {
        if ((await send(row, task, vapid)) === "sent") sent++;
        else failed++;
      }
    } catch {
      failed++;
    }
  }
  return reply({ sent, failed, checked: rows.length });
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return error("method", 405);
  try {
    const body = await req.json();
    const { action, endpoint } = body;
    if (action === "dispatch" || action === "probe") {
      const token = req.headers.get("x-lexi-scheduler");
      if (!token || token.length !== 72) return error("auth", 401);
      const vapid = await keys(token).catch(() => null);
      if (!vapid) return error("auth", 403);
      if (action === "probe") {
        // Encrypt a local fixture without contacting a push service.
        await buildPushPayload(
          { data: { test: true }, options: { ttl: 60 } },
          {
            endpoint: "https://web.push.apple.com/probe",
            keys: { p256dh: vapid.publicKey, auth: "AAAAAAAAAAAAAAAAAAAAAA" },
            expirationTime: null,
          },
          { ...vapid, subject: "https://james99ii67-hub.github.io/lexi/" },
        );
        return reply({ ready: true });
      }
      return await dispatch(vapid);
    }
    const jwt = req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
    if (!jwt) return error("login", 401);
    const {
      data: { user },
    } = await db.auth.getUser(jwt);
    if (!user) return error("login", 401);
    if (action === "key") return reply({ publicKey: (await keys()).publicKey });
    if (
      typeof endpoint !== "string" ||
      endpoint.length > 2048 ||
      !allowed(endpoint)
    )
      return error("endpoint");
    const table = () => db.from("lexi_reminders");
    const { data: old, error: readError } = await table()
      .select("*")
      .eq("owner", user.id)
      .eq("endpoint", endpoint)
      .maybeSingle();
    if (readError) return error("read", 500);
    if (action === "status")
      return reply({
        enabled: !!old?.enabled,
        minute: old?.minute,
        deck: old?.deck,
      });
    if (action === "off") {
      const { error: e } = await table()
        .delete()
        .eq("owner", user.id)
        .eq("endpoint", endpoint);
      return e ? error("off", 500) : reply({ ok: true });
    }
    if (action === "save") {
      const { subscription, minute, deck } = body;
      if (
        !Number.isInteger(minute) ||
        minute < 0 ||
        minute > 1439 ||
        typeof deck !== "string" ||
        !deck.trim() ||
        deck.length > 512 ||
        subscription?.endpoint !== endpoint ||
        !/^B[A-Za-z0-9_-]{86}$/.test(subscription?.keys?.p256dh) ||
        !/^(?:[A-Za-z0-9_-]{22})$/.test(subscription?.keys?.auth)
      )
        return error("input");
      const row = {
        owner: user.id,
        endpoint,
        deck,
        minute,
        enabled: true,
        subscription: {
          endpoint,
          expirationTime: null,
          keys: {
            auth: subscription.keys.auth,
            p256dh: subscription.keys.p256dh,
          },
        },
      };
      const { error: e } = old
        ? await table()
            .update(row)
            .eq("owner", user.id)
            .eq("endpoint", endpoint)
        : await table().insert(row);
      return e ? error("save", 409) : reply({ ok: true });
    }
    if (action === "test" && old?.enabled) {
      const { data, error: e } = await table()
        .update({ tested: new Date().toISOString() })
        .eq("endpoint", endpoint)
        .eq("owner", user.id)
        .or(
          "tested.is.null,tested.lt." +
            new Date(Date.now() - 15000).toISOString(),
        )
        .select("owner");
      if (e || !data?.length) return reply({ result: "wait" });
      return reply({ result: await send(old, { test: true }, await keys()) });
    }
    return error("action");
  } catch {
    return error("unavailable", 500);
  }
});

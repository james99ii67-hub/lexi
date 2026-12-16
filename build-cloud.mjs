// Only public configuration may be bundled. Actions variables take precedence.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const env = { ...process.env };
if (!env.VITE_SUPABASE_URL && !env.VITE_SUPABASE_PUBLISHABLE_KEY) {
  const config = JSON.parse(readFileSync("supabase/public.json", "utf8"));
  env.VITE_SUPABASE_URL = config.url;
  env.VITE_SUPABASE_PUBLISHABLE_KEY = config.publishableKey;
}
const url = env.VITE_SUPABASE_URL,
  key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (
  (url || key) &&
  (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) ||
    !/^sb_publishable_[\w-]+$/.test(key))
) {
  throw Error("Expected a Supabase project URL and a publishable key");
}
const options = { env, stdio: "inherit" };
execFileSync(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "build", "--base=./"],
  options,
);
execFileSync(process.execPath, ["cache.js"], options);

export function resolveMode(env: {
  mode?: string;
  url?: string;
  key?: string;
}) {
  const mode = env.mode || (env.url || env.key ? "supabase" : "demo");
  if (mode !== "demo" && mode !== "supabase")
    throw new Error("Invalid APP_MODE");
  if (mode === "supabase" && (!env.url || !env.key))
    throw new Error("Supabase configuration is incomplete");
  return mode;
}

export function getAppMode() {
  return resolveMode({
    mode: process.env.APP_MODE,
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
}

export function getSupabaseConfig() {
  if (getAppMode() !== "supabase") throw new Error("Supabase mode is required");
  return {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL!,
    key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  };
}

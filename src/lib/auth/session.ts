import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { getAppMode } from "@/lib/supabase/config";
import { createSupabaseClient } from "@/lib/supabase/server";

export const requireUser = cache(async () => {
  if (getAppMode() === "demo") return null;
  const supabase = await createSupabaseClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect("/login");
  return data.user;
});

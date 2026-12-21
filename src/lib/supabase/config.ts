export function getSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const publishableKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "";

  const configured = Boolean(
    url && publishableKey && !url.includes("YOUR_PROJECT_ID")
  );

  return { url, publishableKey, configured };
}

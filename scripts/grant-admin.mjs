// Usage: npm run admin:grant -- you@example.com
import { createClient } from "@supabase/supabase-js";
const email = process.argv[2]?.toLowerCase();
const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
if (!email || !url || !key) {
  console.error("Usage: npm run admin:grant -- you@example.com (needs the Supabase values in .env.local)");
  process.exit(1);
}
const { data, error } = await createClient(url, key).from("profiles").update({ role: "admin" }).eq("email", email).select("email");
if (error) throw error;
console.log(data.length ? `${email} is now an admin.` : `No account uses ${email}. Register in the app first.`);
process.exit(data.length ? 0 : 1);

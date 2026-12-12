import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/utils/supabase/admin";

export async function requireAdmin(request, allowedRoles = null) {
  const token = request.headers
    .get("authorization")
    ?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return { error: "Authentication required", status: 401 };

  const authClient = createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    },
  );
  const {
    data: { user },
    error,
  } = await authClient.auth.getUser(token);
  if (error || !user) return { error: "Authentication required", status: 401 };

  const { data: admin, error: adminError } = await createAdminClient()
    .from("admins")
    .select("id, role")
    .eq("id", user.id)
    .maybeSingle();
  if (adminError) throw adminError;
  if (!admin) return { error: "Administrator access required", status: 403 };
  if (allowedRoles && !allowedRoles.includes(admin.role)) {
    return { error: "Insufficient administrator role", status: 403 };
  }
  return { user };
}

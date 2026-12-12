import { createAdminClient } from "@/utils/supabase/admin";
import { createClient } from "@/utils/supabase/client";

const getSupabase = () => createClient();
const getSupabaseAdmin = () => createAdminClient();

export const getAllMessages = async ({
  page = 1,
  limit = 10,
  search = "",
  status = "all",
  sortBy = "created_at",
  sortOrder = "desc",
} = {}) => {
  const allowedSortFields = new Set([
    "name",
    "email",
    "subject",
    "status",
    "created_at",
  ]);
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1);
  const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 10));
  const sortField = allowedSortFields.has(sortBy) ? sortBy : "created_at";

  let query = getSupabaseAdmin()
    .from("messages")
    .select("*", { count: "exact" });

  if (["unread", "read", "replied"].includes(status)) {
    query = query.eq("status", status);
  }

  const term = String(search || "")
    .trim()
    .replace(/[^a-zA-Z0-9@._+\-\s]/g, " ");
  if (term) {
    query = query.or(
      `name.ilike.%${term}%,email.ilike.%${term}%,subject.ilike.%${term}%`,
    );
  }

  const from = (safePage - 1) * safeLimit;
  const { data, error, count } = await query
    .order(sortField, { ascending: sortOrder === "asc" })
    .range(from, from + safeLimit - 1);

  if (error) throw error;

  return { messages: data || [], total: count || 0, page: safePage, limit: safeLimit };
};

export const createMessage = async (messageData) => {
  const { error } = await getSupabase().from("messages").insert([messageData]);

  if (error) throw error;
  return { message: "Message sent successfully" };
};

export const updateMessage = async (id, updateData) => {
  const { data, error } = await getSupabaseAdmin()
    .from("messages")
    .update(updateData)
    .eq("id", id)
    .select();

  if (error) throw error;
  return data[0];
};

export const deleteMessage = async (id) => {
  const { error } = await getSupabaseAdmin()
    .from("messages")
    .delete()
    .eq("id", id);

  if (error) throw error;
};

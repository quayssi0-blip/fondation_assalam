import crypto from "node:crypto";
import { createAdminClient } from "@/utils/supabase/admin";

const getSupabaseAdmin = () => createAdminClient();
const invalidInvitationInput = (message) => {
  const error = new Error(message);
  error.status = 400;
  return error;
};

export const getAllAdmins = async () => {
  const { data, error } = await getSupabaseAdmin()
    .from("admins")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) throw error;
  return data;
};

export const createInvitation = async (invitationData) => {
  const { name, role, created_by, locale = "fr" } = invitationData;
  const normalizedEmail = String(invitationData.email || "")
    .trim()
    .toLowerCase();
  const normalizedName = String(name || "").trim();
  if (!normalizedName) {
    throw invalidInvitationInput("Administrator name is required");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw invalidInvitationInput(
      "A valid email address is required for the invitation",
    );
  }
  if (!["super_admin", "content_manager", "messages_manager"].includes(role)) {
    throw invalidInvitationInput("Invalid administrator role");
  }

  // Generate a unique token
  const token = crypto.randomBytes(32).toString("hex");

  // Insert invitation into database
  const { data, error } = await getSupabaseAdmin()
    .from("invitations")
    .insert({
      token,
      email: normalizedEmail,
      name: normalizedName,
      role,
      created_by,
      // expires_at defaults to 7 days
    })
    .select()
    .single();

  if (error) throw error;

  // Return invitation data with link
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
  const safeLocale = ["en", "fr", "ar"].includes(locale) ? locale : "fr";
  const localePrefix = safeLocale === "fr" ? "" : `/${safeLocale}`;
  const invitationLink = `${siteUrl}${localePrefix}/admin/signup?secret=${token}`;

  return {
    id: data.id,
    token,
    email: normalizedEmail,
    name: normalizedName,
    role,
    invitationLink,
    expires_at: data.expires_at,
  };
};

export const validateInvitation = async (token) => {
  const { data, error } = await getSupabaseAdmin()
    .from("invitations")
    .select("*")
    .eq("token", token)
    .eq("used", false)
    .gt("expires_at", new Date().toISOString())
    .single();

  if (error || !data) throw new Error("Invalid or expired invitation");
  return data;
};

export const createAdminFromInvitation = async (token, userData) => {
  const invitation = await validateInvitation(token);

  const { email, password, ...adminFields } = userData;
  const normalizedEmail = String(email || "")
    .trim()
    .toLowerCase();
  const invitedEmail = String(invitation.email || "")
    .trim()
    .toLowerCase();
  if (invitedEmail && normalizedEmail !== invitedEmail) {
    throw new Error(
      "This invitation is restricted to a different email address",
    );
  }
  if (!normalizedEmail || !password) {
    throw new Error("Email and password are required");
  }
  if (
    !["super_admin", "content_manager", "messages_manager"].includes(
      invitation.role,
    )
  ) {
    throw new Error("Invalid administrator invitation role");
  }

  const { data: claimedInvitation, error: claimError } =
    await getSupabaseAdmin()
      .from("invitations")
      .update({ used: true })
      .eq("token", token)
      .eq("used", false)
      .gt("expires_at", new Date().toISOString())
      .select("id")
      .maybeSingle();
  if (claimError) throw claimError;
  if (!claimedInvitation) throw new Error("Invalid or expired invitation");

  // Create user in Supabase Auth
  const { data: authUser, error: authError } =
    await getSupabaseAdmin().auth.admin.createUser({
      email: normalizedEmail,
      password: password,
      email_confirm: true,
      user_metadata: {
        full_name: adminFields.name || invitation.name,
        role: invitation.role,
      },
    });

  if (authError) throw authError;

  // Insert into admins table manually
  const { data: adminData, error: adminError } = await getSupabaseAdmin()
    .from("admins")
    .insert({
      id: authUser.user.id,
      name: adminFields.name || invitation.name,
      email: normalizedEmail,
      role: invitation.role,
    })
    .select()
    .single();

  if (adminError) {
    await getSupabaseAdmin().auth.admin.deleteUser(authUser.user.id);
    throw adminError;
  }

  return adminData;
};

export const getAdminById = async (id) => {
  const { data, error } = await getSupabaseAdmin()
    .from("admins")
    .select("*")
    .eq("id", id)
    .single();

  if (error) throw error;
  if (!data) throw new Error("Admin not found");
  return data;
};

export const updateAdmin = async (id, updateData) => {
  // Remove password and status from data as they're not stored in the table
  const dataToUpdate = { ...updateData };
  delete dataToUpdate.password;
  delete dataToUpdate.status;

  const { data, error } = await getSupabaseAdmin()
    .from("admins")
    .update(dataToUpdate)
    .eq("id", id)
    .select();

  if (error) throw error;
  if (!data || data.length === 0) throw new Error("Admin not found");
  return data[0];
};

export const deleteAdmin = async (id, actorId) => {
  if (id === actorId) {
    const error = new Error("You cannot delete your own administrator account");
    error.status = 400;
    throw error;
  }

  const supabase = getSupabaseAdmin();
  const { data: target, error: targetError } = await supabase
    .from("admins")
    .select("id, role")
    .eq("id", id)
    .maybeSingle();
  if (targetError) throw targetError;
  if (!target) {
    const error = new Error("Administrator not found");
    error.status = 404;
    throw error;
  }

  if (target.role === "super_admin") {
    const { count, error: countError } = await supabase
      .from("admins")
      .select("id", { count: "exact", head: true })
      .eq("role", "super_admin");
    if (countError) throw countError;
    if (count <= 1) {
      const error = new Error("The last super admin cannot be deleted");
      error.status = 409;
      throw error;
    }
  }

  const { error: authError } = await supabase.auth.admin.deleteUser(id);
  if (
    authError &&
    authError.status !== 404 &&
    authError.code !== "user_not_found"
  ) {
    throw authError;
  }

  // Explicit cleanup also handles projects where admins.id has no ON DELETE CASCADE.
  const { error: rowError } = await supabase.from("admins").delete().eq("id", id);
  if (rowError) {
    throw new Error(
      `The auth account was deleted, but the admin record could not be removed: ${rowError.message}`,
    );
  }
};

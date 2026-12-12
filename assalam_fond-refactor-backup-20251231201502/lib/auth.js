import { NextResponse } from "next/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { createClient } from "@/utils/supabase/client";

export const CONTENT_ADMIN_ROLES = ["super_admin", "content_manager", "admin"];
export const MESSAGE_ADMIN_ROLES = ["super_admin", "messages_manager", "admin"];
export const COMMENT_ADMIN_ROLES = [
  ...new Set([...CONTENT_ADMIN_ROLES, ...MESSAGE_ADMIN_ROLES]),
];
export const DASHBOARD_ADMIN_ROLES = [
  "super_admin",
  "content_manager",
  "messages_manager",
  "admin",
];
const VALID_ADMIN_ROLES = new Set(DASHBOARD_ADMIN_ROLES);

export async function authorizeAdminRequest(request, requiredRole = "admin") {
  const auth = await requireAdminAuth(request, requiredRole);
  if (auth.error) {
    return {
      response: NextResponse.json(
        { success: false, error: auth.error },
        { status: auth.status },
      ),
    };
  }
  return { user: auth.user };
}

/**
 * Middleware function to require admin authentication for API routes
 * @param {Request} request - The incoming request
 * @param {string} requiredRole - Required role ('admin' or 'super_admin')
 * @returns {Object} - { user } on success, { error, status } on failure
 */
export async function requireAdminAuth(request, requiredRole = "admin") {
  try {
    // Check for authorization header
    const authHeader = request.headers.get("authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return {
        error: "Missing or invalid authorization header",
        status: 401,
      };
    }

    // Extract token
    const token = authHeader.substring(7);
    if (!token) {
      return {
        error: "Missing access token",
        status: 401,
      };
    }

    // Verify token with Supabase
    const {
      data: { user },
      error: tokenError,
    } = await createClient().auth.getUser(token);
    if (tokenError || !user) {
      console.error("Token verification failed:", tokenError);
      return {
        error: "Invalid or expired token",
        status: 401,
      };
    }

    // Verify user is an admin in the database
    const { data: adminData, error: adminError } = await createAdminClient()
      .from("admins")
      .select("id, name, email, role")
      .eq("id", user.id)
      .maybeSingle();

    if (adminError || !adminData) {
      console.error("Admin verification failed:", adminError);
      return {
        error: "Admin access required",
        status: 403,
      };
    }

    if (!VALID_ADMIN_ROLES.has(adminData.role)) {
      return { error: "Administrator role is invalid", status: 403 };
    }

    const allowedRoles = Array.isArray(requiredRole)
      ? requiredRole
      : requiredRole === "super_admin"
        ? ["super_admin"]
        : null;
    if (allowedRoles && !allowedRoles.includes(adminData.role)) {
      return {
        error:
          requiredRole === "super_admin"
            ? "Super admin access required"
            : "Insufficient administrator role",
        status: 403,
      };
    }

    return { user: adminData };
  } catch (error) {
    console.error("Authentication middleware error:", error);
    return {
      error: "Authentication failed",
      status: 500,
    };
  }
}

/**
 * Higher-order function to wrap API handlers with admin authentication
 * @param {Function} handler - The original API handler function
 * @param {string} requiredRole - Required role ('admin' or 'super_admin')
 * @returns {Function} - Wrapped handler function
 */
export function withAdminAuth(handler, requiredRole = "admin") {
  return async (request, context) => {
    const auth = await requireAdminAuth(request, requiredRole);
    if (auth.error) {
      return NextResponse.json(
        { success: false, error: auth.error },
        { status: auth.status },
      );
    }

    // Call the original handler with authenticated user data
    return handler(request, context, auth.user);
  };
}

import { NextResponse } from "next/server";
import { authorizeAdminRequest } from "@/lib/auth";
import { createAdminClient } from "@/utils/supabase/admin";

export async function GET(request) {
  const authorization = await authorizeAdminRequest(request);
  if (authorization.response) return authorization.response;

  try {
    const { data, error } = await createAdminClient()
      .from("admins")
      .select("id, name, email, onboarding_completed, onboarding_step, onboarding_data")
      .eq("id", authorization.user.id)
      .single();
    if (error) throw error;

    return NextResponse.json({
      success: true,
      onboarding: {
        completed: Boolean(data.onboarding_completed),
        step: Number(data.onboarding_step) || 0,
        data: data.onboarding_data || {},
        admin: { id: data.id, name: data.name, email: data.email },
      },
    });
  } catch (error) {
    console.error("Error fetching onboarding status:", error);
    return NextResponse.json(
      { error: "Failed to load onboarding status" },
      { status: 500 },
    );
  }
}

export async function POST(request) {
  const authorization = await authorizeAdminRequest(request);
  if (authorization.response) return authorization.response;

  try {
    const body = await request.json();
    const updates = {};

    if (typeof body.completed === "boolean") {
      updates.onboarding_completed = body.completed;
    }
    if (body.step !== undefined) {
      const step = Number(body.step);
      if (!Number.isFinite(step) || step < 0 || step > 100) {
        return NextResponse.json({ error: "Invalid onboarding step" }, { status: 400 });
      }
      updates.onboarding_step = Math.round(step);
    }
    if (body.data !== undefined) {
      if (!body.data || typeof body.data !== "object" || Array.isArray(body.data)) {
        return NextResponse.json({ error: "Invalid onboarding data" }, { status: 400 });
      }
      updates.onboarding_data = body.data;
    }

    if (!Object.keys(updates).length) {
      return NextResponse.json({ error: "No onboarding changes provided" }, { status: 400 });
    }

    const { data, error } = await createAdminClient()
      .from("admins")
      .update(updates)
      .eq("id", authorization.user.id)
      .select("id, name, email, onboarding_completed, onboarding_step, onboarding_data")
      .single();
    if (error) throw error;

    return NextResponse.json({
      success: true,
      onboarding: {
        completed: Boolean(data.onboarding_completed),
        step: Number(data.onboarding_step) || 0,
        data: data.onboarding_data || {},
        admin: { id: data.id, name: data.name, email: data.email },
      },
    });
  } catch (error) {
    console.error("Error updating onboarding status:", error);
    return NextResponse.json(
      { error: "Failed to save onboarding status" },
      { status: 500 },
    );
  }
}

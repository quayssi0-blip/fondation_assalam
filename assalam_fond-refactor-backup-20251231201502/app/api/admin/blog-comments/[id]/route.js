import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminApiAuth";
import { COMMENT_ADMIN_ROLES } from "@/lib/auth";
import { createAdminClient } from "@/utils/supabase/admin";

export async function PATCH(request, { params }) {
  try {
    const auth = await requireAdmin(request, COMMENT_ADMIN_ROLES);
    if (auth.error)
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    const { id } = await params;
    const body = await request.json();
    const isApproved = body.is_approved;
    const isPublished = body.is_published;
    if (
      typeof isApproved !== "boolean" ||
      typeof isPublished !== "boolean" ||
      (isPublished && !isApproved)
    ) {
      return NextResponse.json(
        { error: "A published comment must be approved." },
        { status: 400 },
      );
    }
    const { data, error } = await createAdminClient()
      .from("blog_comments")
      .update({ is_approved: isApproved, is_published: isPublished })
      .eq("id", id)
      .select("id, is_approved, is_published")
      .maybeSingle();
    if (error) throw error;
    if (!data)
      return NextResponse.json({ error: "Comment not found" }, { status: 404 });
    return NextResponse.json(data);
  } catch (error) {
    console.error("Admin blog comment moderation failed:", error);
    return NextResponse.json(
      { error: "Failed to update blog comment" },
      { status: 500 },
    );
  }
}

export async function DELETE(request, { params }) {
  try {
    const auth = await requireAdmin(request, COMMENT_ADMIN_ROLES);
    if (auth.error)
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    const { id } = await params;
    const { error } = await createAdminClient()
      .from("blog_comments")
      .delete()
      .eq("id", id);
    if (error) throw error;
    return NextResponse.json({ message: "Comment deleted" });
  } catch (error) {
    console.error("Admin blog comment deletion failed:", error);
    return NextResponse.json(
      { error: "Failed to delete blog comment" },
      { status: 500 },
    );
  }
}

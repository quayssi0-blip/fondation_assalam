import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminApiAuth";
import { COMMENT_ADMIN_ROLES } from "@/lib/auth";
import { createAdminClient } from "@/utils/supabase/admin";

export async function GET(request) {
  try {
    const auth = await requireAdmin(request, COMMENT_ADMIN_ROLES);
    if (auth.error)
      return NextResponse.json({ error: auth.error }, { status: auth.status });

    const supabase = createAdminClient();
    const { data: comments, error } = await supabase
      .from("blog_comments")
      .select(
        "id, blog_id, parent_id, name, email, message, is_approved, is_published, created_at",
      )
      .order("created_at", { ascending: false });
    if (error) throw error;
    const postIds = [
      ...new Set(
        (comments || []).map((comment) => comment.blog_id).filter(Boolean),
      ),
    ];
    const { data: posts, error: postsError } = postIds.length
      ? await supabase.from("blog_posts").select("id, title").in("id", postIds)
      : { data: [], error: null };
    if (postsError) throw postsError;
    const postsById = new Map((posts || []).map((post) => [post.id, post]));
    const commentsById = new Map(
      (comments || []).map((comment) => [comment.id, comment]),
    );

    return NextResponse.json(
      (comments || []).map((comment) => {
        const parent = commentsById.get(comment.parent_id);
        const status = !comment.is_approved
          ? "pending"
          : comment.is_published
            ? "approved"
            : "unpublished";
        return {
          ...comment,
          source: "blog_comments",
          post_id: comment.blog_id,
          post_title: postsById.get(comment.blog_id)?.title || "Unknown post",
          content: comment.message,
          author_name: comment.name || "",
          author_email: comment.email || "",
          parent_name: parent?.name || null,
          parent_message: parent?.message || null,
          status,
        };
      }),
    );
  } catch (error) {
    console.error("Admin blog comments GET failed:", error);
    return NextResponse.json(
      { error: "Failed to load blog comments" },
      { status: 500 },
    );
  }
}

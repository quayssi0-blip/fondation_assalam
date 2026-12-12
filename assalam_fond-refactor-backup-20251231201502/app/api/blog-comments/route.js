import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/client";
import { createAdminClient } from "@/utils/supabase/admin";

export async function POST(request) {
  try {
    const body = await request.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim() : "";
    const message = typeof body.content === "string" ? body.content.trim() : "";

    if (!body.post_id || !name || !email || !message) {
      return NextResponse.json(
        { error: "Post, name, email, and comment are required." },
        { status: 400 },
      );
    }
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      name.length > 100 ||
      message.length > 5000
    ) {
      return NextResponse.json(
        {
          error:
            "Enter a valid email and keep your name under 100 characters and comment under 5000 characters.",
        },
        { status: 400 },
      );
    }

    const supabase = createAdminClient();
    const { data: settings, error: settingsError } = await supabase
      .from("settings")
      .select("key, value")
      .eq("key", "enable_comments");
    if (settingsError && settingsError.code !== "42P01") throw settingsError;
    const commentsEnabled = settings?.[0]?.value !== false;
    if (!commentsEnabled) {
      return NextResponse.json(
        { error: "Comments are currently closed for this site." },
        { status: 403 },
      );
    }
    const { data: post, error: postError } = await supabase
      .from("blog_posts")
      .select("id")
      .eq("id", body.post_id)
      .eq("status", "published")
      .maybeSingle();
    if (postError) throw postError;
    if (!post)
      return NextResponse.json(
        { error: "This post is not available for comments." },
        { status: 404 },
      );

    if (body.parent_id) {
      const { data: parent, error: parentError } = await supabase
        .from("blog_comments")
        .select("id, blog_id, is_approved, is_published")
        .eq("id", body.parent_id)
        .maybeSingle();
      if (parentError) throw parentError;
      if (
        !parent ||
        parent.blog_id !== body.post_id ||
        parent.is_approved !== true ||
        parent.is_published !== true
      ) {
        return NextResponse.json(
          { error: "This comment cannot be replied to." },
          { status: 400 },
        );
      }
    }

    const commentPayload = {
      blog_id: body.post_id,
      name,
      email,
      message,
      is_approved: false,
      is_published: false,
    };

    if (body.parent_id) {
      commentPayload.parent_id = body.parent_id;
    }

    const { error } = await createClient()
      .from("blog_comments")
      .insert(commentPayload);

    if (error) throw error;

    // No .select() is chained to INSERT, so PostgREST returns no row
    // representation and the request needs no SELECT access to private fields.
    // Keep the receipt minimal; do not echo the submitted email or comment.
    return NextResponse.json({ status: "pending" }, { status: 201 });
  } catch (error) {
    console.error("Error creating blog comment:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

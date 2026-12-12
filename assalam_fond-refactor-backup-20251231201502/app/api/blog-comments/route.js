import { NextResponse } from "next/server";
import { createAdminClient } from "@/utils/supabase/client";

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

    const commentPayload = {
      blog_id: body.post_id,
      name,
      email,
      message,
    };

    if (body.parent_id) {
      commentPayload.parent_id = body.parent_id;
    }

    const { data, error } = await createAdminClient()
      .from("blog_comments")
      .insert(commentPayload)
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json(
      {
        ...data,
        post_id: data.blog_id,
        content: data.message,
        parent_id: data.parent_id || null,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Error creating blog comment:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

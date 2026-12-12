import { NextResponse } from "next/server";
import {
  getBlogPostWithTranslations,
  saveBlogTranslations,
} from "@/controllers/blogPostsController";
import { authorizeAdminRequest, CONTENT_ADMIN_ROLES } from "@/lib/auth";
import { createAdminClient } from "@/utils/supabase/admin";

export async function GET(request, { params }) {
  const authorization = await authorizeAdminRequest(
    request,
    CONTENT_ADMIN_ROLES,
  );
  if (authorization.response) return authorization.response;

  try {
    const { id } = await params;
    const data = await getBlogPostWithTranslations(id);
    return NextResponse.json(data);
  } catch (error) {
    console.error("Error in translations API:", error);
    const status = error.message === "Blog post not found" ? 404 : 500;
    return NextResponse.json({ error: error.message }, { status });
  }
}

export async function PUT(request, { params }) {
  const authorization = await authorizeAdminRequest(
    request,
    CONTENT_ADMIN_ROLES,
  );
  if (authorization.response) return authorization.response;

  try {
    const { id } = await params;
    const body = await request.json();

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { error: "Invalid translation payload" },
        { status: 400 },
      );
    }
    for (const field of ["title", "excerpt", "content", "contentBlocks"]) {
      if (body[field] !== undefined && (!body[field] || typeof body[field] !== "object")) {
        return NextResponse.json(
          { error: `${field} must contain language values` },
          { status: 400 },
        );
      }
    }
    for (const lang of ["en", "ar"]) {
      for (const field of ["title", "excerpt", "content"]) {
        const value = body[field]?.[lang];
        if (value !== undefined && typeof value !== "string") {
          return NextResponse.json(
            { error: `${field}.${lang} must be text` },
            { status: 400 },
          );
        }
      }
      const blocks = body.contentBlocks?.[lang];
      if (blocks !== undefined && !Array.isArray(blocks)) {
        return NextResponse.json(
          { error: `contentBlocks.${lang} must be an array` },
          { status: 400 },
        );
      }
    }

    // Validate that blog post exists
    const { data: blogPost, error: blogError } = await createAdminClient()
      .from("blog_posts")
      .select("id")
      .eq("id", id)
      .single();

    if (blogError || !blogPost) {
      return NextResponse.json(
        { error: "Blog post not found" },
        { status: 404 },
      );
    }

    const data = await saveBlogTranslations(id, body);
    return NextResponse.json(data);
  } catch (error) {
    console.error("Error saving blog translations:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

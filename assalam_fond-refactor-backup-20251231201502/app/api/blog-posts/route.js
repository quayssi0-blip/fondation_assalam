import { NextResponse } from "next/server";
import {
  createBlogPost,
  getAllBlogPosts,
} from "@/controllers/blogPostsController";
import { authorizeAdminRequest, CONTENT_ADMIN_ROLES } from "@/lib/auth";

const validateBlogPostPayload = (body) => {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return "Invalid blog post payload";
  }

  for (const field of ["title", "excerpt", "content", "category"]) {
    if (typeof body[field] !== "string" || !body[field].trim()) {
      return `${field} is required`;
    }
  }

  if (!["draft", "published"].includes(body.status)) {
    return "status must be draft or published";
  }

  for (const field of ["slug", "tags", "image"]) {
    if (body[field] !== undefined && typeof body[field] !== "string") {
      return `${field} must be text`;
    }
  }
  if (body.share_on_social !== undefined && typeof body.share_on_social !== "boolean") {
    return "share_on_social must be boolean";
  }

  if (
    body.published_at &&
    (typeof body.published_at !== "string" ||
      !/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(body.published_at) ||
      Number.isNaN(Date.parse(body.published_at)))
  ) {
    return "published_at must be a valid date";
  }

  for (const lang of ["en", "ar"]) {
    const title = body[`title_${lang}`] || "";
    const excerpt = body[`excerpt_${lang}`] || "";
    const content = body[`content_${lang}`] || "";
    if ([title, excerpt, content].some((value) => typeof value !== "string")) {
      return `Invalid ${lang} translation fields`;
    }
    if (
      [title, excerpt, content].some((value) => value.trim()) &&
      (!title.trim() || !excerpt.trim() || !content.trim())
    ) {
      return `Complete the ${lang} title, excerpt, and content together`;
    }
    const blocks = body[`content_blocks_${lang}`];
    if (blocks !== undefined && !Array.isArray(blocks)) {
      return `${lang} content blocks must be an array`;
    }
  }

  if (body.content_blocks !== undefined && !Array.isArray(body.content_blocks)) {
    return "content_blocks must be an array";
  }

  return null;
};

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const page = parseInt(searchParams.get("page") || "1", 10);
    const limit = parseInt(searchParams.get("limit") || "10", 10);
    const search = searchParams.get("search") || "";
    const status = searchParams.get("status") || "all";
    const category = searchParams.get("category") || "all";
    const sortBy = searchParams.get("sortBy") || "updated_at";
    const sortOrder = searchParams.get("sortOrder") || "desc";
    const locale = searchParams.get("locale") || "";

    // Published posts are public; all other listing views are admin-only.
    if (status !== "published") {
      const authorization = await authorizeAdminRequest(
        request,
        CONTENT_ADMIN_ROLES,
      );
      if (authorization.response) return authorization.response;
    }

    console.log("API GET /api/blog-posts called with params:", {
      page,
      limit,
      search,
      status,
      category,
      sortBy,
      sortOrder,
      locale,
    });

    const data = await getAllBlogPosts({
      page,
      limit,
      search,
      status,
      category,
      sortBy,
      sortOrder,
      locale,
    });

    return NextResponse.json(data);
  } catch (error) {
    console.error("API error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request) {
  const authorization = await authorizeAdminRequest(
    request,
    CONTENT_ADMIN_ROLES,
  );
  if (authorization.response) return authorization.response;

  try {
    const body = await request.json();
    const validationError = validateBlogPostPayload(body);
    if (validationError) {
      return NextResponse.json({ error: validationError }, { status: 400 });
    }
    const data = await createBlogPost(body);
    return NextResponse.json(data, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error.message },
      { status: error.status || 500 },
    );
  }
}

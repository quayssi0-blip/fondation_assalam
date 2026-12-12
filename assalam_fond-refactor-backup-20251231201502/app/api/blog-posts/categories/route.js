import { NextResponse } from "next/server";
import { getBlogCategories } from "@/controllers/blogPostsController";
import { authorizeAdminRequest, CONTENT_ADMIN_ROLES } from "@/lib/auth";

export async function GET(request) {
  const authorization = await authorizeAdminRequest(
    request,
    CONTENT_ADMIN_ROLES,
  );
  if (authorization.response) return authorization.response;

  try {
    const categories = await getBlogCategories();
    return NextResponse.json({ categories });
  } catch (error) {
    console.error("Failed to fetch blog categories:", error);
    return NextResponse.json(
      { error: "Failed to fetch blog categories" },
      { status: 500 },
    );
  }
}

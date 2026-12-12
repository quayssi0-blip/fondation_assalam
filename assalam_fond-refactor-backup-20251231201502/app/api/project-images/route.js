import { NextResponse } from "next/server";
import {
  createProjectImage,
  getAllProjectImages,
} from "@/controllers/projectImagesController";
import { authorizeAdminRequest, CONTENT_ADMIN_ROLES } from "@/lib/auth";

export async function GET(request) {
  const authorization = await authorizeAdminRequest(
    request,
    CONTENT_ADMIN_ROLES,
  );
  if (authorization.response) return authorization.response;

  try {
    const { searchParams } = new URL(request.url);
    const project_id = searchParams.get("project_id");

    const filters = {};
    if (project_id) filters.project_id = project_id;

    const data = await getAllProjectImages(filters);
    return NextResponse.json(data);
  } catch (error) {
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
    const data = await createProjectImage(body);
    return NextResponse.json(data, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

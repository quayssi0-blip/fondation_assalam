import { NextResponse } from "next/server";
import {
  createComment,
  getAllComments,
} from "@/controllers/commentsController";
import { authorizeAdminRequest, MESSAGE_ADMIN_ROLES } from "@/lib/auth";

export async function GET(request) {
  const authorization = await authorizeAdminRequest(
    request,
    MESSAGE_ADMIN_ROLES,
  );
  if (authorization.response) return authorization.response;

  try {
    const data = await getAllComments();
    return NextResponse.json(data);
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request) {
  const authorization = await authorizeAdminRequest(
    request,
    MESSAGE_ADMIN_ROLES,
  );
  if (authorization.response) return authorization.response;

  try {
    const body = await request.json();
    const data = await createComment(body);
    return NextResponse.json(data, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

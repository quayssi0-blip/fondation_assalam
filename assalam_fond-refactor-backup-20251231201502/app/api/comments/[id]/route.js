import { NextResponse } from "next/server";
import {
  deleteComment,
  getCommentById,
  updateComment,
} from "@/controllers/commentsController";
import { authorizeAdminRequest, MESSAGE_ADMIN_ROLES } from "@/lib/auth";

export async function GET(request, { params }) {
  const authorization = await authorizeAdminRequest(
    request,
    MESSAGE_ADMIN_ROLES,
  );
  if (authorization.response) return authorization.response;

  try {
    const { id } = await params;
    const data = await getCommentById(id);
    return NextResponse.json(data);
  } catch (error) {
    const status = error.message === "Comment not found" ? 404 : 500;
    return NextResponse.json({ error: error.message }, { status });
  }
}

export async function PUT(request, { params }) {
  const authorization = await authorizeAdminRequest(
    request,
    MESSAGE_ADMIN_ROLES,
  );
  if (authorization.response) return authorization.response;

  try {
    const { id } = await params;
    const body = await request.json();
    const data = await updateComment(id, body);
    return NextResponse.json(data);
  } catch (error) {
    const status = error.message === "Comment not found" ? 404 : 500;
    return NextResponse.json({ error: error.message }, { status });
  }
}

export async function DELETE(_request, { params }) {
  const authorization = await authorizeAdminRequest(
    _request,
    MESSAGE_ADMIN_ROLES,
  );
  if (authorization.response) return authorization.response;

  try {
    const { id } = await params;
    await deleteComment(id);
    return NextResponse.json({ message: "Comment deleted successfully" });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

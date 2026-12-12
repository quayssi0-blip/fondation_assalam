import { NextResponse } from "next/server";
import {
  createMessage,
  getAllMessages,
} from "@/controllers/messagesController";
import { authorizeAdminRequest, MESSAGE_ADMIN_ROLES } from "@/lib/auth";

export async function GET(request) {
  const authorization = await authorizeAdminRequest(
    request,
    MESSAGE_ADMIN_ROLES,
  );
  if (authorization.response) return authorization.response;

  try {
    const { searchParams } = new URL(request.url);
    const data = await getAllMessages({
      page: searchParams.get("page"),
      limit: searchParams.get("limit"),
      search: searchParams.get("search"),
      status: searchParams.get("status"),
      sortBy: searchParams.get("sortBy"),
      sortOrder: searchParams.get("sortOrder"),
    });
    return NextResponse.json(data);
  } catch (error) {
    console.error("API Route - Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const result = await createMessage(body);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

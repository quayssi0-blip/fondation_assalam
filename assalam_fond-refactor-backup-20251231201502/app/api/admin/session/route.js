import { NextResponse } from "next/server";
import { authorizeAdminRequest } from "@/lib/auth";

export async function GET(request) {
  const authorization = await authorizeAdminRequest(request);
  if (authorization.response) return authorization.response;

  return NextResponse.json({ admin: authorization.user });
}

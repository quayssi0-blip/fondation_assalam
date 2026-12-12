import { NextResponse } from "next/server";
import { getDashboardMetrics } from "@/controllers/dashboardController";
import { authorizeAdminRequest, DASHBOARD_ADMIN_ROLES } from "@/lib/auth";

// Standardized error response format
const errorResponse = (message, status = 400, details = null) => {
  return NextResponse.json(
    {
      success: false,
      error: message,
      details: details,
      timestamp: new Date().toISOString(),
    },
    { status },
  );
};

// Success response format
const successResponse = (data, status = 200) => {
  return NextResponse.json(
    {
      success: true,
      data: data,
      timestamp: new Date().toISOString(),
    },
    { status },
  );
};

export async function GET(request) {
  const authorization = await authorizeAdminRequest(
    request,
    DASHBOARD_ADMIN_ROLES,
  );
  if (authorization.response) return authorization.response;

  try {
    console.log("GET /api/dashboard/metrics called");
    const data = await getDashboardMetrics();
    console.log("Dashboard metrics fetched successfully:", data);
    return successResponse(data);
  } catch (error) {
    console.error("Error fetching dashboard metrics:", error);
    return errorResponse("Failed to fetch dashboard metrics", 500, {
      originalError: error.message,
      stack: error.stack,
    });
  }
}

import { NextResponse } from "next/server";
import { getAnalyticsCharts } from "@/controllers/analyticsController";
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
    const { searchParams } = new URL(request.url);
    const period = searchParams.get("period") || "30d";
    const chartType = searchParams.get("chartType") || "all";

    console.log(
      "GET /api/analytics/charts called with period:",
      period,
      "chartType:",
      chartType,
    );
    const data = await getAnalyticsCharts(period, chartType);
    console.log("Analytics charts data fetched successfully");
    return successResponse(data);
  } catch (error) {
    console.error("Error fetching analytics charts data:", error);
    return errorResponse("Failed to fetch analytics charts data", 500, {
      originalError: error.message,
      stack: error.stack,
    });
  }
}

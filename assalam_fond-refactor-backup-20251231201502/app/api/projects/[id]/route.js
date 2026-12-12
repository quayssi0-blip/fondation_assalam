import { NextResponse } from "next/server";
import {
  updateProject,
  validateProjectData,
} from "@/controllers/projectsController";
import { authorizeAdminRequest, CONTENT_ADMIN_ROLES } from "@/lib/auth";
import { createAdminClient } from "@/utils/supabase/admin";
import { normalizeProjectStatus } from "@/utils/projectUtils";

const getSupabase = () => createAdminClient();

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

export async function GET(request, { params }) {
  const authorization = await authorizeAdminRequest(
    request,
    CONTENT_ADMIN_ROLES,
  );
  if (authorization.response) return authorization.response;

  try {
    // Await params Promise (Next.js 13+ requirement)
    const { id } = await params;

    if (!id) {
      return errorResponse("Project ID is required", 400);
    }

    const { data, error } = await getSupabase()
      .from("projects")
      .select("*")
      .eq("id", id)
      .single();

    if (error) {
      console.error("Supabase error:", error);
      return errorResponse("Project not found", 404);
    }

    return NextResponse.json({
      success: true,
      data: { ...data, status: normalizeProjectStatus(data.status) },
    });
  } catch (error) {
    console.error("Server error:", error);
    return errorResponse("Internal server error", 500);
  }
}

export async function PUT(request, { params }) {
  const authorization = await authorizeAdminRequest(
    request,
    CONTENT_ADMIN_ROLES,
  );
  if (authorization.response) return authorization.response;

  try {
    // Await params Promise (Next.js 13+ requirement)
    const { id } = await params;

    if (!id) {
      return errorResponse("Project ID is required", 400);
    }

    const requestData = await request.json();

    // Handle empty or null request data
    if (!requestData || Object.keys(requestData).length === 0) {
      return errorResponse("Request body is required", 400);
    }

    // Process the excerpt field - handle both excerpt and description
    const processedData = {
      ...requestData,
      // Ensure excerpt is properly mapped
      excerpt: requestData.excerpt || requestData.description,
      // Ensure arrays are properly handled
      content: Array.isArray(requestData.content) ? requestData.content : [],
      categories: Array.isArray(requestData.categories)
        ? requestData.categories
        : [],
      goals: Array.isArray(requestData.goals) ? requestData.goals : [],
      updated_at: new Date().toISOString(),
    };

    // Validate the processed data (which has proper excerpt mapping)
    // For updates, be less strict about content validation to allow saving incomplete content
    const validationErrors = validateProjectData(processedData, {
      allowIncompleteContent: true,
    });

    if (validationErrors.length > 0) {
      console.log("Validation errors:", validationErrors);
      return errorResponse("Validation failed", 400, {
        errors: validationErrors,
      });
    }

    // Remove id and unknown fields from update data if present
    delete processedData.id;
    // Remove featured field if it doesn't exist in database schema
    delete processedData.featured;
    // Remove share_on_social field if it doesn't exist in database schema
    delete processedData.share_on_social;

    const data = await updateProject(id, processedData);
    return successResponse(data);
  } catch (error) {
    console.error("Server error:", error);
    return errorResponse(`Update failed: ${error.message}`, 500, {
      originalError: error.message,
    });
  }
}

export async function DELETE(_request, { params }) {
  const authorization = await authorizeAdminRequest(
    _request,
    CONTENT_ADMIN_ROLES,
  );
  if (authorization.response) return authorization.response;

  try {
    // Await params Promise (Next.js 13+ requirement)
    const { id } = await params;

    if (!id) {
      return errorResponse("Project ID is required", 400);
    }

    const supabase = getSupabase();
    const { data: projectToDelete, error: projectLookupError } = await supabase
      .from("projects")
      .select("id, image")
      .eq("id", id)
      .maybeSingle();

    if (projectLookupError) {
      console.error(
        "Failed to load project before deletion:",
        projectLookupError,
      );
      return errorResponse("Failed to delete project", 500);
    }

    if (!projectToDelete) {
      return errorResponse("Project not found", 404);
    }

    const { data: images, error: imagesError } = await supabase
      .from("project_images")
      .select("image_url")
      .eq("project_id", id);

    if (imagesError) {
      console.error(
        "Failed to load project images before deletion:",
        imagesError,
      );
      return errorResponse("Failed to delete project", 500);
    }

    const { data: deletedProject, error } = await supabase
      .from("projects")
      .delete()
      .eq("id", id)
      .select("id");

    if (error) {
      console.error("Supabase error:", error);
      return errorResponse("Failed to delete project", 500);
    }

    if (!deletedProject?.length) {
      return errorResponse("Project not found", 404);
    }

    // The foreign key cascades project_images rows, but Supabase Storage
    // objects need explicit cleanup.
    const imageUrls = [
      projectToDelete.image,
      ...(images || []).map((image) => image.image_url),
    ];
    for (const imageUrl of imageUrls) {
      try {
        const publicMarker = "/storage/v1/object/public/";
        const markerIndex = imageUrl?.indexOf(publicMarker) ?? -1;
        if (markerIndex < 0) continue;

        const bucketAndPath = imageUrl.slice(markerIndex + publicMarker.length);
        const separatorIndex = bucketAndPath.indexOf("/");
        if (separatorIndex < 1) continue;

        const bucket = decodeURIComponent(
          bucketAndPath.slice(0, separatorIndex),
        );
        const path = decodeURIComponent(
          bucketAndPath.slice(separatorIndex + 1),
        );
        const { error: storageError } = await supabase.storage
          .from(bucket)
          .remove([path]);
        if (storageError) {
          console.warn(
            "Failed to remove project image from storage:",
            storageError,
          );
        }
      } catch (storageError) {
        console.warn(
          "Failed to parse project image URL for cleanup:",
          storageError,
        );
      }
    }

    return NextResponse.json({
      success: true,
      message: "Project deleted successfully",
    });
  } catch (error) {
    console.error("Server error:", error);
    return errorResponse("Internal server error", 500);
  }
}

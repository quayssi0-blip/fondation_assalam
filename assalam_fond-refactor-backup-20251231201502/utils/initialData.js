import { getAllBlogPosts } from "../controllers/blogPostsController";
import {
  attachProjectImages,
  getUsableProjectImages,
  resolveBlogImage,
} from "./mediaImages";
import { mergeProjectTranslation } from "./projectTranslationUtils";
import { createAdminClient } from "./supabase/client";

/**
 * Fetches initial application data on the server side
 * @param {string} locale - The current locale
 * @returns {Promise<Object>} Initial data object
 */
export async function getInitialAppData(locale = "") {
  try {
    console.log("Fetching initial app data for locale:", locale);
    const supabase = createAdminClient();

    // Fetch blogs using the controller (includes translations)
    const blogsData = await getAllBlogPosts({
      page: 1,
      limit: 100, // Reasonable limit for initial load
      locale,
      sortBy: "published_at",
      sortOrder: "desc",
      status: "published",
    });

    // Fetch projects and images
    const [projectsRes, configRes, imagesRes] = await Promise.all([
      supabase
        .from("projects")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50),
      supabase.from("config_site").select("*").single(),
      supabase.from("project_images").select("*"),
    ]);

    let projectsData = projectsRes.data || [];
    const configData = configRes.data || null;
    const imagesData = imagesRes.data || [];

    // Process translations if locale is specified
    if (locale) {
      const { data: translationsData, error: translationsError } =
        await supabase
          .from("project_translations")
          .select(
            "project_id, title, excerpt, people_helped, location, categories, goals, content, lang",
          )
          .eq("lang", locale);

      if (!translationsError && translationsData) {
        // Create a map of project_id -> translation
        const translationsMap = {};
        translationsData.forEach((translation) => {
          translationsMap[translation.project_id] = translation;
        });

        // Merge translations into projects
        projectsData = projectsData.map((project) =>
          mergeProjectTranslation(project, translationsMap[project.id]),
        );
      } else if (translationsError) {
        console.error(
          "Error fetching project translations:",
          translationsError,
        );
      }
    }

    // Associate images with projects
    const usableImages = getUsableProjectImages(imagesData);

    return {
      blogs: (blogsData.blogs || []).map((blog, index) => ({
        ...blog,
        image: resolveBlogImage(blog, usableImages, index),
      })),
      projects: attachProjectImages(projectsData, usableImages),
      siteConfig: configData,
      allProjectImages: usableImages,
    };
  } catch (error) {
    console.error("Error fetching initial app data:", error);
    // Return empty data to prevent app crash
    return {
      blogs: [],
      projects: [],
      siteConfig: null,
      allProjectImages: [],
    };
  }
}

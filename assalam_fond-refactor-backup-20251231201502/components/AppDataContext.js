"use client";
import { useParams } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  attachProjectImages,
  getUsableProjectImages,
  resolveBlogImage,
} from "@/utils/mediaImages";
import { mergeProjectTranslation } from "@/utils/projectTranslationUtils";
import { normalizeProjectStatus } from "@/utils/projectUtils";
import { createClient } from "@/utils/supabase/client";

const AppDataContext = createContext();

/**
 * @typedef {Object} AppDataContextType
 * @property {Array} blogs - Blog posts data
 * @property {Array} projects - Projects data
 * @property {Array} allProjectImages - All project images
 * @property {boolean} loading - Loading state
 * @property {string} selectedLanguage - Selected language
 * @property {Function} setSelectedLanguage - Function to set selected language
 * @property {Function} addComment - Function to add a comment
 * @property {Function} sendMessage - Function to send a message
 * @property {Function} refreshData - Function to refresh data
 */

export const AppDataProvider = ({ children, initialData = {} }) => {
  const { locale } = useParams();

  // Initialize state with server-provided data to prevent hydration mismatch
  const [blogs, setBlogs] = useState(initialData.blogs || []);
  const [projects, setProjects] = useState(initialData.projects || []);
  const [allProjectImages, setAllProjectImages] = useState(
    initialData.allProjectImages || [],
  );
  const [loading, setLoading] = useState(
    !Array.isArray(initialData.blogs) || initialData.blogs.length === 0,
  );
  const [blogsError, setBlogsError] = useState(null);

  const [selectedLanguage, setSelectedLanguage] = useState(() => {
    if (typeof window === "undefined") return "fr";
    try {
      return localStorage.getItem("admin_selected_language") || "fr";
    } catch (_e) {
      return "fr";
    }
  });

  // 1. Fetching Function l-ga3 l-tables
  const fetchData = useCallback(async () => {
    setLoading(true);

    let blogsData = [];
    let projectsData = [];
    let imagesData = [];

    try {
      const blogsRes = await fetch(
        `/api/blog-posts?locale=${locale || ""}&limit=1000&status=published`,
      );
      const data = await blogsRes.json();
      if (!blogsRes.ok) {
        throw new Error(data.error || "Failed to fetch blog posts");
      }
      blogsData = Array.isArray(data.blogs) ? data.blogs : [];
      setBlogsError(null);
    } catch (error) {
      setBlogsError(error.message);
      console.error("Error fetching blog_posts:", error);
      console.error("Error details:", {
        message: error.message,
        name: error.name,
        stack: error.stack,
      });
    }

    try {
      // Fetch projects
      const supabase = createClient();
      const { data: projectsList, error: projectsError } = await supabase
        .from("projects")
        .select("*")
        .order("created_at", { ascending: true });

      if (projectsError) throw projectsError;

      projectsData = projectsList;

      // If locale is specified, fetch and merge translations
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
          projectsData = projectsList.map((project) =>
            mergeProjectTranslation(project, translationsMap[project.id]),
          );
        } else if (translationsError) {
          console.error(
            "Error fetching project translations:",
            translationsError,
          );
        }
      }
    } catch (error) {
      console.error("Error fetching projects:", error);
      console.error("Error details:", {
        message: error.message,
        name: error.name,
        stack: error.stack,
      });
    }

    try {
      const supabase = createClient();
      const imagesRes = await supabase.from("project_images").select("*");
      imagesData = imagesRes.data || [];
    } catch (error) {
      console.error("Error fetching project_images:", error);
      console.error("Error details:", {
        message: error.message,
        name: error.name,
        stack: error.stack,
      });
    }

    const usableImages = getUsableProjectImages(imagesData);

    setBlogs(
      blogsData.map((blog, index) => ({
        ...blog,
        image: resolveBlogImage(blog, usableImages, index),
      })),
    );
    setProjects(
      attachProjectImages(
        projectsData.map((project) => ({
          ...project,
          status: normalizeProjectStatus(project.status),
        })),
        usableImages,
      ),
    );
    setAllProjectImages(usableImages);

    setLoading(false);
  }, [locale]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem("admin_selected_language", selectedLanguage);
    } catch (_e) {
      // ignore
    }
  }, [selectedLanguage]);

  // 2. Add Comment (Table: comments)
  const addComment = useCallback(
    async (commentData) => {
      try {
        const response = await fetch("/api/blog-comments", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(commentData),
        });
        const data = await response.json();
        if (!response.ok) {
          return {
            data: null,
            error: new Error(data.error || "Failed to add comment"),
          };
        }

        if (data.status === "approved") await fetchData();
        return { data, error: null };
      } catch (error) {
        console.error("Error adding comment:", error);
        console.error("Error details:", {
          message: error.message,
          name: error.name,
          stack: error.stack,
        });
        return { data: null, error };
      }
    },
    [fetchData],
  );

  // 3. Send Message (Table: messages)
  const sendMessage = useCallback(async (messageData) => {
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("messages")
        .insert([messageData]);
      return { data, error };
    } catch (error) {
      console.error("Error sending message:", error);
      console.error("Error details:", {
        message: error.message,
        name: error.name,
        stack: error.stack,
      });
      return { data: null, error };
    }
  }, []);

  // Memoize the context value to prevent unnecessary re-renders
  const contextValue = useMemo(
    () => ({
      blogs,
      projects,
      allProjectImages,
      loading,
      blogsError,
      selectedLanguage,
      setSelectedLanguage,
      addComment,
      sendMessage,
      refreshData: fetchData,
    }),
    [
      blogs,
      projects,
      allProjectImages,
      loading,
      blogsError,
      selectedLanguage,
      addComment,
      sendMessage,
      fetchData,
    ],
  );

  return (
    <AppDataContext.Provider value={contextValue}>
      {children}
    </AppDataContext.Provider>
  );
};

export const useAppData = () => useContext(AppDataContext);

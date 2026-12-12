"use client";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { authenticatedFetch } from "@/utils/api";
import { blogTagsToInput } from "@/utils/blogTags";

export function useBlogData() {
  const [blogs, setBlogs] = useState([]);
  const [blogsLoading, setBlogsLoading] = useState(false);
  const [blogsError, setBlogsError] = useState(null);
  const [blogCategories, setBlogCategories] = useState([]);

  // Form state
  const [isEditingBlog, setIsEditingBlog] = useState(false);
  const [currentBlog, setCurrentBlog] = useState(null);
  const [blogFormData, setBlogFormData] = useState({
    slug: "",
    category: "",
    status: "draft",
    published_at: "",
    tags: "",
    image: "",
    share_on_social: false,
    title: { fr: "", en: "", ar: "" },
    excerpt: { fr: "", en: "", ar: "" },
    content: { fr: "", en: "", ar: "" },
    contentBlocks: { fr: [], en: [], ar: [] },
  });

  // Filters and pagination
  const [blogSearch, setBlogSearch] = useState("");
  const [blogStatusFilter, setBlogStatusFilter] = useState("all");
  const [blogCategoryFilter, setBlogCategoryFilter] = useState("all");
  const [blogSortBy, setBlogSortBy] = useState("updated_at");
  const [blogSortOrder, setBlogSortOrder] = useState("desc");
  const [blogPage, setBlogPage] = useState(1);
  const [blogPageSize, setBlogPageSize] = useState(10);
  const [blogTotal, setBlogTotal] = useState(0);

  const fetchBlogs = useCallback(async () => {
    setBlogsLoading(true);
    setBlogsError(null);
    try {
      const params = new URLSearchParams({
        page: blogPage.toString(),
        limit: blogPageSize.toString(),
        search: blogSearch,
        status: blogStatusFilter,
        category: blogCategoryFilter,
        sortBy: blogSortBy,
        sortOrder: blogSortOrder,
      });

      const response = await authenticatedFetch(`/api/blog-posts?${params}`);

      if (!response.ok) throw new Error("Failed to fetch blog posts");
      const data = await response.json();
      setBlogs(data.blogs || []);
      setBlogTotal(data.total || 0);
    } catch (error) {
      console.error("Error in fetchBlogs:", error);
      setBlogsError(error.message);
      toast.error(`Failed to fetch blog posts: ${error.message}`);
    } finally {
      setBlogsLoading(false);
    }
  }, [
    blogPage,
    blogPageSize,
    blogSearch,
    blogStatusFilter,
    blogCategoryFilter,
    blogSortBy,
    blogSortOrder,
  ]);

  const fetchBlogCategories = useCallback(async () => {
    try {
      const response = await authenticatedFetch("/api/blog-posts/categories");
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Failed to fetch blog categories");
      }
      const categories = Array.isArray(data.categories) ? data.categories : [];
      setBlogCategories(categories);
      setBlogCategoryFilter((current) =>
        current !== "all" && !categories.includes(current) ? "all" : current,
      );
    } catch (error) {
      console.error("Error fetching blog categories:", error);
      toast.error(`Failed to fetch blog categories: ${error.message}`);
    }
  }, []);

  const openBlogForm = useCallback(async (blog = null) => {
    setCurrentBlog(blog);
    if (blog) {
      try {
        // Load full multilingual data when editing
        const response = await authenticatedFetch(
          `/api/blog-posts/${blog.id}/translations`,
        );
        if (!response.ok) {
          throw new Error("Failed to load blog data");
        }
        const multilingualData = await response.json();
        setBlogFormData(multilingualData);
      } catch (error) {
        console.error("Error loading blog with translations:", error);
        // Fallback to basic blog data with multilingual structure
        const fallbackData = {
          slug: blog.slug || "",
          category: blog.category || "",
          status: blog.status || "draft",
          published_at: blog.published_at
            ? String(blog.published_at).slice(0, 10)
            : "",
          tags: blogTagsToInput(blog.tags),
          image: blog.image || "",
          share_on_social: Boolean(blog.share_on_social),
          title: {
            fr: blog.title || "",
            en: blog.title_en || "",
            ar: blog.title_ar || "",
          },
          excerpt: {
            fr: blog.excerpt || "",
            en: blog.excerpt_en || "",
            ar: blog.excerpt_ar || "",
          },
          content: {
            fr: blog.content || "",
            en: blog.content_en || "",
            ar: blog.content_ar || "",
          },
          contentBlocks: {
            fr: blog.content_blocks || [],
            en: [],
            ar: [],
          },
        };
        setBlogFormData(fallbackData);
      }
    } else {
      // For new blogs, initialize with empty multilingual structure
      setBlogFormData({
        slug: "",
        category: "",
        status: "draft",
        published_at: "",
        tags: "",
        image: "",
        share_on_social: false,
        title: { fr: "", en: "", ar: "" },
        excerpt: { fr: "", en: "", ar: "" },
        content: { fr: "", en: "", ar: "" },
        contentBlocks: { fr: [], en: [], ar: [] },
      });
    }
    setIsEditingBlog(true);
  }, []);

  const closeBlogForm = useCallback(() => {
    setIsEditingBlog(false);
    setCurrentBlog(null);
  }, []);

  const handleBlogSubmit = useCallback(
    async (e, formData) => {
      e.preventDefault();
      try {
        // Handle multilingual form data structure
        let formDataToSubmit = { ...formData };

        // If we have multilingual structure, transform it for the API
        if (
          formDataToSubmit.title &&
          typeof formDataToSubmit.title === "object"
        ) {
          // Create a new object with the transformed structure
          const transformedData = {
            // French values as main record fields
            title: formDataToSubmit.title.fr || "",
            excerpt: formDataToSubmit.excerpt.fr || "",
            content: formDataToSubmit.content.fr || "",
            content_blocks: formDataToSubmit.contentBlocks?.fr || [],

            // Translation fields
            title_en: formDataToSubmit.title.en || "",
            excerpt_en: formDataToSubmit.excerpt.en || "",
            content_en: formDataToSubmit.content.en || "",
            content_blocks_en: formDataToSubmit.contentBlocks?.en || [],
            title_ar: formDataToSubmit.title.ar || "",
            excerpt_ar: formDataToSubmit.excerpt.ar || "",
            content_ar: formDataToSubmit.content.ar || "",
            content_blocks_ar: formDataToSubmit.contentBlocks?.ar || [],

            // Copy other fields
            slug: formDataToSubmit.slug || "",
            category: formDataToSubmit.category || "",
            status: formDataToSubmit.status || "draft",
            published_at: formDataToSubmit.published_at || "",
            tags: formDataToSubmit.tags || "",
            image: formDataToSubmit.image || "",
            share_on_social: Boolean(formDataToSubmit.share_on_social),
          };

          formDataToSubmit = transformedData;
        }

        // Auto-generate slug if not provided
        if (!formDataToSubmit.slug && formDataToSubmit.title) {
          formDataToSubmit.slug = formDataToSubmit.title
            .toLowerCase()
            .replace(/\s+/g, "-");
        }

        // Auto-set published_at if status is published and published_at is not set
        if (
          formDataToSubmit.status === "published" &&
          !formDataToSubmit.published_at
        ) {
          formDataToSubmit.published_at = new Date().toISOString();
        }

        const url = currentBlog
          ? `/api/blog-posts/${currentBlog.id}`
          : "/api/blog-posts";
        const method = currentBlog ? "PUT" : "POST";

        const response = await authenticatedFetch(url, {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(formDataToSubmit),
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.error || "Failed to save blog post");
        }

        toast.success(
          currentBlog
            ? "Blog post updated successfully!"
            : "Blog post created successfully!",
        );
        fetchBlogs(); // Refresh the list
        fetchBlogCategories();
        closeBlogForm();
      } catch (error) {
        toast.error(`Failed to save blog post: ${error.message}`);
        return false;
      }
    },
    [currentBlog, fetchBlogs, fetchBlogCategories, closeBlogForm],
  );

  const handleDeleteBlog = useCallback(
    async (id) => {
      if (!confirm("Are you sure you want to delete this blog post?")) return;
      try {
        const response = await authenticatedFetch(`/api/blog-posts/${id}`, {
          method: "DELETE",
        });
        if (!response.ok) throw new Error("Failed to delete blog post");
        toast.success("Blog post deleted successfully!");
        fetchBlogs(); // Refresh the list
        fetchBlogCategories();
      } catch (error) {
        toast.error(`Failed to delete blog post: ${error.message}`);
      }
    },
    [fetchBlogs, fetchBlogCategories],
  );

  // Filter and sort handlers
  const handleSearchChange = useCallback((search) => {
    setBlogSearch(search);
    setBlogPage(1); // Reset to first page when searching
  }, []);

  const handleStatusFilterChange = useCallback((status) => {
    setBlogStatusFilter(status);
    setBlogPage(1); // Reset to first page when filtering
  }, []);

  const handleCategoryFilterChange = useCallback((category) => {
    setBlogCategoryFilter(category);
    setBlogPage(1); // Reset to first page when filtering
  }, []);

  const handleSortChange = useCallback((field, order) => {
    setBlogSortBy(field);
    setBlogSortOrder(order);
    setBlogPage(1); // Reset to first page when sorting
  }, []);

  const handlePageChange = useCallback((page) => {
    setBlogPage(page);
  }, []);

  const handlePageSizeChange = useCallback((pageSize) => {
    setBlogPageSize(pageSize);
    setBlogPage(1); // Reset to first page when changing page size
  }, []);

  return {
    // State
    blogs,
    blogsLoading,
    blogsError,
    blogCategories,
    isEditingBlog,
    currentBlog,
    blogFormData,

    // Filters and pagination
    blogSearch,
    blogStatusFilter,
    blogCategoryFilter,
    blogSortBy,
    blogSortOrder,
    blogPage,
    blogPageSize,
    blogTotal,

    // Actions
    fetchBlogs,
    fetchBlogCategories,
    openBlogForm,
    closeBlogForm,
    handleBlogSubmit,
    handleDeleteBlog,

    // Filter handlers
    handleSearchChange,
    handleStatusFilterChange,
    handleCategoryFilterChange,
    handleSortChange,
    handlePageChange,
    handlePageSizeChange,

    // Form data handler
    setBlogFormData,
  };
}

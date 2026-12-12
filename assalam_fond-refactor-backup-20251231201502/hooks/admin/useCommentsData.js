"use client";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { authenticatedFetch } from "@/utils/api";
import { createClient } from "@/utils/supabase/client";

export function useCommentsData() {
  const [comments, setComments] = useState([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentsError, setCommentsError] = useState(null);

  // Form state
  const [isEditingComment, setIsEditingComment] = useState(false);
  const [isViewingComment, setIsViewingComment] = useState(false);
  const [currentComment, setCurrentComment] = useState(null);
  const [commentFormData, setCommentFormData] = useState({
    content: "",
    name: "",
    email: "",
    post_id: "",
    status: "pending",
  });

  // Filters and pagination
  const [commentSearch, setCommentSearch] = useState("");
  const [commentStatusFilter, setCommentStatusFilter] = useState("all");
  const [commentSortBy, setCommentSortBy] = useState("created_at");
  const [commentSortOrder, setCommentSortOrder] = useState("desc");
  const [commentPage, setCommentPage] = useState(1);
  const [commentPageSize, setCommentPageSize] = useState(10);
  const [commentTotal, setCommentTotal] = useState(0);

  const fetchComments = useCallback(async () => {
    setCommentsLoading(true);
    setCommentsError(null);
    try {
      const response = await authenticatedFetch("/api/admin/blog-comments");
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(
          payload?.error ||
            `Failed to fetch blog comments (HTTP ${response.status})`,
        );
      }

      const blogComments = Array.isArray(payload) ? payload : [];
      const normalized = blogComments
        .filter((comment) => {
          const matchesStatus =
            commentStatusFilter === "all" ||
            comment.status === commentStatusFilter;
          const term = commentSearch.trim().toLowerCase();
          const matchesSearch =
            !term ||
            [
              comment.author_name,
              comment.author_email,
              comment.content,
              comment.post_title,
            ].some((value) =>
              String(value || "")
                .toLowerCase()
                .includes(term),
            );
          return matchesStatus && matchesSearch;
        })
        .sort((a, b) => {
          const left = a[commentSortBy] ?? a.created_at ?? "";
          const right = b[commentSortBy] ?? b.created_at ?? "";
          const order = String(left).localeCompare(String(right), undefined, {
            numeric: true,
          });
          return commentSortOrder === "asc" ? order : -order;
        });
      setCommentTotal(normalized.length);
      const start = (commentPage - 1) * commentPageSize;
      setComments(normalized.slice(start, start + commentPageSize));
    } catch (error) {
      console.error("Error in fetchComments:", error);
      setCommentsError(error.message);
      toast.error(`Failed to fetch comments: ${error.message}`);
    } finally {
      setCommentsLoading(false);
    }
  }, [
    commentPage,
    commentPageSize,
    commentSearch,
    commentStatusFilter,
    commentSortBy,
    commentSortOrder,
  ]);

  const openCommentForm = useCallback((comment = null) => {
    setCurrentComment(comment);
    if (comment) {
      setCommentFormData({
        content: comment.content || "",
        name: comment.author_name || comment.name || "",
        email: comment.author_email || comment.email || "",
        post_id: comment.post_id || "",
        status: comment.status || "pending",
      });
    } else {
      setCommentFormData({
        content: "",
        name: "",
        email: "",
        post_id: "",
        status: "pending",
      });
    }
    setIsEditingComment(true);
  }, []);

  const closeCommentForm = useCallback(() => {
    setIsEditingComment(false);
    setCurrentComment(null);
  }, []);

  const openCommentView = useCallback((comment) => {
    setCurrentComment(comment);
    setIsViewingComment(true);
  }, []);

  const closeCommentView = useCallback(() => {
    setIsViewingComment(false);
    setCurrentComment(null);
  }, []);

  const handleCommentSubmit = useCallback(
    async (e, formData) => {
      e.preventDefault();
      try {
        const url = currentComment
          ? `/api/comments/${currentComment.id}`
          : "/api/comments";
        const method = currentComment ? "PUT" : "POST";

        const response = await authenticatedFetch(url, {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(formData),
        });

        if (!response.ok) {
          const errorData = await response.json();
          throw new Error(errorData.error || "Failed to save comment");
        }

        toast.success(
          currentComment
            ? "Comment updated successfully!"
            : "Comment created successfully!",
        );
        fetchComments(); // Refresh the list
        closeCommentForm();
      } catch (error) {
        toast.error(`Failed to save comment: ${error.message}`);
        throw error;
      }
    },
    [currentComment, fetchComments, closeCommentForm],
  );

  const handleDeleteComment = useCallback(
    async (id, source) => {
      if (!confirm("Are you sure you want to delete this comment?")) return;
      try {
        let url = `/api/comments/${id}`;
        const headers = {};
        if (source === "blog_comments") {
          const {
            data: { session },
          } = await createClient().auth.getSession();
          if (!session?.access_token)
            throw new Error("Administrator session expired");
          url = `/api/admin/blog-comments/${id}`;
          headers.Authorization = `Bearer ${session.access_token}`;
        }
        const response = await (source === "blog_comments"
          ? fetch(url, { method: "DELETE", headers })
          : authenticatedFetch(url, { method: "DELETE", headers }));
        if (!response.ok) throw new Error("Failed to delete comment");
        toast.success("Comment deleted successfully!");
        fetchComments(); // Refresh the list
      } catch (error) {
        toast.error(`Failed to delete comment: ${error.message}`);
      }
    },
    [fetchComments],
  );

  const handleBlogModeration = useCallback(
    async (comment, action) => {
      const values = {
        approve: { is_approved: true, is_published: false },
        publish: { is_approved: true, is_published: true },
        unpublish: { is_approved: true, is_published: false },
      };
      const supabase = createClient();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token)
        throw new Error("Administrator session expired");
      try {
        const response = await fetch(`/api/admin/blog-comments/${comment.id}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify(values[action]),
        });
        if (!response.ok)
          throw new Error((await response.json()).error || "Moderation failed");
        toast.success("Blog comment updated");
        await fetchComments();
      } catch (error) {
        toast.error(`Failed to moderate comment: ${error.message}`);
      }
    },
    [fetchComments],
  );

  // Filter and sort handlers
  const handleSearchChange = useCallback((search) => {
    setCommentSearch(search);
    setCommentPage(1); // Reset to first page when searching
  }, []);

  const handleStatusFilterChange = useCallback((status) => {
    setCommentStatusFilter(status);
    setCommentPage(1); // Reset to first page when filtering
  }, []);

  const handleSortChange = useCallback((field, order) => {
    setCommentSortBy(field);
    setCommentSortOrder(order);
    setCommentPage(1); // Reset to first page when sorting
  }, []);

  const handlePageChange = useCallback((page) => {
    setCommentPage(page);
  }, []);

  const handlePageSizeChange = useCallback((pageSize) => {
    setCommentPageSize(pageSize);
    setCommentPage(1); // Reset to first page when changing page size
  }, []);

  return {
    // State
    comments,
    commentsLoading,
    commentsError,
    isEditingComment,
    isViewingComment,
    currentComment,
    commentFormData,

    // Filters and pagination
    commentSearch,
    commentStatusFilter,
    commentSortBy,
    commentSortOrder,
    commentPage,
    commentPageSize,
    commentTotal,

    // Actions
    fetchComments,
    openCommentForm,
    closeCommentForm,
    openCommentView,
    closeCommentView,
    handleCommentSubmit,
    handleDeleteComment,
    handleBlogModeration,

    // Filter handlers
    handleSearchChange,
    handleStatusFilterChange,
    handleSortChange,
    handlePageChange,
    handlePageSizeChange,

    // Form data handler
    setCommentFormData,
  };
}

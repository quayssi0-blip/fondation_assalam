import { createAdminClient } from "@/utils/supabase/admin";

const getSupabase = () => createAdminClient();

export const getDashboardMetrics = async () => {
  try {
    // Get total counts for all entities
    const [
      projectsResult,
      blogPostsResult,
      commentsResult,
      blogCommentsResult,
      messagesResult,
      adminsResult,
      projectImagesResult,
    ] = await Promise.all([
      getSupabase()
        .from("projects")
        .select("*", { count: "exact", head: true }),
      getSupabase()
        .from("blog_posts")
        .select("*", { count: "exact", head: true }),
      getSupabase()
        .from("comments")
        .select("*", { count: "exact", head: true }),
      getSupabase()
        .from("blog_comments")
        .select("*", { count: "exact", head: true }),
      getSupabase()
        .from("messages")
        .select("*", { count: "exact", head: true }),
      getSupabase().from("admins").select("*", { count: "exact", head: true }),
      getSupabase()
        .from("project_images")
        .select("*", { count: "exact", head: true }),
    ]);

    // Get recent activities (last 7 days)
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const [
      recentProjects,
      recentBlogPosts,
      recentComments,
      recentBlogComments,
      recentMessages,
    ] = await Promise.all([
      getSupabase()
        .from("projects")
        .select("id, title, created_at, updated_at")
        .gte("created_at", sevenDaysAgo.toISOString())
        .order("created_at", { ascending: false })
        .limit(5),
      getSupabase()
        .from("blog_posts")
        .select("id, title, created_at, updated_at")
        .gte("created_at", sevenDaysAgo.toISOString())
        .order("created_at", { ascending: false })
        .limit(5),
      getSupabase()
        .from("comments")
        .select("id, name, created_at")
        .gte("created_at", sevenDaysAgo.toISOString())
        .order("created_at", { ascending: false })
        .limit(5),
      getSupabase()
        .from("blog_comments")
        .select("id, name, created_at")
        .gte("created_at", sevenDaysAgo.toISOString())
        .order("created_at", { ascending: false })
        .limit(5),
      getSupabase()
        .from("messages")
        .select("id, name, email, created_at")
        .gte("created_at", sevenDaysAgo.toISOString())
        .order("created_at", { ascending: false })
        .limit(5),
    ]);

    // Fetch each table's last-week activity once instead of issuing 35 daily
    // count queries in series. The returned rows are small and bounded by 7 days.
    const [weekProjects, weekBlogPosts, weekComments, weekBlogComments, weekMessages] =
      await Promise.all([
        getSupabase().from("projects").select("created_at").gte("created_at", sevenDaysAgo.toISOString()),
        getSupabase().from("blog_posts").select("created_at").gte("created_at", sevenDaysAgo.toISOString()),
        getSupabase().from("comments").select("created_at").gte("created_at", sevenDaysAgo.toISOString()),
        getSupabase().from("blog_comments").select("created_at").gte("created_at", sevenDaysAgo.toISOString()),
        getSupabase().from("messages").select("created_at").gte("created_at", sevenDaysAgo.toISOString()),
      ]);

    const dayCounts = new Map();
    const addRows = (rows, key) => {
      for (const row of rows || []) {
        const day = new Date(row.created_at).toISOString().split("T")[0];
        const counts = dayCounts.get(day) || { projects: 0, blogPosts: 0, comments: 0, messages: 0 };
        counts[key]++;
        dayCounts.set(day, counts);
      }
    };
    addRows(weekProjects.data, "projects");
    addRows(weekBlogPosts.data, "blogPosts");
    addRows(weekComments.data, "comments");
    addRows(weekBlogComments.data, "comments");
    addRows(weekMessages.data, "messages");
    const dailyActivity = [];
    for (let i = 6; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const day = date.toISOString().split("T")[0];
      dailyActivity.push({ date: day, ...(dayCounts.get(day) || { projects: 0, blogPosts: 0, comments: 0, messages: 0 }) });
    }

    // Prepare recent activities for display
    const projectActivities = (recentProjects.data || []).map((project) => ({
      id: project.id,
      activity: `New project created: ${project.title}`,
      user: "Admin",
      time: formatTimeAgo(project.created_at),
      createdAt: project.created_at,
      status: "Success",
      type: "project",
    }));

    const blogActivities = (recentBlogPosts.data || []).map((post) => ({
      id: post.id,
      activity: `Blog post published: ${post.title}`,
      user: "Admin",
      time: formatTimeAgo(post.created_at),
      createdAt: post.created_at,
      status: "Success",
      type: "blog",
    }));

    const commentActivities = [
      ...(recentComments.data || []),
      ...(recentBlogComments.data || []),
    ].map((comment) => ({
      id: comment.id,
      activity: `New comment from ${comment.name}`,
      user: comment.name,
      time: formatTimeAgo(comment.created_at),
      createdAt: comment.created_at,
      status: "Review",
      type: "comment",
    }));

    const messageActivities = (recentMessages.data || []).map((message) => ({
      id: message.id,
      activity: `Contact message from ${message.name}`,
      user: message.name,
      time: formatTimeAgo(message.created_at),
      createdAt: message.created_at,
      status: "Pending",
      type: "message",
    }));

    const recentActivities = [
      ...projectActivities,
      ...blogActivities,
      ...commentActivities,
      ...messageActivities,
    ]
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 10)
      .map(({ createdAt: _createdAt, ...activity }) => activity);

    return {
      counts: {
        totalProjects: projectsResult.count || 0,
        totalBlogPosts: blogPostsResult.count || 0,
        totalComments:
          (commentsResult.count || 0) + (blogCommentsResult.count || 0),
        totalMessages: messagesResult.count || 0,
        totalAdmins: adminsResult.count || 0,
        totalProjectImages: projectImagesResult.count || 0,
      },
      recentActivities,
      dailyActivity,
      summary: {
        totalItems:
          (projectsResult.count || 0) +
          (blogPostsResult.count || 0) +
          (commentsResult.count || 0) +
          (blogCommentsResult.count || 0) +
          (messagesResult.count || 0),
        activeContent:
          (projectsResult.count || 0) + (blogPostsResult.count || 0),
        userInteractions:
          (commentsResult.count || 0) +
          (blogCommentsResult.count || 0) +
          (messagesResult.count || 0),
      },
    };
  } catch (error) {
    console.error("Error fetching dashboard metrics:", error);
    throw error;
  }
};

// Helper function to format time ago
const formatTimeAgo = (dateString) => {
  const now = new Date();
  const date = new Date(dateString);
  const diffInMs = now - date;
  const diffInMinutes = Math.floor(diffInMs / (1000 * 60));
  const diffInHours = Math.floor(diffInMs / (1000 * 60 * 60));
  const diffInDays = Math.floor(diffInMs / (1000 * 60 * 60 * 24));

  if (diffInMinutes < 60) {
    return `${diffInMinutes} minute${diffInMinutes !== 1 ? "s" : ""} ago`;
  } else if (diffInHours < 24) {
    return `${diffInHours} hour${diffInHours !== 1 ? "s" : ""} ago`;
  } else {
    return `${diffInDays} day${diffInDays !== 1 ? "s" : ""} ago`;
  }
};

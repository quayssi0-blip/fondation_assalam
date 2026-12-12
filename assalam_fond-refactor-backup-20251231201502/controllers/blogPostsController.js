import { normalizeBlogContentBlocks } from "@/utils/blogContent";
import { createAdminClient } from "@/utils/supabase/client";

const getSupabase = () => createAdminClient();

const isMissingBlogTranslationsRelation = (error) =>
  ["42P01", "PGRST200", "PGRST205"].includes(error?.code) ||
  (/blogs_translation/i.test(error?.message || "") &&
    /relation|relationship|table|schema cache|not found|does not exist/i.test(
      error?.message || "",
    ));

const normalizeBlogComments = (blogs) =>
  blogs.map((blog) => ({
    ...blog,
    comments: (blog.comments || []).map((comment) => ({
      ...comment,
      post_id: comment.blog_id,
      content: comment.message,
      parent_id: comment.parent_id ?? null,
    })),
  }));

export const getAllBlogPosts = async (filters = {}) => {
  const {
    page = 1,
    limit = 10,
    search = "",
    status = "all",
    category = "all",
    sortBy = "updated_at",
    sortOrder = "desc",
    locale,
  } = filters;

  console.log("getAllBlogPosts called with filters:", filters);

  const includesTranslations = Boolean(locale && locale !== "fr");
  const buildQuery = (withTranslations) => {
    let query = getSupabase()
      .from("blog_posts")
      .select(
        withTranslations
          ? `
              *,
              comments:blog_comments(*),
              blogs_translation!left(title, excerpt, content, content_blocks, lang)
            `
          : "*, comments:blog_comments(*)",
        { count: "exact" },
      );

    if (search) {
      if (withTranslations) {
        query = query.or(
          `title.ilike.%${search}%,content.ilike.%${search}%,excerpt.ilike.%${search}%,blogs_translation.title.ilike.%${search}%,blogs_translation.content.ilike.%${search}%,blogs_translation.excerpt.ilike.%${search}%`,
        );
      } else {
        query = query.or(
          `title.ilike.%${search}%,content.ilike.%${search}%,excerpt.ilike.%${search}%`,
        );
      }
    }

    if (status !== "all") {
      query = query.eq("status", status);
    }

    if (category !== "all") {
      query = query.eq("category", category);
    }

    query = query.order(sortBy, { ascending: sortOrder === "asc" });

    const from = (page - 1) * limit;
    const to = from + limit - 1;
    return query.range(from, to);
  };

  let { data, error, count } = await buildQuery(includesTranslations);

  if (
    error &&
    includesTranslations &&
    isMissingBlogTranslationsRelation(error)
  ) {
    console.warn(
      "Blog translations are unavailable; showing base-language blog posts.",
      error,
    );
    ({ data, error, count } = await buildQuery(false));
  }

  if (error) throw error;

  let blogs = normalizeBlogComments(data || []);
  if (includesTranslations) {
    blogs = blogs.map((blog) => {
      const { blogs_translation, ...rest } = blog;
      const translationsArray = Array.isArray(blogs_translation)
        ? blogs_translation
        : blogs_translation
          ? [blogs_translation]
          : [];
      const matched = translationsArray.find(
        (translation) => translation?.lang === locale,
      );
      return {
        ...rest,
        title: matched?.title || rest.title,
        excerpt: matched?.excerpt || rest.excerpt,
        content: matched?.content || rest.content,
        content_blocks: normalizeBlogContentBlocks(
          matched?.content_blocks,
          matched?.content || rest.content,
        ),
      };
    });
  } else {
    blogs = blogs.map((blog) => ({
      ...blog,
      content_blocks: normalizeBlogContentBlocks(
        blog.content_blocks,
        blog.content,
      ),
    }));
  }

  return {
    blogs,
    total: count,
    page,
    limit,
  };
};

export const createBlogPost = async (blogPostData) => {
  const processedData = { ...blogPostData };
  processedData.content_blocks = normalizeBlogContentBlocks(
    processedData.content_blocks,
    processedData.content,
  );

  // Extract translation data if present
  const translations = [];
  if (
    processedData.title_en ||
    processedData.excerpt_en ||
    processedData.content_en ||
    processedData.content_blocks_en?.length
  ) {
    translations.push({
      lang: "en",
      title: processedData.title_en,
      excerpt: processedData.excerpt_en,
      content: processedData.content_en,
      content_blocks: normalizeBlogContentBlocks(
        processedData.content_blocks_en,
        processedData.content_en,
      ),
    });
  }
  if (
    processedData.title_ar ||
    processedData.excerpt_ar ||
    processedData.content_ar ||
    processedData.content_blocks_ar?.length
  ) {
    translations.push({
      lang: "ar",
      title: processedData.title_ar,
      excerpt: processedData.excerpt_ar,
      content: processedData.content_ar,
      content_blocks: normalizeBlogContentBlocks(
        processedData.content_blocks_ar,
        processedData.content_ar,
      ),
    });
  }

  // Remove translation fields from main data
  delete processedData.title_en;
  delete processedData.excerpt_en;
  delete processedData.content_en;
  delete processedData.content_blocks_en;
  delete processedData.title_ar;
  delete processedData.excerpt_ar;
  delete processedData.content_ar;
  delete processedData.content_blocks_ar;

  // Auto-generate slug from title if not provided
  if (!processedData.slug && processedData.title) {
    processedData.slug = processedData.title.toLowerCase().replace(/\s+/g, "-");
  }

  // Initialize views to 0 if not provided
  processedData.views = processedData.views || 0;

  const { data, error } = await getSupabase()
    .from("blog_posts")
    .insert([processedData])
    .select();

  if (error) throw error;
  const blogPost = data[0];

  // Save translations
  if (translations.length > 0) {
    const translationData = translations.map((translation) => ({
      ...translation,
      blog_id: blogPost.id,
    }));

    const { error: translationError } = await getSupabase()
      .from("blogs_translation")
      .insert(translationData);

    if (translationError) throw translationError;
  }

  return blogPost;
};

export const getBlogPostById = async (id) => {
  const { data, error } = await getSupabase()
    .from("blog_posts")
    .select("*, comments:blog_comments(*)")
    .eq("id", id)
    .single();

  if (error) throw error;
  if (!data) throw new Error("Blog post not found");
  return normalizeBlogComments([data])[0];
};

export const getBlogPostWithTranslations = async (id) => {
  // Get main blog
  const { data: mainBlog, error: mainError } = await getSupabase()
    .from("blog_posts")
    .select("*")
    .eq("id", id)
    .single();

  if (mainError) throw mainError;
  if (!mainBlog) throw new Error("Blog post not found");

  // Get translations
  const { data: translations, error: translationError } = await getSupabase()
    .from("blogs_translation")
    .select("*")
    .eq("blog_id", id);

  if (
    translationError &&
    !isMissingBlogTranslationsRelation(translationError)
  ) {
    throw translationError;
  }
  if (translationError) {
    console.warn(
      "Blog translations are unavailable; showing the base-language post.",
      translationError,
    );
  }

  // Transform to multilingual structure
  const multilingualData = {
    // Shared fields
    slug: mainBlog.slug,
    category: mainBlog.category,
    status: mainBlog.status,
    published_at: mainBlog.published_at,
    tags: mainBlog.tags || "",
    image: mainBlog.image,

    // Multilingual fields
    title: {
      fr: mainBlog.title || "",
      en: mainBlog.title || "",
      ar: mainBlog.title || "",
    },
    excerpt: {
      fr: mainBlog.excerpt || "",
      en: mainBlog.excerpt || "",
      ar: mainBlog.excerpt || "",
    },
    content: {
      fr: mainBlog.content || "",
      en: mainBlog.content || "",
      ar: mainBlog.content || "",
    },
    contentBlocks: {
      fr: normalizeBlogContentBlocks(mainBlog.content_blocks, mainBlog.content),
      en: normalizeBlogContentBlocks(mainBlog.content_blocks, mainBlog.content),
      ar: normalizeBlogContentBlocks(mainBlog.content_blocks, mainBlog.content),
    },
  };

  // Fill in translation data
  const frenchBlocks = multilingualData.contentBlocks.fr;
  (translations || []).forEach((translation) => {
    if (translation.lang === "en") {
      multilingualData.title.en = translation.title || mainBlog.title || "";
      multilingualData.excerpt.en =
        translation.excerpt || mainBlog.excerpt || "";
      multilingualData.content.en =
        translation.content || mainBlog.content || "";
      multilingualData.contentBlocks.en = normalizeBlogContentBlocks(
        translation.content_blocks,
        translation.content || mainBlog.content,
      );
      if (multilingualData.contentBlocks.en.length === 0) {
        multilingualData.contentBlocks.en = frenchBlocks;
      }
    } else if (translation.lang === "ar") {
      multilingualData.title.ar = translation.title || mainBlog.title || "";
      multilingualData.excerpt.ar =
        translation.excerpt || mainBlog.excerpt || "";
      multilingualData.content.ar =
        translation.content || mainBlog.content || "";
      multilingualData.contentBlocks.ar = normalizeBlogContentBlocks(
        translation.content_blocks,
        translation.content || mainBlog.content,
      );
      if (multilingualData.contentBlocks.ar.length === 0) {
        multilingualData.contentBlocks.ar = frenchBlocks;
      }
    }
  });

  return multilingualData;
};

export const updateBlogPost = async (id, updateData) => {
  const processedData = { ...updateData };
  if (processedData.content_blocks !== undefined) {
    processedData.content_blocks = normalizeBlogContentBlocks(
      processedData.content_blocks,
      processedData.content,
    );
  }

  // Extract translation data if present
  const translations = [];
  if (
    processedData.title_en !== undefined ||
    processedData.excerpt_en !== undefined ||
    processedData.content_en !== undefined ||
    processedData.content_blocks_en !== undefined
  ) {
    translations.push({
      lang: "en",
      title: processedData.title_en,
      excerpt: processedData.excerpt_en,
      content: processedData.content_en,
      content_blocks: normalizeBlogContentBlocks(
        processedData.content_blocks_en,
        processedData.content_en,
      ),
    });
  }
  if (
    processedData.title_ar !== undefined ||
    processedData.excerpt_ar !== undefined ||
    processedData.content_ar !== undefined ||
    processedData.content_blocks_ar !== undefined
  ) {
    translations.push({
      lang: "ar",
      title: processedData.title_ar,
      excerpt: processedData.excerpt_ar,
      content: processedData.content_ar,
      content_blocks: normalizeBlogContentBlocks(
        processedData.content_blocks_ar,
        processedData.content_ar,
      ),
    });
  }

  // Remove translation fields from main data
  delete processedData.title_en;
  delete processedData.excerpt_en;
  delete processedData.content_en;
  delete processedData.content_blocks_en;
  delete processedData.title_ar;
  delete processedData.excerpt_ar;
  delete processedData.content_ar;
  delete processedData.content_blocks_ar;

  const { data, error } = await getSupabase()
    .from("blog_posts")
    .update(processedData)
    .eq("id", id)
    .select();

  if (error) throw error;
  if (!data || data.length === 0) throw new Error("Blog post not found");

  const blogPost = data[0];

  // Save/update translations
  if (translations.length > 0) {
    for (const translation of translations) {
      const { error: translationError } = await getSupabase()
        .from("blogs_translation")
        .upsert(
          {
            blog_id: id,
            lang: translation.lang,
            title: translation.title,
            excerpt: translation.excerpt,
            content: translation.content,
            content_blocks: translation.content_blocks,
          },
          { onConflict: ["blog_id", "lang"] },
        );

      if (translationError) throw translationError;
    }
  }

  return blogPost;
};

export const deleteBlogPost = async (id) => {
  const { error } = await getSupabase()
    .from("blog_posts")
    .delete()
    .eq("id", id);

  if (error) throw error;
};

export const saveBlogTranslations = async (blogId, translationData) => {
  // Extract translation data from multilingual structure
  const translations = [];

  // English translation
  if (translationData.title?.en) {
    translations.push({
      lang: "en",
      title: translationData.title.en,
      excerpt: translationData.excerpt.en || "",
      content: translationData.content?.en || "",
      content_blocks: normalizeBlogContentBlocks(
        translationData.contentBlocks?.en,
        translationData.content?.en,
      ),
      blog_id: blogId,
    });
  }

  // Arabic translation
  if (translationData.title?.ar) {
    translations.push({
      lang: "ar",
      title: translationData.title.ar,
      excerpt: translationData.excerpt.ar || "",
      content: translationData.content?.ar || "",
      content_blocks: normalizeBlogContentBlocks(
        translationData.contentBlocks?.ar,
        translationData.content?.ar,
      ),
      blog_id: blogId,
    });
  }

  // Save translations to database
  if (translations.length > 0) {
    const { error } = await getSupabase()
      .from("blogs_translation")
      .upsert(translations, { onConflict: ["blog_id", "lang"] });

    if (error) throw error;
  }

  return { message: "Translations saved successfully" };
};

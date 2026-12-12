import { normalizeBlogContentBlocks } from "@/utils/blogContent";
import { blogTagsToInput, blogTagsToJson } from "@/utils/blogTags";
import { generateSlug } from "@/utils/slugGenerator";
import { createAdminClient } from "@/utils/supabase/admin";

const getSupabase = () => createAdminClient();

const resolveBlogSlug = async (requestedSlug, title, excludeId = null) => {
  const baseSlug = generateSlug(requestedSlug || title);
  const supabase = getSupabase();

  for (let suffix = 0; suffix < 1000; suffix += 1) {
    const candidate = suffix === 0 ? baseSlug : `${baseSlug}-${suffix}`;
    let query = supabase.from("blog_posts").select("id").eq("slug", candidate);
    if (excludeId) query = query.neq("id", excludeId);
    const { data, error } = await query.limit(1).maybeSingle();
    if (error) throw error;
    if (!data) return candidate;
    if (requestedSlug) {
      const error = new Error("This blog slug is already in use");
      error.status = 409;
      throw error;
    }
  }

  throw new Error("Unable to generate a unique blog slug");
};

const isMissingBlogTranslationsRelation = (error) =>
  ["42P01", "PGRST200", "PGRST205"].includes(error?.code) ||
  (/blogs_translation/i.test(error?.message || "") &&
    /relation|relationship|table|schema cache|not found|does not exist/i.test(
      error?.message || "",
    ));

const normalizeBlogComments = (blogs) =>
  blogs.map((blog) => ({
    ...blog,
    comments: (blog.comments || [])
      .filter(
        (comment) =>
          comment.is_approved === true && comment.is_published === true,
      )
      .map(({ email: _email, ...comment }) => ({
        ...comment,
        post_id: comment.blog_id,
        content: comment.message,
        parent_id: comment.parent_id ?? null,
        status: "approved",
      })),
  }));

export const getBlogCategories = async () => {
  const { data, error } = await getSupabase()
    .from("blog_posts")
    .select("category")
    .not("category", "is", null)
    .limit(10000);

  if (error) throw error;

  const categories = new Set(
    (data || [])
      .map((row) => row.category)
      .filter((category) => typeof category === "string" && category.trim()),
  );
  return Array.from(categories).sort((a, b) => a.localeCompare(b));
};

export const getAllBlogPosts = async (filters = {}) => {
  const {
    page: requestedPage = 1,
    limit: requestedLimit = 10,
    search = "",
    status = "all",
    category = "all",
    sortBy: requestedSortBy = "updated_at",
    sortOrder: requestedSortOrder = "desc",
    locale,
  } = filters;

  const page = Number.isInteger(Number(requestedPage)) && Number(requestedPage) > 0
    ? Number(requestedPage)
    : 1;
  const limit = Number.isInteger(Number(requestedLimit)) && Number(requestedLimit) > 0
    ? Math.min(Number(requestedLimit), 100)
    : 10;
  const sortableFields = new Set([
    "title",
    "slug",
    "category",
    "status",
    "views",
    "published_at",
    "updated_at",
  ]);
  const sortBy = sortableFields.has(requestedSortBy)
    ? requestedSortBy
    : "updated_at";
  const sortOrder = requestedSortOrder === "asc" ? "asc" : "desc";

  console.log("getAllBlogPosts called with filters:", filters);

  const includesTranslations = Boolean(locale && locale !== "fr");
  let translatedBlogIds = [];
  if (search && !includesTranslations) {
    const { data: translationMatches, error: searchTranslationError } =
      await getSupabase()
        .from("blogs_translation")
        .select("blog_id")
        .or(
          `title.ilike.%${search}%,excerpt.ilike.%${search}%,content.ilike.%${search}%`,
        );

    if (
      searchTranslationError &&
      !isMissingBlogTranslationsRelation(searchTranslationError)
    ) {
      throw searchTranslationError;
    }
    translatedBlogIds = (translationMatches || []).map((row) => row.blog_id);
  }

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
        const searchFields =
          "title.ilike.%SEARCH%,content.ilike.%SEARCH%,excerpt.ilike.%SEARCH%";
        const searchExpression = searchFields.replaceAll("SEARCH", search);
        query = query.or(
          translatedBlogIds.length
            ? `${searchExpression},id.in.(${translatedBlogIds.join(",")})`
            : searchExpression,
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

  processedData.slug = await resolveBlogSlug(
    processedData.slug,
    processedData.title,
  );

  // Initialize views to 0 if not provided
  processedData.views = processedData.views || 0;
  processedData.tags = blogTagsToJson(processedData.tags);
  processedData.share_on_social = Boolean(processedData.share_on_social);

  const { data, error } = await getSupabase().rpc(
    "save_blog_post_with_translations",
    {
      p_blog_id: null,
      p_blog_data: processedData,
      p_translations: translations,
    },
  );

  if (error) throw error;
  return data;
};

export const getBlogPostById = async (id) => {
  const { data, error } = await getSupabase()
    .from("blog_posts")
    .select("*, comments:blog_comments(*)")
    .eq("id", id)
    .single();

  if (error) throw error;
  if (!data) throw new Error("Blog post not found");
  return {
    ...normalizeBlogComments([data])[0],
    tags: blogTagsToInput(data.tags),
    share_on_social: Boolean(data.share_on_social),
  };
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
    published_at: mainBlog.published_at
      ? String(mainBlog.published_at).slice(0, 10)
      : "",
    tags: blogTagsToInput(mainBlog.tags),
    image: mainBlog.image,
    share_on_social: Boolean(mainBlog.share_on_social),

    // Multilingual fields
    title: {
      fr: mainBlog.title || "",
      en: "",
      ar: "",
    },
    excerpt: {
      fr: mainBlog.excerpt || "",
      en: "",
      ar: "",
    },
    content: {
      fr: mainBlog.content || "",
      en: "",
      ar: "",
    },
    contentBlocks: {
      fr: normalizeBlogContentBlocks(mainBlog.content_blocks, mainBlog.content),
      en: [],
      ar: [],
    },
  };

  // Fill in translation data
  (translations || []).forEach((translation) => {
    if (translation.lang === "en") {
      multilingualData.title.en = translation.title || "";
      multilingualData.excerpt.en = translation.excerpt || "";
      multilingualData.content.en = translation.content || "";
      multilingualData.contentBlocks.en = normalizeBlogContentBlocks(
        translation.content_blocks,
        translation.content || "",
      );
    } else if (translation.lang === "ar") {
      multilingualData.title.ar = translation.title || "";
      multilingualData.excerpt.ar = translation.excerpt || "";
      multilingualData.content.ar = translation.content || "";
      multilingualData.contentBlocks.ar = normalizeBlogContentBlocks(
        translation.content_blocks,
        translation.content || "",
      );
    }
  });

  return multilingualData;
};

export const updateBlogPost = async (id, updateData) => {
  const processedData = { ...updateData };
  if (processedData.tags !== undefined) {
    processedData.tags = blogTagsToJson(processedData.tags);
  }
  if (processedData.share_on_social !== undefined) {
    processedData.share_on_social = Boolean(processedData.share_on_social);
  }
  if (processedData.slug !== undefined || processedData.title) {
    processedData.slug = await resolveBlogSlug(
      processedData.slug,
      processedData.title,
      id,
    );
  }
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

  const { data, error } = await getSupabase().rpc(
    "save_blog_post_with_translations",
    {
      p_blog_id: id,
      p_blog_data: processedData,
      p_translations: translations,
    },
  );

  if (error) throw error;
  return data;
};

export const deleteBlogPost = async (id) => {
  const { error } = await getSupabase()
    .from("blog_posts")
    .delete()
    .eq("id", id);

  if (error) throw error;
};

export const saveBlogTranslations = async (blogId, translationData) => {
  for (const lang of ["en", "ar"]) {
    const contentBlocks = normalizeBlogContentBlocks(
      translationData.contentBlocks?.[lang],
      translationData.content?.[lang],
    );
    const translation = {
      blog_id: blogId,
      lang,
      title: translationData.title?.[lang]?.trim() || "",
      excerpt: translationData.excerpt?.[lang]?.trim() || "",
      content: translationData.content?.[lang]?.trim() || "",
      content_blocks: contentBlocks,
    };
    const hasTranslation = Boolean(
      translation.title ||
        translation.excerpt ||
        translation.content ||
        contentBlocks.length,
    );

    const result = hasTranslation
      ? await getSupabase()
          .from("blogs_translation")
          .upsert(translation, { onConflict: "blog_id,lang" })
      : await getSupabase()
          .from("blogs_translation")
          .delete()
          .eq("blog_id", blogId)
          .eq("lang", lang);

    if (result.error) throw result.error;
  }

  return { message: "Translations saved successfully" };
};

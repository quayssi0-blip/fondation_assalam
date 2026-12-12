export const blogTagsToInput = (tags) => {
  if (Array.isArray(tags)) {
    return tags.filter((tag) => typeof tag === "string").join(", ");
  }

  if (typeof tags !== "string" || !tags.trim()) return "";

  try {
    const parsed = JSON.parse(tags);
    if (Array.isArray(parsed)) {
      return parsed.filter((tag) => typeof tag === "string").join(", ");
    }
    if (typeof parsed === "string") return parsed;
  } catch {
    // Older rows may contain a plain comma-separated string.
  }

  return tags;
};

export const blogTagsToJson = (tags) => {
  const values = Array.isArray(tags)
    ? tags
    : typeof tags === "string"
      ? tags.split(/[,،]/)
      : [];

  return [...new Set(values.map((tag) => String(tag).trim()).filter(Boolean))];
};

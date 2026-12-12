const createId = () =>
  globalThis.crypto?.randomUUID?.() ||
  `blog-block-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export const createBlogContentBlock = (type) => {
  const id = createId();

  switch (type) {
    case "heading":
      return { id, type, level: 2, text: "" };
    case "quote":
      return { id, type, text: "", attribution: "" };
    case "list":
      return { id, type, items: [createBlogContentItem()] };
    case "highlight":
      return { id, type, title: "", text: "" };
    default:
      return { id, type: "paragraph", text: "" };
  }
};

export const createBlogContentItem = (text = "") => ({
  id: createId(),
  text,
});

const decodeHtmlEntities = (text) =>
  text
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, "&")
    .replace(/&#(x[\da-f]+|\d+);/gi, (entity, value) => {
      const codePoint =
        value[0].toLowerCase() === "x"
          ? Number.parseInt(value.slice(1), 16)
          : Number.parseInt(value, 10);
      return codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : entity;
    });

export const legacyBlogContentToBlocks = (content) => {
  if (typeof content !== "string" || !content.trim()) return [];

  const plainText = decodeHtmlEntities(
    content
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<li\b[^>]*>/gi, "\n• ")
      .replace(/<\/(p|div|section|h[1-6]|blockquote|li)>/gi, "\n\n")
      .replace(/<[^>]*>/g, ""),
  );

  return plainText
    .split(/\n\s*\n+/)
    .map((text, index) => ({
      id: `legacy-${index + 1}`,
      text: text.trim(),
    }))
    .filter((block) => block.text)
    .map((block) => ({ ...block, type: "paragraph" }));
};

export const getLocalizedBlogContentBlocks = (
  blocks,
  language = "fr",
  fallbackContent = "",
) => {
  if (Array.isArray(blocks)) {
    return normalizeBlogContentBlocks(blocks, fallbackContent);
  }

  if (blocks && typeof blocks === "object") {
    const localized = blocks[language];
    if (Array.isArray(localized) && localized.length > 0) {
      return normalizeBlogContentBlocks(localized, fallbackContent);
    }

    const french = blocks.fr;
    if (Array.isArray(french) && french.length > 0) {
      return normalizeBlogContentBlocks(french, fallbackContent);
    }
  }

  return normalizeBlogContentBlocks(undefined, fallbackContent);
};

export const normalizeBlogContentBlocks = (blocks, fallbackContent = "") => {
  if (!Array.isArray(blocks) || blocks.length === 0) {
    return legacyBlogContentToBlocks(fallbackContent);
  }

  return blocks
    .filter((block) => block && typeof block === "object")
    .map((block, index) => {
      const text = typeof block.text === "string" ? block.text : "";
      const normalized = {
        ...block,
        id: typeof block.id === "string" ? block.id : `blog-block-${index}`,
      };

      switch (block.type) {
        case "heading":
          return {
            ...normalized,
            type: "heading",
            level: block.level === 3 ? 3 : 2,
            text,
          };
        case "quote":
          return {
            ...normalized,
            type: "quote",
            text,
            attribution:
              typeof block.attribution === "string" ? block.attribution : "",
          };
        case "list":
          return {
            ...normalized,
            type: "list",
            items: Array.isArray(block.items)
              ? block.items
                  .map((item, itemIndex) => {
                    if (typeof item === "string") {
                      return {
                        id: `${normalized.id}-item-${itemIndex}`,
                        text: item,
                      };
                    }
                    if (!item || typeof item !== "object") return null;
                    return {
                      id:
                        typeof item.id === "string"
                          ? item.id
                          : `${normalized.id}-item-${itemIndex}`,
                      text: typeof item.text === "string" ? item.text : "",
                    };
                  })
                  .filter(Boolean)
              : [],
          };
        case "highlight":
          return {
            ...normalized,
            type: "highlight",
            title: typeof block.title === "string" ? block.title : "",
            text,
          };
        case "paragraph":
          return { ...normalized, type: "paragraph", text };
        default:
          return normalized;
      }
    });
};

export const blogBlocksToPlainText = (blocks) =>
  normalizeBlogContentBlocks(blocks)
    .map((block) => {
      switch (block.type) {
        case "list":
          return block.items.map((item) => item.text).join("\n");
        case "highlight":
          return [block.title, block.text].filter(Boolean).join("\n");
        case "paragraph":
        case "heading":
        case "quote":
          return [block.text, block.attribution].filter(Boolean).join("\n");
        default:
          return "";
      }
    })
    .filter(Boolean)
    .join("\n\n");

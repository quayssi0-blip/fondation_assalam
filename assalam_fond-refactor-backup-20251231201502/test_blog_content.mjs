import assert from "node:assert/strict";
import test from "node:test";
import {
  blogBlocksToPlainText,
  getLocalizedBlogContentBlocks,
  legacyBlogContentToBlocks,
  normalizeBlogContentBlocks,
} from "./utils/blogContent.js";

test("legacy HTML content is converted into safe paragraph blocks", () => {
  const blocks = legacyBlogContentToBlocks(
    "<p>Introduction &amp; contexte</p><p>Deuxième ligne<br>suite</p>",
  );

  assert.deepEqual(
    blocks.map(({ type, text }) => ({ type, text })),
    [
      { type: "paragraph", text: "Introduction & contexte" },
      { type: "paragraph", text: "Deuxième ligne\nsuite" },
    ],
  );
});

test("legacy content blocks become searchable plain text", () => {
  const blocks = normalizeBlogContentBlocks([
    { type: "heading", text: "Notre action", level: 2 },
    { type: "list", items: ["Éducation", "Accompagnement"] },
  ]);

  assert.equal(
    blogBlocksToPlainText(blocks),
    "Notre action\n\nÉducation\nAccompagnement",
  );
  assert.ok(blocks[1].items.every((item) => item.id && item.text));
});

test("empty legacy content does not create empty blocks", () => {
  assert.deepEqual(legacyBlogContentToBlocks(" \n "), []);
});

test("localized block objects select the active language", () => {
  const blocks = {
    fr: [{ id: "fr", type: "paragraph", text: "Bonjour" }],
    en: [{ id: "en", type: "paragraph", text: "Hello" }],
  };

  assert.equal(
    getLocalizedBlogContentBlocks(blocks, "en")[0].text,
    "Hello",
  );
  assert.equal(
    getLocalizedBlogContentBlocks(blocks, "ar")[0].text,
    "Bonjour",
  );
});

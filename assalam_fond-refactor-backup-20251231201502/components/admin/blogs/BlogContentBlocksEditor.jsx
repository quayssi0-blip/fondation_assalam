"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  createBlogContentBlock,
  createBlogContentItem,
} from "@/utils/blogContent";

const labels = {
  fr: {
    add: "Ajouter un bloc",
    paragraph: "Paragraphe",
    heading: "Titre de section",
    quote: "Citation",
    list: "Liste",
    highlight: "Encadré",
    text: "Texte",
    title: "Titre",
    level: "Niveau du titre",
    attribution: "Auteur / source",
    items: "Un élément par ligne",
    remove: "Supprimer le bloc",
    up: "Monter le bloc",
    down: "Descendre le bloc",
    empty: "Ajoutez des blocs pour composer le contenu de l’article.",
  },
  en: {
    add: "Add block",
    paragraph: "Paragraph",
    heading: "Section heading",
    quote: "Quote",
    list: "List",
    highlight: "Callout",
    text: "Text",
    title: "Title",
    level: "Heading level",
    attribution: "Author / source",
    items: "One item per line",
    remove: "Remove block",
    up: "Move block up",
    down: "Move block down",
    empty: "Add blocks to compose the article content.",
  },
  ar: {
    add: "إضافة كتلة",
    paragraph: "فقرة",
    heading: "عنوان قسم",
    quote: "اقتباس",
    list: "قائمة",
    highlight: "مربع بارز",
    text: "النص",
    title: "العنوان",
    level: "مستوى العنوان",
    attribution: "الكاتب / المصدر",
    items: "عنصر واحد في كل سطر",
    remove: "حذف الكتلة",
    up: "تحريك الكتلة للأعلى",
    down: "تحريك الكتلة للأسفل",
    empty: "أضف كتلًا لتكوين محتوى المقال.",
  },
};

const blockTypes = ["paragraph", "heading", "quote", "list", "highlight"];

export default function BlogContentBlocksEditor({
  blocks = [],
  onChange,
  language = "fr",
  isRTL = false,
}) {
  const t = labels[language] || labels.fr;
  const [newBlockType, setNewBlockType] = useState("paragraph");

  const updateBlock = (index, updates) => {
    onChange(
      blocks.map((block, blockIndex) =>
        blockIndex === index ? { ...block, ...updates } : block,
      ),
    );
  };

  const moveBlock = (index, direction) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= blocks.length) return;

    const reordered = [...blocks];
    [reordered[index], reordered[nextIndex]] = [
      reordered[nextIndex],
      reordered[index],
    ];
    onChange(reordered);
  };

  const renderFields = (block, index) => {
    if (block.type === "list") {
      return (
        <textarea
          aria-label={t.items}
          className="min-h-28 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm dark:border-slate-600 dark:bg-slate-700 dark:text-white"
          dir={isRTL ? "rtl" : "ltr"}
          onChange={(event) =>
            updateBlock(index, {
              items: event.target.value.split("\n").map((text, itemIndex) => ({
                id: block.items?.[itemIndex]?.id || createBlogContentItem().id,
                text,
              })),
            })
          }
          placeholder={t.items}
          value={(block.items || []).map((item) => item.text).join("\n")}
        />
      );
    }

    return (
      <div className="space-y-3">
        {block.type === "heading" && (
          <label className="block text-sm">
            {t.level}
            <select
              className="mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2 dark:border-slate-600 dark:bg-slate-700 dark:text-white"
              onChange={(event) =>
                updateBlock(index, { level: Number(event.target.value) })
              }
              value={block.level || 2}
            >
              <option value={2}>H2</option>
              <option value={3}>H3</option>
            </select>
          </label>
        )}
        {block.type === "highlight" && (
          <input
            aria-label={t.title}
            className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm dark:border-slate-600 dark:bg-slate-700 dark:text-white"
            dir={isRTL ? "rtl" : "ltr"}
            onChange={(event) =>
              updateBlock(index, { title: event.target.value })
            }
            placeholder={t.title}
            value={block.title || ""}
          />
        )}
        <textarea
          aria-label={t.text}
          className="min-h-28 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm dark:border-slate-600 dark:bg-slate-700 dark:text-white"
          dir={isRTL ? "rtl" : "ltr"}
          onChange={(event) => updateBlock(index, { text: event.target.value })}
          placeholder={t.text}
          value={block.text || ""}
        />
        {block.type === "quote" && (
          <input
            aria-label={t.attribution}
            className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm dark:border-slate-600 dark:bg-slate-700 dark:text-white"
            dir={isRTL ? "rtl" : "ltr"}
            onChange={(event) =>
              updateBlock(index, { attribution: event.target.value })
            }
            placeholder={t.attribution}
            value={block.attribution || ""}
          />
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {blocks.length === 0 && (
        <p className="rounded-md bg-slate-50 p-4 text-sm text-slate-500 dark:bg-slate-700 dark:text-slate-300">
          {t.empty}
        </p>
      )}
      {blocks.map((block, index) => (
        <section
          key={block.id || index}
          className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-600"
        >
          <div className="flex items-center justify-between gap-3">
            <h4 className="text-sm font-semibold">
              {t[block.type] || t.paragraph} {index + 1}
            </h4>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t.up}
                disabled={index === 0}
                onClick={() => moveBlock(index, -1)}
              >
                <ArrowUp size={16} />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t.down}
                disabled={index === blocks.length - 1}
                onClick={() => moveBlock(index, 1)}
              >
                <ArrowDown size={16} />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t.remove}
                onClick={() => onChange(blocks.filter((_, i) => i !== index))}
              >
                <Trash2 size={16} />
              </Button>
            </div>
          </div>
          {renderFields(block, index)}
        </section>
      ))}

      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={t.add}
          className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm dark:border-slate-600 dark:bg-slate-700 dark:text-white"
          onChange={(event) => setNewBlockType(event.target.value)}
          value={newBlockType}
        >
          {blockTypes.map((type) => (
            <option key={type} value={type}>
              {t[type]}
            </option>
          ))}
        </select>
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            onChange([...blocks, createBlogContentBlock(newBlockType)])
          }
        >
          <Plus size={16} className={isRTL ? "ml-2" : "mr-2"} />
          {t.add}
        </Button>
      </div>
    </div>
  );
}

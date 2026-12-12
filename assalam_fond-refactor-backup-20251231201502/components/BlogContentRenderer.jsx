import { getLocalizedBlogContentBlocks } from "@/utils/blogContent";

export default function BlogContentRenderer({
  blocks,
  fallbackContent = "",
  language = "fr",
}) {
  const contentBlocks = getLocalizedBlogContentBlocks(
    blocks,
    language,
    fallbackContent,
  );

  if (contentBlocks.length === 0) return null;

  return (
    <div className="space-y-8">
      {contentBlocks.map((block, index) => {
        const key = block.id || `blog-content-${index}`;

        switch (block.type) {
          case "heading": {
            const Heading = block.level === 3 ? "h3" : "h2";
            return (
              <Heading
                key={key}
                className="mb-0 mt-10 text-slate-900 first:mt-0"
              >
                {block.text}
              </Heading>
            );
          }
          case "quote":
            return (
              <blockquote
                key={key}
                className="m-0 rounded-2xl border-s-4 border-blue-300 bg-blue-50/70 px-6 py-5 text-lg font-medium italic leading-relaxed text-slate-700"
              >
                <p className="m-0 whitespace-pre-line">{block.text}</p>
                {block.attribution && (
                  <footer className="mt-3 text-sm not-italic text-slate-500">
                    {block.attribution}
                  </footer>
                )}
              </blockquote>
            );
          case "list":
            return (
              <ul
                key={key}
                className="my-0 list-disc space-y-3 ps-6 text-slate-700 marker:text-blue-600"
              >
                {block.items
                  .filter((item) => item.text.trim())
                  .map((item) => (
                    <li
                      key={`${key}-${item.id}`}
                      className="whitespace-pre-line"
                    >
                      {item.text}
                    </li>
                  ))}
              </ul>
            );
          case "highlight":
            return (
              <aside
                key={key}
                className="rounded-2xl border border-amber-200 bg-amber-50 px-6 py-5 text-slate-700"
              >
                {block.title && (
                  <h3 className="mb-2 mt-0 text-lg font-bold text-amber-900">
                    {block.title}
                  </h3>
                )}
                <p className="m-0 whitespace-pre-line leading-relaxed">
                  {block.text}
                </p>
              </aside>
            );
          case "paragraph":
            return (
              <p
                key={key}
                className="my-0 whitespace-pre-line leading-8 text-slate-700"
              >
                {block.text}
              </p>
            );
          default:
            return null;
        }
      })}
    </div>
  );
}

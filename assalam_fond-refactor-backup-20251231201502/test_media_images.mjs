import assert from "node:assert/strict";
import test from "node:test";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://configured.supabase.co";

const { attachProjectImages, normalizeImageUrl, resolveBlogImage } =
  await import("./utils/mediaImages.js");

test("normalizes quoted and double-encoded image URLs", () => {
  assert.equal(
    normalizeImageUrl('"https://storage.example/project%2520photo.webp"'),
    "https://storage.example/project%20photo.webp",
  );
});

test("keeps galleries isolated and only uses covers from configured hosts", () => {
  const projects = attachProjectImages(
    [
      { id: 1, image: "" },
      { id: 2, image: "https://storage.example/custom-cover.webp" },
    ],
    [
      {
        id: "image-a",
        project_id: "1",
        image_url: "https://storage.example/project-a.webp",
      },
      {
        id: "image-b",
        project_id: 2,
        image_url: "https://storage.example/project-b.webp",
      },
      {
        id: "deleted",
        project_id: 1,
        image_url: "https://storage.example/deleted.webp",
        status: "deleted",
      },
    ],
  );

  assert.equal(projects[0].image, "https://storage.example/project-a.webp");
  assert.deepEqual(
    projects[0].images.map((image) => image.id),
    ["image-a"],
  );
  assert.equal(projects[1].image, "https://storage.example/project-b.webp");
  assert.deepEqual(
    projects[1].images.map((image) => image.id),
    ["image-b"],
  );

  const configuredCover = attachProjectImages(
    [
      {
        id: 3,
        image:
          "https://configured.supabase.co/storage/v1/object/public/projets/cover.webp",
      },
    ],
    [],
  );
  assert.equal(
    configuredCover[0].image,
    "https://configured.supabase.co/storage/v1/object/public/projets/cover.webp",
  );

  const unsupportedCover = attachProjectImages(
    [{ id: 4, image: "https://untrusted.example/cover.webp" }],
    [],
  );
  assert.equal(unsupportedCover[0].image, "");
});

test("resolves missing blog images from the project pool", () => {
  const projectImages = [
    { image_url: "https://storage.example/first.webp" },
    { image_url: "https://storage.example/removed.webp", status: "deleted" },
    { image_url: "https://storage.example/second.webp" },
  ];

  assert.equal(
    resolveBlogImage({}, projectImages, 1),
    "https://storage.example/second.webp",
  );
  assert.equal(
    resolveBlogImage(
      { image: "https://storage.example/blog.webp" },
      projectImages,
    ),
    "https://storage.example/blog.webp",
  );
  assert.equal(resolveBlogImage({}, [], 0), "/placeholder-image.jpg");
});

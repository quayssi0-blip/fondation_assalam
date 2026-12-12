"use client";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Briefcase,
  GraduationCap,
  ArrowLeft as PreviousIcon,
  ShieldCheck,
  Users,
  X,
  Zap,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { useAppData } from "@/components/AppDataContext";
import SharedHero from "@/components/Hero/SharedHero";
import { Badge } from "@/components/ui/badge";

const iconMap = {
  rayhana: BookOpen,
  himaya: ShieldCheck,
  fataer: Zap,
  imtiaz: GraduationCap,
  kafala: Users,
  nadi: Briefcase,
};

const categoryColors = {
  Education: "bg-blue-50 text-blue-600 border-blue-200",
  Social: "bg-green-50 text-green-600 border-green-200",
  Economic: "bg-orange-50 text-orange-600 border-orange-200",
};

export default function ProjectGalleryPage() {
  const [selectedImage, setSelectedImage] = useState(-1);
  const [failedImages, setFailedImages] = useState(new Set());
  const params = useParams();
  const { locale, id } = params;
  const t = useTranslations("Projects");
  const { projects } = useAppData();
  const project = projects.find((p) => p.id === id);

  const projectGalleryImages =
    project?.images?.length > 0
      ? project.images.filter((image) => image.status !== "deleted")
      : [{ image_url: project?.image || "/placeholder-image.jpg" }];
  const projectHeroImages =
    project?.images?.length > 0
      ? project.images
      : [{ image_url: project?.image || "/placeholder-image.jpg" }];
  useEffect(() => {
    if (selectedImage < 0) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKey = (event) => {
      if (event.key === "Escape") setSelectedImage(-1);
      if (event.key === "ArrowRight")
        setSelectedImage((index) => (index + 1) % projectGalleryImages.length);
      if (event.key === "ArrowLeft")
        setSelectedImage(
          (index) =>
            (index - 1 + projectGalleryImages.length) %
            projectGalleryImages.length,
        );
    };
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("keydown", handleKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [selectedImage, projectGalleryImages.length]);

  if (!project) {
    return <div>Project not found</div>;
  }

  const IconComponent = iconMap[project.id] || BookOpen;

  return (
    <div>
      <SharedHero
        title={`${project.title} - ${t("gallery_title")}`}
        description={project.description}
        allProjectImages={projectHeroImages}
        showScrollButton={false}
      />

      <section className="py-20 bg-white">
        <div className="container mx-auto px-4">
          {/* Back Button */}
          <Link
            href={`/${locale}/projects/${id}`}
            className="inline-flex items-center gap-2 text-blue-600 hover:text-blue-700 mb-8 transition-colors"
          >
            <ArrowLeft size={20} />
            {t("back_to_projects")}
          </Link>

          <div className="text-center mb-12">
            <div className="flex items-center justify-center gap-4 mb-6">
              <div
                className={`w-16 h-16 rounded-2xl ${categoryColors[project.category]} flex items-center justify-center`}
              >
                <IconComponent size={24} />
              </div>
              <div>
                <Badge
                  variant="secondary"
                  className={`${project.status === "published" ? "bg-emerald-50 text-emerald-600 border-emerald-200" : "bg-blue-50 text-blue-600 border-blue-200"} border-none mb-2`}
                >
                  {project.status}
                </Badge>
                <h1 className="text-3xl font-bold">{project.title}</h1>
              </div>
            </div>
            <p className="text-gray-600 max-w-2xl mx-auto">
              {project.description}
            </p>
          </div>

          {/* Gallery Grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-4">
            {projectGalleryImages.map((image, index) => {
              const src = (image.url || image.image_url || image)
                .toString()
                .replace(/^"|"$/g, "");
              if (!src || typeof src !== "string" || src.trim() === "")
                return null;
              return (
                <button
                  key={src}
                  type="button"
                  disabled={failedImages.has(index)}
                  onClick={() =>
                    !failedImages.has(index) && setSelectedImage(index)
                  }
                  aria-label={`${project.title}: ${image.alt_text || `image ${index + 1}`}, open image viewer`}
                  className="group relative aspect-[4/3] overflow-hidden rounded-2xl bg-slate-100 text-left shadow-sm transition hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                >
                  {failedImages.has(index) ? (
                    <span className="absolute inset-0 flex items-center justify-center bg-slate-100 px-4 text-center text-sm text-slate-500">
                      {project.title} · {index + 1}
                    </span>
                  ) : (
                    <>
                      <Image
                        src={src}
                        alt={image.alt_text || `${project.title} ${index + 1}`}
                        fill
                        sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                        className="object-cover group-hover:scale-105 transition-transform duration-300"
                        onError={() =>
                          setFailedImages(
                            (failed) => new Set([...failed, index]),
                          )
                        }
                      />
                      <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors" />
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {selectedImage >= 0 && projectGalleryImages[selectedImage] && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black"
          role="dialog"
          aria-modal="true"
          aria-label={`${project.title} gallery`}
        >
          <button
            type="button"
            aria-label="Close image viewer"
            onClick={() => setSelectedImage(-1)}
            className="absolute inset-0 z-0 h-full w-full cursor-default"
          />
          <button
            type="button"
            onClick={() => setSelectedImage(-1)}
            aria-label="Close image viewer"
            className="absolute right-4 top-4 z-20 rounded-full bg-white/10 p-3 text-white hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <X />
          </button>
          {projectGalleryImages.length > 1 && (
            <button
              type="button"
              aria-label="Previous image"
              onClick={(event) => {
                event.stopPropagation();
                setSelectedImage(
                  (index) =>
                    (index - 1 + projectGalleryImages.length) %
                    projectGalleryImages.length,
                );
              }}
              className="absolute left-3 z-20 rounded-full bg-white/10 p-3 text-white hover:bg-white/20 sm:left-6"
            >
              <PreviousIcon />
            </button>
          )}
          <div className="pointer-events-none absolute inset-0 z-10 h-full w-full">
            <Image
              src={(
                projectGalleryImages[selectedImage].url ||
                projectGalleryImages[selectedImage].image_url ||
                projectGalleryImages[selectedImage]
              )
                .toString()
                .replace(/^"|"$/g, "")}
              alt={
                projectGalleryImages[selectedImage].alt_text ||
                `${project.title} ${selectedImage + 1}`
              }
              fill
              sizes="90vw"
              priority
              className="pointer-events-none object-contain"
              onError={() => {
                setFailedImages(
                  (failed) => new Set([...failed, selectedImage]),
                );
                setSelectedImage(-1);
              }}
            />
            <p className="absolute bottom-5 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-4 py-2 text-sm text-white">
              {selectedImage + 1} / {projectGalleryImages.length}
            </p>
          </div>
          {projectGalleryImages.length > 1 && (
            <button
              type="button"
              aria-label="Next image"
              onClick={(event) => {
                event.stopPropagation();
                setSelectedImage(
                  (index) => (index + 1) % projectGalleryImages.length,
                );
              }}
              className="absolute right-3 z-20 rounded-full bg-white/10 p-3 text-white hover:bg-white/20 sm:right-6"
            >
              <ArrowRight />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

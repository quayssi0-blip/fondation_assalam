"use client";
import gsap from "gsap";
import {
  BookOpen,
  Briefcase,
  Eye,
  Globe,
  GraduationCap,
  Heart,
  ShieldCheck,
  Users,
  Zap,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { useAppData } from "@/components/AppDataContext";
import ImpactCard from "@/components/Cards/ImpactCard";
import Container from "@/components/Container/Container";
import SharedHero from "@/components/Hero/SharedHero";
import MarqueeText from "@/components/MarqueeText";
import PartnerFlipCard from "@/components/PartnerFlipCard";
import { getSupabaseStoragePublicUrl } from "@/utils/mediaImages";

const iconMap = {
  rayhana: BookOpen,
  himaya: ShieldCheck,
  fataer: Zap,
  imtiaz: GraduationCap,
  kafala: Users,
  nadi: Briefcase,
};

const _categoryMap = {
  rayhana: "Education",
  himaya: "Social",
  fataer: "Economic",
  imtiaz: "Education",
  kafala: "Social",
  nadi: "Economic",
};

const _categoryColors = {
  Education: "bg-blue-50 text-blue-600 border-blue-200",
  Social: "bg-green-50 text-green-600 border-green-200",
  Economic: "bg-orange-50 text-orange-600 border-orange-200",
};

export default function ProjectsPage() {
  const t = useTranslations("Projects");
  const { projects, allProjectImages } = useAppData();
  const [activeTab, setActiveTab] = useState("all");
  const [showAll, setShowAll] = useState(false);
  const sectionRef = useRef();

  const projectsWithIcons = projects.map((project) => ({
    ...project,
    icon: iconMap[project.id] || BookOpen, // default icon
  }));

  const categories = [
    ...new Set(
      projects
        .flatMap(
          (project) =>
            project.categories || (project.category ? [project.category] : []),
        )
        .filter(Boolean),
    ),
  ];

  const filteredProjects =
    activeTab === "all"
      ? projectsWithIcons
      : projectsWithIcons.filter((p) =>
          (p.categories || [p.category])
            .filter(Boolean)
            .some((category) => category.toLowerCase() === activeTab),
        );

  const filterKey = `${activeTab}:${showAll}`;

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const grid = sectionRef.current?.querySelector(
      `[data-filter-key="${filterKey}"]`,
    );
    const cards = grid?.querySelectorAll(".project-card");
    if (!cards?.length) return;
    const context = gsap.context(() => {
      gsap.fromTo(
        cards,
        { y: 14, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.35,
          stagger: Math.min(0.04, 0.2 / cards.length),
          ease: "power2.out",
          clearProps: "transform",
        },
      );
    }, sectionRef);
    return () => context.revert();
  }, [filterKey]);

  return (
    <div ref={sectionRef}>
      <SharedHero
        title={t("hero.title")}
        description={t("hero.description")}
        allProjectImages={allProjectImages}
        showScrollButton={true}
      />

      <section className="py-20 bg-slate-50">
        <div className="container mx-auto px-4">
          <fieldset className="mb-8 flex flex-wrap justify-center gap-x-7 border-b border-slate-200">
            <legend className="sr-only">{t("filters.label")}</legend>
            {[
              { value: "all", label: t("filters.all") },
              ...categories.map((category) => ({
                value: category.toLowerCase(),
                label: category,
              })),
            ].map((filter) => (
              <button
                key={filter.value}
                type="button"
                aria-pressed={activeTab === filter.value}
                onClick={() => {
                  setActiveTab(filter.value);
                  setShowAll(false);
                }}
                className={`-mb-px border-b-2 px-1 py-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 ${activeTab === filter.value ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800"}`}
              >
                {filter.label}
              </button>
            ))}
          </fieldset>
          <div
            data-filter-key={filterKey}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6"
          >
            {(showAll ? filteredProjects : filteredProjects.slice(0, 6)).map(
              (project, _index) => {
                const _IconComponent = project.icon;
                return (
                  <Link
                    key={project.id}
                    href={`/projects/${project.id}`}
                    className="project-card group bg-white border border-slate-100 rounded-[2rem] p-6 hover:shadow-2xl transition-all duration-500"
                  >
                    <Image
                      src={
                        project.image ||
                        project.images?.[0]?.image_url ||
                        "/placeholder-image.jpg"
                      }
                      alt={project.title}
                      width={400}
                      height={128}
                      className="w-full h-32 object-cover rounded-t-[2rem] mb-4"
                    />
                    <MarqueeText
                      text={project.title}
                      className="text-xl font-bold mb-2 group-hover:text-blue-600 transition-colors"
                    />
                    <p className="line-clamp-3 text-slate-500 text-sm leading-relaxed mb-6">
                      {project.description}
                    </p>
                    <div className="text-blue-600 text-sm font-bold flex items-center gap-2 group-hover:translate-x-[-5px] transition-transform">
                      {t("cta")} ←
                    </div>
                  </Link>
                );
              },
            )}
          </div>

          {filteredProjects.length === 0 && (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center text-slate-600">
              {t("filters.empty")}
            </div>
          )}

          {!showAll && filteredProjects.length > 6 && (
            <div className="text-center mt-12">
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className="bg-blue-600 text-white px-8 py-3 rounded-full font-semibold hover:bg-blue-700 transition-colors duration-300"
              >
                {t("view_more_projects") || "View More Projects"}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Impact Statistics Section */}
      <section className="py-16 bg-white">
        <Container>
          <h2 className="text-center text-3xl font-black text-slate-900 mb-10">
            {t("impact_title")}
          </h2>
          <div className="grid-impact grid grid-cols-1 md:grid-cols-3 gap-6">
            <ImpactCard
              type="blue"
              icon={<Globe size={18} />}
              value="36+"
              title="Sections Nationales"
              translatedTitle={t("impact.sections")}
            />
            <ImpactCard
              type="green"
              icon={<Heart size={18} />}
              value="6000+"
              title="Bénéficiaires"
              translatedTitle={t("impact.beneficiaries")}
            />
            <ImpactCard
              type="red"
              icon={<Eye size={18} />}
              value="98%"
              title="Transparence"
              translatedTitle={t("impact.transparency")}
            />
          </div>
        </Container>
      </section>

      {/* Partner Recognition Section */}
      <section className="py-24 bg-slate-50">
        <Container>
          <h2 className="text-center text-3xl font-black text-slate-900 mb-12">
            {t("partners_title")}
          </h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 items-center">
            {[
              {
                img: getSupabaseStoragePublicUrl(
                  "assalam",
                  "partners/markaz_himaya.webp",
                ),
                names: {
                  fr: "Centre Himaya",
                  en: "Himaya Center",
                  ar: "مركز حماية",
                },
              },
              {
                img: getSupabaseStoragePublicUrl(
                  "assalam",
                  "partners/mobadara.webp",
                ),
                names: {
                  fr: "Initiative Nationale pour le Développement Humain",
                  en: "National Initiative for Human Development",
                  ar: "المبادرة الوطنية للتنمية البشرية",
                },
              },
              {
                img: getSupabaseStoragePublicUrl(
                  "assalam",
                  "partners/niyabat_anfa.webp",
                ),
                names: {
                  fr: "Direction Provinciale du Ministère de l’Éducation Nationale – Casablanca-Anfa",
                  en: "Provincial Directorate of the Ministry of National Education – Casablanca-Anfa",
                  ar: "المديرية الإقليمية لوزارة التربية الوطنية – الدار البيضاء أنفا",
                },
              },
              {
                img: getSupabaseStoragePublicUrl(
                  "assalam",
                  "partners/ta3awon_lwatani.png",
                ),
                names: {
                  fr: "Entraide Nationale",
                  en: "National Mutual Aid",
                  ar: "التعاون الوطني",
                },
              },
            ].map((partner) => (
              <div key={partner.img} className="text-center">
                <PartnerFlipCard
                  image={partner.img}
                  title={partner.names.en}
                  className="w-40 h-36 mx-auto"
                />
              </div>
            ))}
          </div>
        </Container>
      </section>
    </div>
  );
}

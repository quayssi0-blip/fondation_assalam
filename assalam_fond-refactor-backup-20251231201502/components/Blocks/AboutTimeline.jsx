"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";

export default function AboutTimeline() {
  const t = useTranslations("About.timeline");
  const timelineRef = useRef(null);

  useEffect(() => {
    const items = timelineRef.current?.querySelectorAll("[data-timeline-item]");
    if (!items?.length) return;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (reducedMotion || !("IntersectionObserver" in window)) {
      items.forEach((item) => {
        item.classList.add("is-visible");
      });
      return;
    }

    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        }),
      { threshold: 0.15, rootMargin: "0px 0px -40px 0px" },
    );
    items.forEach((item) => {
      observer.observe(item);
    });
    return () => observer.disconnect();
  }, []);

  return (
    <section
      className="bg-slate-50 py-16 md:py-20"
      aria-labelledby="about-timeline-title"
    >
      <div className="container mx-auto px-4">
        <header className="mx-auto mb-12 max-w-2xl text-center md:mb-14">
          <p className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-blue-700">
            Assalam Foundation
          </p>
          <h2
            id="about-timeline-title"
            className="mb-3 text-3xl font-black text-slate-900 md:text-4xl"
          >
            {t("title")}
          </h2>
          <p className="text-base text-slate-600 md:text-lg">{t("subtitle")}</p>
        </header>

        <ol
          ref={timelineRef}
          className="relative mx-auto max-w-4xl space-y-5 before:absolute before:bottom-5 before:left-5 before:top-5 before:w-px before:bg-blue-200 md:space-y-6 md:before:left-1/2 md:before:-translate-x-1/2"
        >
          {t.raw("events").map((event, index) => (
            <li
              key={`${event.year}-${event.title}`}
              data-timeline-item
              className={`timeline-reveal relative pl-14 md:w-1/2 md:pl-0 ${index % 2 === 0 ? "md:pr-10 md:text-right" : "md:ml-auto md:pl-10"}`}
            >
              <span
                aria-hidden="true"
                className={`absolute left-[13px] top-6 z-10 h-3 w-3 rounded-full bg-blue-600 ring-4 ring-white md:left-auto ${index % 2 === 0 ? "md:right-[-6px]" : "md:left-[-6px]"}`}
              />
              <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-lg md:p-6">
                <span className="mb-2 inline-flex rounded-full bg-blue-50 px-3 py-1 text-sm font-bold text-blue-700">
                  {event.year}
                </span>
                <h3 className="mb-2 text-xl font-black text-slate-900">
                  {event.title}
                </h3>
                <p className="leading-relaxed text-slate-600">
                  {event.description}
                </p>
              </article>
            </li>
          ))}
        </ol>
      </div>
      <style jsx>{`
        .timeline-reveal { opacity: 0; transform: translateY(18px); transition: opacity 550ms ease, transform 550ms ease; }
        .timeline-reveal.is-visible { opacity: 1; transform: translateY(0); }
        @media (prefers-reduced-motion: reduce) { .timeline-reveal { opacity: 1; transform: none; transition: none; } }
      `}</style>
    </section>
  );
}

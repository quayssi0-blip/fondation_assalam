"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowRight, Calendar, Clock, Search } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAppData } from "@/components/AppDataContext";
import SharedHero from "@/components/Hero/SharedHero.jsx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { resolveBlogImage } from "@/utils/mediaImages";

gsap.registerPlugin(ScrollTrigger);

export default function BlogsPage() {
  const t = useTranslations("Blogs");
  const { blogs, allProjectImages, loading, blogsError, refreshData } =
    useAppData();
  const { locale } = useParams();

  // Memoize blog posts to prevent infinite re-renders
  const blogPosts = useMemo(() => {
    console.log(`BlogsPage: Processing ${blogs.length} blog posts`);
    const processed = blogs.map((post, index) => ({
      ...post,
      image: resolveBlogImage(post, allProjectImages, index),
    }));
    console.log(`BlogsPage: Processed ${processed.length} posts with images`);
    return processed;
  }, [blogs, allProjectImages]);

  const categories = useMemo(() => {
    const uniqueCategories = [
      ...new Set(blogs.map((post) => post.category).filter(Boolean)),
    ];
    return [t("all_categories") || "All", ...uniqueCategories];
  }, [blogs, t]);

  const [filteredPosts, setFilteredPosts] = useState([]);
  const [visiblePosts, setVisiblePosts] = useState(3);
  const [selectedCategory, setSelectedCategory] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const sentinelRef = useRef(null);

  const resolveLocalized = useCallback(
    (field) => {
      if (!field) return "";
      if (typeof field === "string") return field;
      return (
        (locale && field[locale]) ||
        field.fr ||
        field.en ||
        Object.values(field)[0] ||
        ""
      );
    },
    [locale],
  );

  // Initialize state when blogPosts or categories change
  useEffect(() => {
    if (blogPosts.length > 0) {
      setFilteredPosts(blogPosts);
      setSelectedCategory(categories[0] || "");
    }
  }, [blogPosts, categories]);

  useEffect(() => {
    if (blogs.length === 0) return;

    // Reveal blog cards one by one
    gsap.from(".blog-card", {
      y: 60,
      stagger: 0.2,
      duration: 1,
      ease: "power4.out",
      scrollTrigger: {
        trigger: ".blog-grid",
        start: "top 80%",
      },
    });

    // Sidebar entrance
    gsap.from(".sidebar-widget", {
      opacity: 0,
      x: 30,
      stagger: 0.15,
      duration: 1,
      ease: "power2.out",
      delay: 0.5,
    });
  }, [blogs]);

  useEffect(() => {
    if (blogPosts.length === 0) return;

    console.time("filterPosts");
    let filtered = blogPosts;

    // Filter by category
    if (selectedCategory && selectedCategory !== categories[0]) {
      // categories[0] is "All"
      filtered = filtered.filter((post) => post.category === selectedCategory);
    }

    // Filter by search term
    if (searchTerm) {
      filtered = filtered.filter((post) => {
        const title = resolveLocalized(post.title).toLowerCase();
        const excerpt = resolveLocalized(post.excerpt).toLowerCase();
        return (
          title.includes(searchTerm.toLowerCase()) ||
          excerpt.includes(searchTerm.toLowerCase())
        );
      });
    }

    setFilteredPosts(filtered);
    setVisiblePosts(3); // Reset visible posts when filtering
    setIsLoadingMore(false); // Reset loading state when filtering
    console.timeEnd("filterPosts");
    console.log(`Filtered to ${filtered.length} posts`);
  }, [selectedCategory, searchTerm, blogPosts, categories, resolveLocalized]);

  // Infinite scroll effect
  useEffect(() => {
    if (visiblePosts >= filteredPosts.length || isLoadingMore) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !isLoadingMore) {
          setIsLoadingMore(true);
          // Add a small delay to simulate loading
          setTimeout(() => {
            setVisiblePosts((prev) => Math.min(prev + 3, filteredPosts.length));
            setIsLoadingMore(false);
          }, 500);
        }
      },
      { threshold: 0.1 },
    );

    if (sentinelRef.current) {
      observer.observe(sentinelRef.current);
    }

    return () => observer.disconnect();
  }, [visiblePosts, filteredPosts.length, isLoadingMore]);

  const _featuredPost = blogPosts[0];
  const _regularPosts = filteredPosts.slice(1);

  // Show loading state if posts are not loaded yet
  if (blogs.length === 0) {
    return (
      <main
        dir={locale === "ar" ? "rtl" : "ltr"}
        className="bg-slate-50/50 min-h-screen"
      >
        {/* Shared Hero */}
        <SharedHero
          title={t("hero.title")}
          description={t("hero.subtitle")}
          allProjectImages={allProjectImages}
          showScrollButton={true}
        />
        <div className="container mx-auto px-6 py-20 text-center">
          {loading ? (
            <p>Loading blog posts...</p>
          ) : blogsError ? (
            <div className="space-y-4">
              <p>Unable to load blog posts. Please try again.</p>
              <Button onClick={refreshData}>Retry</Button>
            </div>
          ) : (
            <p>No blog posts are available yet.</p>
          )}
        </div>
      </main>
    );
  }

  return (
    <main
      dir={locale === "ar" ? "rtl" : "ltr"}
      className="bg-slate-50/50 min-h-screen"
    >
      {/* Shared Hero */}
      <SharedHero
        title={t("hero.title")}
        description={t("hero.subtitle")}
        allProjectImages={allProjectImages}
        showScrollButton={true}
      />

      <div className="container mx-auto px-6 py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12">
          {/* Main Content */}
          <div className="lg:col-span-8 space-y-12" id="blog-posts">
            {/* Blog Grid */}
            <div className="blog-grid grid grid-cols-1 auto-rows-fr gap-8 md:grid-cols-2">
              {filteredPosts.slice(0, visiblePosts).map((post, _index) => (
                <article
                  key={post.id}
                  className="blog-card group flex h-full min-w-0 flex-col overflow-hidden rounded-[2.5rem] border border-slate-100 bg-white transition-shadow duration-500 hover:shadow-2xl"
                >
                  {/* Image Container */}
                  <div className="relative h-56 shrink-0 overflow-hidden">
                    <Image
                      src={post.image}
                      alt={resolveLocalized(post.title)}
                      fill
                      className="object-cover group-hover:scale-105 transition-transform duration-700"
                      onError={(e) => {
                        e.target.style.display = "none";
                      }}
                    />
                    <div className="absolute right-4 top-4 max-w-[calc(100%-2rem)] truncate rounded-full bg-white/90 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-blue-600 backdrop-blur-sm">
                      {post.category}
                    </div>
                  </div>

                  {/* Content */}
                  <div className="flex min-w-0 flex-1 flex-col p-6 sm:p-8">
                    <div className="mb-4 flex min-h-4 flex-wrap items-center gap-x-4 gap-y-2 text-[10px] uppercase tracking-wider text-slate-400">
                      <span className="flex min-w-0 items-center gap-1 break-words">
                        <Calendar className="shrink-0" size={12} />
                        {post.date}
                      </span>
                      <span className="flex min-w-0 items-center gap-1 break-words">
                        <Clock className="shrink-0" size={12} />
                        {post.readTime}
                      </span>
                    </div>
                    <h2 className="mb-3 line-clamp-2 min-h-14 text-xl font-bold leading-7 transition-colors group-hover:text-blue-600">
                      {resolveLocalized(post.title)}
                    </h2>
                    <p className="mb-6 line-clamp-2 min-h-10 text-sm text-slate-500">
                      {resolveLocalized(post.excerpt)}
                    </p>
                    <Link
                      href={`/blogs/${post.id}`}
                      className="mt-auto flex items-center gap-2 text-xs font-black text-blue-600 transition-all group-hover:gap-4"
                    >
                      {t("read_more")} <ArrowRight size={16} />
                    </Link>
                  </div>
                </article>
              ))}
            </div>

            {/* Infinite Scroll Sentinel */}
            {visiblePosts < filteredPosts.length && (
              <div ref={sentinelRef} className="flex justify-center py-8">
                {isLoadingMore ? (
                  <div className="flex items-center gap-3 text-slate-500">
                    <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-blue-600"></div>
                    <span className="text-sm">Loading more posts...</span>
                  </div>
                ) : (
                  <div className="h-4"></div>
                )}
              </div>
            )}
          </div>

          {/* Sticky Sidebar */}
          <aside
            className="lg:col-span-4 space-y-8 h-fit sticky top-28"
            id="blog-sidebar"
          >
            {/* Search Box */}
            <div className="sidebar-widget p-8 bg-slate-50 backdrop-blur-md rounded-[2rem] shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-slate-50">
              <h4 className="font-bold mb-4 text-sm">
                {t("sidebar.categories_title")}
              </h4>
              <div className="relative">
                <Input
                  className="rounded-full pr-12 h-12 bg-slate-50 border-none"
                  placeholder={t("sidebar.search_placeholder")}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
                <Search
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400"
                  size={18}
                />
              </div>
            </div>

            {/* Categories Badge Cloud */}
            <div className="sidebar-widget p-8 bg-white backdrop-blur-md rounded-[2rem] shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-slate-50">
              <h4 className="font-bold mb-4 text-sm">
                {t("sidebar.categories_title")}
              </h4>
              <div className="flex flex-wrap gap-2">
                {categories.map((category) => (
                  <button
                    key={category}
                    type="button"
                    onClick={() => setSelectedCategory(category)}
                    className={`px-4 py-2 rounded-full text-xs font-medium transition-all ${
                      selectedCategory === category
                        ? "bg-blue-600 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-blue-600 hover:text-white"
                    }`}
                  >
                    {category}
                  </button>
                ))}
              </div>
            </div>

            {/* Recent Posts */}
            <div className="sidebar-widget p-8 bg-white backdrop-blur-md rounded-[2rem] shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-slate-50">
              <h4 className="font-bold mb-4 text-sm">
                {t("sidebar.recent_posts_title")}
              </h4>
              <div className="space-y-4">
                {blogPosts.slice(0, 3).map((recentPost) => (
                  <div key={recentPost.id} className="flex gap-3">
                    <div className="w-12 h-12 bg-slate-200 rounded-lg overflow-hidden flex-shrink-0">
                      <Image
                        src={recentPost.image}
                        alt={resolveLocalized(recentPost.title)}
                        fill
                        className="object-cover"
                        onError={(e) => {
                          e.target.style.display = "none";
                        }}
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h5 className="text-xs font-medium text-slate-900 line-clamp-2 mb-1">
                        {resolveLocalized(recentPost.title)}
                      </h5>
                      <span className="text-[10px] text-slate-500 uppercase tracking-wider">
                        {recentPost.date}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}

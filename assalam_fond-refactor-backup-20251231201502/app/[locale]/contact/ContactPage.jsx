"use client";
import gsap from "gsap";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useAppData } from "@/components/AppDataContext";
import SharedHero from "@/components/Hero/SharedHero.jsx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

const ContactPage = ({ projectId = "" }) => {
  const t = useTranslations("Contact");
  const formRef = useRef(null);
  const mapRef = useRef(null);
  const infoRef = useRef(null);
  const { sendMessage, allProjectImages, projects } = useAppData();
  const params = useParams();
  const [activeForm, setActiveForm] = useState("general");
  const [submitting, setSubmitting] = useState(false);

  const [generalForm, setGeneralForm] = useState({
    first_name: "",
    last_name: "",
    email: "",
    phone: "",
    message: "",
  });
  const [projectForm, setProjectForm] = useState({
    first_name: "",
    last_name: "",
    email: "",
    phone: "",
    project: "",
    message: "",
  });

  useEffect(() => {
    if (projectId && projects.some((project) => project.id === projectId)) {
      setProjectForm((current) => ({ ...current, project: projectId }));
      setActiveForm("project");
    }
  }, [projectId, projects]);
  const [volunteerForm, setVolunteerForm] = useState({
    first_name: "",
    last_name: "",
    email: "",
    phone: "",
    city: "",
    skills: "",
  });

  const submitMessage = async (payload, successMessage, reset) => {
    if (submitting) return;
    if (
      !payload.first_name?.trim() ||
      !payload.last_name?.trim() ||
      !payload.email?.trim() ||
      !payload.message?.trim()
    ) {
      toast.error(t("form.validation_required"));
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) {
      toast.error(t("form.validation_email"));
      return;
    }
    setSubmitting(true);
    const { error } = await sendMessage(payload);
    setSubmitting(false);
    if (error) {
      toast.error(error.message || t("form.send_error"));
      return;
    }
    toast.success(successMessage);
    reset();
  };

  const handleGeneralSubmit = async () => {
    await submitMessage(
      {
        first_name: generalForm.first_name,
        last_name: generalForm.last_name,
        email: generalForm.email,
        phone: generalForm.phone || null,
        message: generalForm.message,
        type: "contact",
        status: "unread",
      },
      t("form.success"),
      () =>
        setGeneralForm({
          first_name: "",
          last_name: "",
          email: "",
          phone: "",
          message: "",
        }),
    );
  };

  const handleProjectSubmit = async () => {
    if (!projectForm.project) {
      toast.error(t("form.validation_project"));
      return;
    }
    await submitMessage(
      {
        first_name: projectForm.first_name,
        last_name: projectForm.last_name,
        email: projectForm.email,
        phone: projectForm.phone || null,
        message: `Project: ${projects.find((project) => project.id === projectForm.project)?.title || projectForm.project} (${projectForm.project})\n${projectForm.message}`,
        type: "project",
        status: "unread",
      },
      t("form.project_success"),
      () =>
        setProjectForm({
          first_name: "",
          last_name: "",
          email: "",
          phone: "",
          project: "",
          message: "",
        }),
    );
  };

  const handleVolunteerSubmit = async () => {
    if (!volunteerForm.city?.trim() || !volunteerForm.skills?.trim()) {
      toast.error(t("form.validation_volunteer"));
      return;
    }
    await submitMessage(
      {
        first_name: volunteerForm.first_name,
        last_name: volunteerForm.last_name,
        email: volunteerForm.email,
        phone: volunteerForm.phone || null,
        message: `City: ${volunteerForm.city.trim()}, Skills: ${volunteerForm.skills.trim()}`,
        type: "volunteer",
        status: "unread",
      },
      t("form.volunteer_success"),
      () =>
        setVolunteerForm({
          first_name: "",
          last_name: "",
          email: "",
          phone: "",
          city: "",
          skills: "",
        }),
    );
  };

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const context = gsap.context(() => {
      gsap.from(formRef.current, {
        opacity: 0,
        y: 24,
        duration: 0.65,
        ease: "power3.out",
      });
      gsap.from(infoRef.current, {
        opacity: 0,
        y: 18,
        duration: 0.55,
        delay: 0.12,
        ease: "power2.out",
      });
    }, formRef);
    return () => context.revert();
  }, []);

  return (
    <main
      dir={params.locale === "ar" ? "rtl" : "ltr"}
      className="min-h-screen bg-slate-50/50"
    >
      {/* Shared Hero */}
      <SharedHero
        title={t("hero.title")}
        description={t("hero.description")}
        allProjectImages={allProjectImages}
        showScrollButton={false}
      />

      <div className="container mx-auto px-6 py-20">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-14 items-start">
          {/* --- Left Side: Forms --- */}
          <div
            ref={formRef}
            className="bg-white p-6 sm:p-8 lg:p-10 rounded-[2rem] shadow-sm border border-slate-100"
          >
            <h2 className="text-3xl font-black mb-8">{t("form.title")}</h2>

            <Tabs
              value={activeForm}
              onValueChange={setActiveForm}
              className="w-full"
            >
              <TabsList className="grid h-auto w-full grid-cols-3 mb-8 bg-slate-100 rounded-2xl p-1">
                <TabsTrigger
                  value="general"
                  className="rounded-full data-[state=active]:bg-blue-600 data-[state=active]:text-white"
                >
                  {t("tabs.general")}
                </TabsTrigger>
                <TabsTrigger
                  value="project"
                  className="rounded-full data-[state=active]:bg-blue-600 data-[state=active]:text-white"
                >
                  {t("tabs.project")}
                </TabsTrigger>
                <TabsTrigger
                  value="volunteer"
                  className="rounded-full data-[state=active]:bg-blue-600 data-[state=active]:text-white"
                >
                  {t("tabs.volunteer")}
                </TabsTrigger>
              </TabsList>

              {/* Tab 1: General */}
              <TabsContent value="general" className="space-y-4">
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    handleGeneralSubmit();
                  }}
                  className="space-y-4"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      required
                      value={generalForm.first_name}
                      onChange={(e) =>
                        setGeneralForm({
                          ...generalForm,
                          first_name: e.target.value,
                        })
                      }
                      aria-label={t("form.first_name")}
                      placeholder={t("form.first_name")}
                      className="rounded-xl h-12 form-element"
                    />
                    <Input
                      required
                      value={generalForm.last_name}
                      onChange={(e) =>
                        setGeneralForm({
                          ...generalForm,
                          last_name: e.target.value,
                        })
                      }
                      aria-label={t("form.last_name")}
                      placeholder={t("form.last_name")}
                      className="rounded-xl h-12 form-element"
                    />
                  </div>
                  <Input
                    type="email"
                    required
                    value={generalForm.email}
                    onChange={(e) =>
                      setGeneralForm({ ...generalForm, email: e.target.value })
                    }
                    aria-label={t("form.email")}
                    placeholder={t("form.email")}
                    className="rounded-xl h-12 form-element"
                  />
                  <Input
                    value={generalForm.phone}
                    onChange={(e) =>
                      setGeneralForm({ ...generalForm, phone: e.target.value })
                    }
                    aria-label={t("form.phone")}
                    placeholder={t("form.phone")}
                    className="rounded-xl h-12 form-element"
                  />
                  <Textarea
                    required
                    value={generalForm.message}
                    onChange={(e) =>
                      setGeneralForm({
                        ...generalForm,
                        message: e.target.value,
                      })
                    }
                    aria-label={t("form.message")}
                    placeholder={t("form.message")}
                    className="rounded-xl min-h-[150px] form-element"
                  />
                  <Button
                    type="submit"
                    disabled={submitting}
                    className="w-full bg-blue-600 h-12 rounded-xl form-element"
                  >
                    {submitting ? "…" : t("form.send")}
                  </Button>
                </form>
              </TabsContent>

              {/* Tab 2: Talk about Project */}
              <TabsContent value="project" className="space-y-4">
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    handleProjectSubmit();
                  }}
                  className="space-y-4"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      required
                      value={projectForm.first_name}
                      onChange={(e) =>
                        setProjectForm({
                          ...projectForm,
                          first_name: e.target.value,
                        })
                      }
                      aria-label={t("form.first_name")}
                      placeholder={t("form.first_name")}
                      className="rounded-xl h-12 form-element"
                    />
                    <Input
                      required
                      value={projectForm.last_name}
                      onChange={(e) =>
                        setProjectForm({
                          ...projectForm,
                          last_name: e.target.value,
                        })
                      }
                      aria-label={t("form.last_name")}
                      placeholder={t("form.last_name")}
                      className="rounded-xl h-12 form-element"
                    />
                  </div>
                  <Input
                    type="email"
                    required
                    value={projectForm.email}
                    onChange={(e) =>
                      setProjectForm({ ...projectForm, email: e.target.value })
                    }
                    aria-label={t("form.email")}
                    placeholder={t("form.email")}
                    className="rounded-xl h-12 form-element"
                  />
                  <Input
                    value={projectForm.phone}
                    onChange={(e) =>
                      setProjectForm({ ...projectForm, phone: e.target.value })
                    }
                    aria-label={t("form.phone")}
                    placeholder={t("form.phone")}
                    className="rounded-xl h-12 form-element"
                  />
                  <Select
                    value={projectForm.project}
                    onValueChange={(value) =>
                      setProjectForm({ ...projectForm, project: value })
                    }
                  >
                    <SelectTrigger
                      aria-label={t("form.select_project")}
                      className="rounded-xl h-12 form-element"
                    >
                      <SelectValue placeholder={t("form.select_project")} />
                    </SelectTrigger>
                    <SelectContent>
                      {projects.map((project) => (
                        <SelectItem key={project.id} value={project.id}>
                          {project.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {projectForm.project && (
                    <p className="-mt-2 text-sm font-medium text-blue-700">
                      {t("form.selected_project")}:{" "}
                      {
                        projects.find(
                          (project) => project.id === projectForm.project,
                        )?.title
                      }
                    </p>
                  )}
                  <Textarea
                    required
                    value={projectForm.message}
                    onChange={(e) =>
                      setProjectForm({
                        ...projectForm,
                        message: e.target.value,
                      })
                    }
                    aria-label={t("form.project_message")}
                    placeholder={t("form.project_message")}
                    className="rounded-xl min-h-[150px] form-element"
                  />
                  <Button
                    type="submit"
                    disabled={submitting}
                    className="w-full bg-blue-600 h-12 rounded-xl form-element"
                  >
                    {submitting ? "…" : t("form.send_request")}
                  </Button>
                </form>
              </TabsContent>

              {/* Tab 3: Volunteer */}
              <TabsContent value="volunteer" className="space-y-4">
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    handleVolunteerSubmit();
                  }}
                  className="space-y-4"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      required
                      value={volunteerForm.first_name}
                      onChange={(e) =>
                        setVolunteerForm({
                          ...volunteerForm,
                          first_name: e.target.value,
                        })
                      }
                      aria-label={t("form.first_name")}
                      placeholder={t("form.first_name")}
                      className="rounded-xl h-12 form-element"
                    />
                    <Input
                      required
                      value={volunteerForm.last_name}
                      onChange={(e) =>
                        setVolunteerForm({
                          ...volunteerForm,
                          last_name: e.target.value,
                        })
                      }
                      aria-label={t("form.last_name")}
                      placeholder={t("form.last_name")}
                      className="rounded-xl h-12 form-element"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      type="email"
                      required
                      value={volunteerForm.email}
                      onChange={(e) =>
                        setVolunteerForm({
                          ...volunteerForm,
                          email: e.target.value,
                        })
                      }
                      aria-label={t("form.email")}
                      placeholder={t("form.email")}
                      className="rounded-xl h-12 form-element"
                    />
                    <Input
                      value={volunteerForm.phone}
                      onChange={(e) =>
                        setVolunteerForm({
                          ...volunteerForm,
                          phone: e.target.value,
                        })
                      }
                      aria-label={t("form.phone")}
                      placeholder={t("form.phone")}
                      className="rounded-xl h-12 form-element"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Input
                      required
                      value={volunteerForm.city}
                      onChange={(e) =>
                        setVolunteerForm({
                          ...volunteerForm,
                          city: e.target.value,
                        })
                      }
                      aria-label={t("form.city")}
                      placeholder={t("form.city")}
                      className="rounded-xl h-12 form-element"
                    />
                    <Input
                      required
                      value={volunteerForm.skills}
                      onChange={(e) =>
                        setVolunteerForm({
                          ...volunteerForm,
                          skills: e.target.value,
                        })
                      }
                      aria-label={t("form.skills")}
                      placeholder={t("form.skills")}
                      className="rounded-xl h-12 form-element"
                    />
                  </div>
                  <Button
                    type="submit"
                    disabled={submitting}
                    className="w-full bg-emerald-600 h-12 rounded-xl form-element"
                  >
                    {submitting ? "…" : t("form.join_us")}
                  </Button>
                </form>
              </TabsContent>
            </Tabs>
          </div>

          {/* --- Right Side: Info & Map --- */}
          <div className="space-y-8">
            <div
              ref={infoRef}
              className="bg-blue-600 text-white p-10 rounded-[3rem] space-y-6 shadow-[inset_0_0_50px_rgba(0,0,0,0.3)]"
            >
              <h3 className="text-2xl font-bold">{t("info.title")}</h3>
              <p className="opacity-80">{t("info.description")}</p>
              <div className="space-y-4 text-sm">
                <p>📍 {t("info.address")}</p>
                <p>📞 {t("info.phone")}</p>
                <p>✉️ {t("info.email")}</p>
              </div>
            </div>

            {/* Map Section */}
            <div
              ref={mapRef}
              className="h-[350px] w-full rounded-[3rem] overflow-hidden shadow-[inset_0_0_50px_rgba(0,0,0,0.3)] grayscale hover:grayscale-0 transition-all duration-700 border border-slate-200"
            >
              <iframe
                src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d106374.3912414848!2d-7.788413556640638!3d33.57416319999999!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0xda62d6b070965af%3A0x21387d47b3a8450d!2sFondation%20Assalam%20Casa%20Anfa!5e0!3m2!1sfr!2sma!4v1767367385407!5m2!1sfr!2sma"
                width="100%"
                height="100%"
                style={{ border: 0 }}
                allowFullScreen
                loading="lazy"
                title="Location map of Fondation Assalam Casa Anfa"
              ></iframe>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
};

export default ContactPage;

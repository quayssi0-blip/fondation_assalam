export const mergeProjectTranslation = (project, translation) => {
  if (!translation) return project;

  const categories =
    Array.isArray(translation.categories) && translation.categories.length > 0
      ? translation.categories
      : project.categories;
  const goals =
    Array.isArray(translation.goals) && translation.goals.length > 0
      ? translation.goals
      : project.goals;
  const content =
    Array.isArray(translation.content) && translation.content.length > 0
      ? translation.content
      : project.content;

  return {
    ...project,
    title: translation.title || project.title,
    excerpt: translation.excerpt || project.excerpt,
    description: translation.excerpt || project.description || project.excerpt,
    people_helped: translation.people_helped || project.people_helped,
    location: translation.location || project.location,
    categories,
    goals,
    content,
  };
};

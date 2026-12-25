// Public course links: /c/<activity id>. Short, and unaffected by renaming the
// course. Links shared earlier (/?view=training&a=<slug>) still open.
const COURSE_PATH = /^\/c\/(\d+)\/?$/;

export const isCoursePath = (path = window.location.pathname) => COURSE_PATH.test(path);

export const coursePath = (id) => `/c/${id}`;

export const coursePublicUrl = (id) => `${window.location.origin}${coursePath(id)}`;

/** Does the current URL point at a course (short or old style)? */
export const hasCourseInUrl = () =>
  isCoursePath() || new URLSearchParams(window.location.search).has('a');

/** The course the current URL points at, or undefined. */
export const findCourseFromUrl = (courses) => {
  const id = window.location.pathname.match(COURSE_PATH)?.[1];
  if (id) return courses.find((c) => c.id === Number(id));
  const slug = new URLSearchParams(window.location.search).get('a');
  return slug ? courses.find((c) => c.slug === slug) : undefined;
};

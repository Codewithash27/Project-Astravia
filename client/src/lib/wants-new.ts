/** True when a link such as /admin/exams?new asked for the "new" form to be open on arrival. */
export const wantsNew = () => new URLSearchParams(window.location.search).has("new");

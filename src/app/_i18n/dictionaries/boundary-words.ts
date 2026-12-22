import type { Language } from "@/core/i18n/language";

/**
 * The few texts of the pages that run in the browser without a server render
 * (the wait and the failure of a page). They are apart so that the browser
 * does not download the three whole dictionaries for four sentences.
 */
type BoundaryWords = { loading: string; errorTitle: string; errorBody: string; retry: string };

export const BOUNDARY_WORDS: Record<Language, BoundaryWords> = {
  fr: {
    loading: "Chargement en cours…",
    errorTitle: "Une erreur est survenue",
    errorBody: "La page n’a pas pu être affichée. Vous pouvez réessayer ; si le problème continue, revenez plus tard.",
    retry: "Réessayer",
  },
  en: {
    loading: "Loading…",
    errorTitle: "Something went wrong",
    errorBody: "The page could not be displayed. You can try again; if the problem continues, come back later.",
    retry: "Try again",
  },
  zh: {
    loading: "加载中…",
    errorTitle: "出错了",
    errorBody: "页面无法显示。您可以重试；如果问题仍然存在，请稍后再来。",
    retry: "重试",
  },
};

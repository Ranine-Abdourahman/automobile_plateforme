/**
 * The wait of a page of this space (UI-10). It sits under the layout of the
 * space, so the access check of that layout answers before any streaming:
 * a missing session or a wrong role gets a real redirect or 404 status.
 */
export { default } from "@/app/_ui/page-loading";

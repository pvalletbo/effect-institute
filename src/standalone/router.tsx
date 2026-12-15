/**
 * Stands in for `@tanstack/react-router` in the single-file build (aliased in `vite.standalone.config.ts`).
 * A lesson is one page, so links to the site's other pages render nothing and navigating does nothing.
 */
export const Link = () => null
export const useNavigate = () => () => {}

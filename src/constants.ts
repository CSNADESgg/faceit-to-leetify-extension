export const LEETIFY_API_URL = "https://api.cs-prod.leetify.com";
export const LEETIFY_FRONTEND_URL = "https://leetify.com";

export const FACEIT_ORIGINS = ["https://faceit.com", "https://www.faceit.com"];

export const LEETIFY_PROCESS_LIMIT = 60 * 24 * 60 * 60 * 1000;

// Auto upload also sends finished matches whose demo is already available,
// but only when the match ended within this time.
export const AUTO_UPLOAD_MAX_AGE = 30 * 24 * 60 * 60 * 1000;

export const LEETIFY_OLD_DEMO_WARNING =
  "Leetify does not currently support processing demos that are older than 30 days.";

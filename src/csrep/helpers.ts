import {
  CSREP_RETURN_PARAM,
  CSREP_UPLOAD_PARAM,
  CSREP_AUTO_IMPORT_PARAM,
  CSREP_MATCH_URL,
} from "../constants";

// URL of a FACEIT match room that uploads to CSRep on load
export function getFaceitImportUrl(faceitUrl: string, returnUrl?: string) {
  const url = new URL(faceitUrl);
  url.searchParams.set(CSREP_UPLOAD_PARAM, "auto");
  if (returnUrl) {
    url.searchParams.set(CSREP_RETURN_PARAM, returnUrl);
  }

  return url.href;
}

// URL of a CSRep match page that forwards to FACEIT on load
export function getCSRepAutoImportUrl(csrepId: string, returnUrl: string) {
  const url = new URL(`${CSREP_MATCH_URL}/${csrepId}`);
  url.searchParams.set(CSREP_AUTO_IMPORT_PARAM, "1");
  url.searchParams.set(CSREP_RETURN_PARAM, returnUrl);

  return url.href;
}

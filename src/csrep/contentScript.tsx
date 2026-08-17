import React from "react";
import { createRoot } from "react-dom/client";
import CSRepListButton from "./CSRepListButton";
import CSRepMatchButton from "./CSRepMatchButton";
import { getFaceitImportUrl } from "./helpers";
import { CSREP_AUTO_IMPORT_PARAM, CSREP_RETURN_PARAM } from "../constants";

console.log("Loaded FACEIT to Leetify extension for CSRep");

// Matches /@name/matches and /player/76561198000000000/matches
const matchListPathRegex = /^\/(?:@[^/]+|player\/[^/]+)\/matches/;

let forwarding = false;

function onMatchPage() {
  // Only add for FACEIT matches still missing their demo
  const faceitLink = document.querySelector<HTMLAnchorElement>(
    'a[href*="faceit.com/"][href*="/room/"]',
  );
  if (!faceitLink) {
    return;
  }

  // Forward straight to FACEIT when opened from the match list
  const searchParams = new URLSearchParams(location.search);
  if (searchParams.get(CSREP_AUTO_IMPORT_PARAM) === "1") {
    if (forwarding) {
      return;
    }
    forwarding = true;

    location.href = getFaceitImportUrl(
      faceitLink.href,
      searchParams.get(CSREP_RETURN_PARAM) ?? undefined,
    );
    return;
  }

  // Only inject button if not on page
  if (document.getElementById("__csrep-import")) {
    return;
  }

  // Add button root after the demo upload button
  const submit = document.querySelector<HTMLButtonElement>(
    'form button[type="submit"]',
  );
  if (!submit) {
    return;
  }

  const div = document.createElement("div");
  div.id = "__csrep-import";
  submit.after(div);

  // Render button
  const root = createRoot(div);
  root.render(<CSRepMatchButton faceitUrl={faceitLink.href} />);
}

function onDomChange() {
  if (location.pathname.startsWith("/match/")) {
    onMatchPage();
    return;
  }

  if (!matchListPathRegex.test(location.pathname)) {
    return;
  }

  document.querySelectorAll("tr").forEach((row) => {
    // Only inject button if not in row
    if (row.querySelector(".__csrep-upload")) {
      return;
    }

    const spans = [...row.querySelectorAll("span")];

    // Only add for FACEIT source
    if (!spans.some((span) => span.textContent?.trim() === "FACEIT")) {
      return;
    }

    // Only add for matches still missing their demo
    const description = spans.find((span) =>
      span.textContent?.includes("full match analysis"),
    );
    if (!description?.parentElement) {
      return;
    }

    // Get CSRep match ID from link
    const csrepId = row
      .querySelector<HTMLAnchorElement>('a[href^="/match/"]')
      ?.getAttribute("href")
      ?.split("/match/")[1];
    if (!csrepId) {
      return;
    }

    // Add button root after the description, inside the same flex row
    const span = document.createElement("span");
    span.className = "__csrep-upload";
    description.after(span);

    // Render button
    const root = createRoot(span);
    root.render(<CSRepListButton id={csrepId} />);
  });
}

onDomChange();

// Watch all DOM changes
const observer = new MutationObserver(onDomChange);
observer.observe(document.documentElement, { subtree: true, childList: true });

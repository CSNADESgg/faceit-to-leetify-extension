import React, { useMemo } from "react";
import { createPortal } from "react-dom";

const FACEIT_ORANGE = "#FF5500";

interface FaceitToastProps {
  title: string;
  description: string;
  busy?: boolean;
  onClose?: () => void;
}

// FACEIT's heading font comes from its own button in the match panel; the body
// font from the page. Read both so the toast follows FACEIT if it changes them.
function faceitFonts() {
  const button = document
    .querySelector("div[name=info]")
    ?.querySelector("div:first-child > div:first-child > button > span");
  const body = getComputedStyle(document.body).fontFamily;
  return {
    heading: button ? getComputedStyle(button).fontFamily : body,
    body,
  };
}

// Rendered into <body> and fixed to the bottom of the window, so FACEIT's
// header and panels cannot cover or clip it.
export default function FaceitToast({
  title,
  description,
  busy,
  onClose,
}: FaceitToastProps) {
  const fonts = useMemo(faceitFonts, []);

  return createPortal(
    <div className="csn:pointer-events-none csn:fixed csn:inset-x-0 csn:bottom-6 csn:z-[2147483000] csn:flex csn:justify-center csn:px-4">
      <div
        role="status"
        className="csn:pointer-events-auto csn:flex csn:items-center csn:gap-3"
        style={{
          width: "min(420px, 100%)",
          padding: "12px 10px 12px 16px",
          background: "#1F1F1F",
          border: "1px solid #2E2E2E",
          borderRadius: 4,
          boxShadow: "0 12px 32px rgba(0, 0, 0, 0.55)",
          color: "#FFFFFF",
          fontFamily: fonts.body,
        }}
      >
        {busy && (
          <svg
            aria-hidden="true"
            className="csn:animate-spin"
            style={{ flex: "none", width: 20, height: 20 }}
            viewBox="0 0 24 24"
            fill="none"
          >
            <circle
              cx="12"
              cy="12"
              r="9"
              stroke={FACEIT_ORANGE}
              strokeOpacity="0.25"
              strokeWidth="3"
            />
            <path
              d="M21 12a9 9 0 0 0-9-9"
              stroke={FACEIT_ORANGE}
              strokeWidth="3"
              strokeLinecap="round"
            />
          </svg>
        )}
        <div style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
          <p
            style={{
              margin: 0,
              fontFamily: fonts.heading,
              fontSize: 14,
              fontWeight: 700,
              lineHeight: 1.3,
              letterSpacing: "0.02em",
              textTransform: "uppercase",
            }}
          >
            {title}
          </p>
          <p
            style={{
              margin: "3px 0 0",
              fontSize: 13,
              lineHeight: 1.4,
              color: "#A3A3A3",
            }}
          >
            {description}
          </p>
        </div>
        {onClose && (
          <button
            aria-label="Close"
            onClick={onClose}
            className="csn:flex-none csn:cursor-pointer csn:border-0 csn:bg-transparent csn:p-1 csn:text-[#8F8F8F] csn:transition-colors csn:hover:text-white"
            style={{ lineHeight: 0, borderRadius: 4 }}
          >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none">
              <path
                d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12 19 6.41z"
                fill="currentColor"
              />
            </svg>
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}

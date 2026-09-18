import useTurnstileCaptcha from "./useTurnstile";
import React, { useEffect, useState } from "react";
import {
  FaceitErrors,
  ServiceWorkerMessage,
  ServiceWorkerMessageType,
} from "../messages";
import { global } from "./global";
import FaceitToast from "./FaceitToast";
import clsx from "clsx";
import { LEETIFY_PROCESS_LIMIT, LEETIFY_OLD_DEMO_WARNING } from "../constants";
import WarningIcon from "../components/WarningIcon";
import { ProcessedMatch } from "../storage";
import { sendMessage } from "../helpers";

// Get match ID from URL
function getFaceitMatchId() {
  const regex = /https:\/\/(?:www\.)?faceit\.com\/.+\/cs.+\/room\/([^?/]*)/;
  const match = regex.exec(location.href);
  const id = match?.[1];
  if (!id) {
    throw new Error("Could not get FACEIT match ID from URL");
  }

  return id;
}

function getLeetifyRedirectUrl(leetifyId: string, isOldDemo?: boolean) {
  const queryParams = new URLSearchParams({
    "faceit-to-leetify": "done",
  });
  if (isOldDemo) {
    queryParams.set("faceit-to-leetify-is-old", "true");
  }

  return `https://leetify.com/app/match-details/${leetifyId}/overview?${queryParams}`;
}

// Copy the typography of FACEIT's own button above ours, so both match even
// when FACEIT changes its font.
function useFaceitButtonStyle(): React.CSSProperties {
  const [style, setStyle] = useState<React.CSSProperties>({});
  useEffect(() => {
    const button = document
      .querySelector("div[name=info]")
      ?.querySelector(
        "div:first-child > div:first-child > button > span",
      )?.parentElement;
    if (!button) return;
    const label = button.querySelector("span") ?? button;
    const box = getComputedStyle(button);
    const text = getComputedStyle(label);
    setStyle({
      fontFamily: text.fontFamily,
      fontSize: text.fontSize,
      fontWeight: text.fontWeight as React.CSSProperties["fontWeight"],
      letterSpacing: text.letterSpacing,
      textTransform: text.textTransform as React.CSSProperties["textTransform"],
      lineHeight: text.lineHeight,
      height: box.height,
      borderRadius: box.borderRadius,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      textAlign: "center",
    });
  }, []);
  return style;
}

export default function FaceitToLeetifyButton() {
  const faceitStyle = useFaceitButtonStyle();
  const { component: Captcha, getToken } = useTurnstileCaptcha(
    "leetify",
    "matchroomFinished_downloadDemos",
  );

  const automaticallyUpload = !!global.automatic;
  const [leetifyId, setLeetifyId] = useState<string>();
  const [loading, setLoading] = useState(automaticallyUpload);
  const [loadingStep, setLoadingStep] = useState<"auth" | "demo" | "upload">(
    "auth",
  );
  const [showToast, setShowToast] = useState(false);
  const [error, setError] = useState<string>();
  const [warning, setWarning] = useState<string>();
  const [showLoginButton, setShowLoginButton] = useState(false);
  const [isOldDemo, setIsOldDemo] = useState(false);

  async function handleClick() {
    const id = getFaceitMatchId();

    setLoading(true);
    setLoadingStep("auth");
    setError(undefined);

    try {
      console.log(`Getting match details for: ${id}`);
      const faceitMatchDetailsResponse = await fetch(
        `https://www.faceit.com/api/match/v2/match/${id}`,
      );
      if (!faceitMatchDetailsResponse.ok) {
        setError("Could not get FACEIT match details. Is FACEIT down?");
        console.error(
          "FACEIT match details response:",
          await faceitMatchDetailsResponse.text(),
        );
        return;
      }
      const faceitMatchDetails = await faceitMatchDetailsResponse.json();

      // Find if match is older than Leetify supports
      const matchFinishedAt = new Date(
        faceitMatchDetails.payload.finishedAt,
      ).getTime();
      let isOldDemo = Date.now() - matchFinishedAt > LEETIFY_PROCESS_LIMIT;

      if (isOldDemo) {
        setIsOldDemo(true);
        setWarning(LEETIFY_OLD_DEMO_WARNING);
      }

      // Get Demo URL
      if (faceitMatchDetails.payload.demoURLs.length !== 1) {
        setError(
          "More than 1 demo URL was found. This is not currently supported.",
        );
        return;
      }
      const demoUrl = faceitMatchDetails.payload.demoURLs[0];

      console.log(`Getting token for: ${demoUrl}`);
      const token = await getToken();
      console.log(`Getting signed URL for: ${demoUrl} with token ${token}`);
      setLoadingStep("demo");
      const faceitDemoResponse = await fetch(
        `https://www.faceit.com/api/download/v2/demos/download-url`,
        {
          method: "POST",
          body: JSON.stringify({
            resource_url: demoUrl,
            captcha_token: token,
          }),
        },
      );
      if (!faceitDemoResponse.ok) {
        setError("Could not get demo URL. Is FACEIT down?");
        console.error(
          "FACEIT demo URL response:",
          await faceitDemoResponse.text(),
        );
        return;
      }

      const faceitDemoData = await faceitDemoResponse.json();
      const url = faceitDemoData.payload.download_url;
      console.log(`Got signed URL: ${url}`);
      setLoadingStep("upload");

      // Send to service worker
      const response: { error: string } | { id: string } = await sendMessage({
        type: ServiceWorkerMessageType.SEND_TO_LEETIFY,
        payload: { url, faceitId: id, isOldDemo },
      } satisfies ServiceWorkerMessage);

      if (!response || "error" in response) {
        if (!response) {
          setError("No response from extension");
          return;
        } else if (response.error === FaceitErrors.NOT_LOGGED_IN_TO_LEETIFY) {
          setError("Please log in to Leetify and refresh.");
          setShowLoginButton(true);
          return;
        } else if (response.error === FaceitErrors.LEETIFY_NO_MATCH_ID) {
          setError(
            "Leetify could not process this demo. This is not an issue with the extension.",
          );
          return;
        }
        throw new Error(response.error);
      }

      console.log(`Got Leetify match ID: ${response.id}`);
      // Redirect back to Leetify if was automatic
      if (automaticallyUpload) {
        location.href = getLeetifyRedirectUrl(response.id, isOldDemo);
        return;
      }

      setLeetifyId(response.id);
      if (!isOldDemo) {
        setShowToast(true);
      }
    } catch (error) {
      console.error(error);
      setError(error.toString());
    } finally {
      setLoading(false);
    }
  }

  // Wait for demo countdown to finish
  const [waitingForCountdown, setIsWaitingForCountdown] = useState(false);
  const [hasCountdown, setHasCountdown] = useState(false);
  useEffect(() => {
    function checkCountdown() {
      // Get the info panel of match page
      const parent = document.querySelector<HTMLDivElement>("div[name=info]");
      if (!parent) {
        return;
      }
      // Find "Watch demo" button
      const button = parent.querySelector(
        "div:first-child > div:first-child > button > span",
      )?.parentElement;
      if (!button) {
        return;
      }

      const hasCountdown = button.textContent?.includes(":") ?? false;
      setHasCountdown(hasCountdown);

      // Trigger upload if waiting for countdown to finish
      if (waitingForCountdown && !hasCountdown) {
        setIsWaitingForCountdown(false);
        handleClick();
      }
    }

    checkCountdown();

    const observer = new MutationObserver(checkCountdown);
    observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
    });

    return () => {
      observer.disconnect();
    };
  }, [hasCountdown, waitingForCountdown]);

  useEffect(() => {
    if (global.autoUpload && hasCountdown) {
      setIsWaitingForCountdown(true);
    }
  }, [hasCountdown]);

  function handleOnReadyClick() {
    setIsWaitingForCountdown(true);
  }

  // Close toast automatically
  useEffect(() => {
    if (showToast) {
      const timeout = setTimeout(() => setShowToast(false), 5_000);
      return () => {
        clearTimeout(timeout);
      };
    }
  }, [showToast]);

  // Auto-trigger if redirect from Leetify
  useEffect(() => {
    (async () => {
      if (automaticallyUpload) {
        // Wait a bit for initial Turnstile to load
        await new Promise((resolve) => setTimeout(resolve, 1000));
        handleClick();
      }
    })();
  }, []);

  // Fetch extension storage to check if match has already been uploaded
  useEffect(() => {
    (async () => {
      const response: ProcessedMatch | undefined = await sendMessage({
        type: ServiceWorkerMessageType.GET_PROCESSED_DEMO,
        payload: { faceitId: getFaceitMatchId() },
      } satisfies ServiceWorkerMessage);

      if (!response) {
        return;
      }

      setLeetifyId(response.leetifyId);

      if ("isOldDemo" in response && response.isOldDemo) {
        setIsOldDemo(true);
        setWarning(LEETIFY_OLD_DEMO_WARNING);
      }
    })();
  }, []);

  return (
    <>
      {showLoginButton ? (
        <a
          style={faceitStyle}
          className="csn:bg-leetify csn:drop-shadow-glow csn:mt-3 csn:mb-3.5 csn:block csn:h-8 csn:w-full csn:rounded-sm csn:px-6 csn:py-2 csn:font-bold csn:text-white csn:brightness-100 csn:transition-all csn:duration-100 csn:hover:brightness-125"
          href="https://leetify.com/auth/login"
          target="_blank"
          rel="noreferrer"
        >
          LOG IN TO LEETIFY
        </a>
      ) : loading ? (
        <div
          style={faceitStyle}
          className="csn:bg-leetify csn:drop-shadow-glow csn:mt-3 csn:mb-3.5 csn:flex csn:h-8 csn:w-full csn:items-center csn:justify-center csn:rounded-sm csn:gap-2"
        >
          <svg
            aria-hidden="true"
            className="csn:h-4 csn:w-4 csn:animate-spin csn:fill-white csn:text-gray-300/60"
            viewBox="0 0 100 101"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M100 50.5908C100 78.2051 77.6142 100.591 50 100.591C22.3858 100.591 0 78.2051 0 50.5908C0 22.9766 22.3858 0.59082 50 0.59082C77.6142 0.59082 100 22.9766 100 50.5908ZM9.08144 50.5908C9.08144 73.1895 27.4013 91.5094 50 91.5094C72.5987 91.5094 90.9186 73.1895 90.9186 50.5908C90.9186 27.9921 72.5987 9.67226 50 9.67226C27.4013 9.67226 9.08144 27.9921 9.08144 50.5908Z"
              fill="currentColor"
            />
            <path
              d="M93.9676 39.0409C96.393 38.4038 97.8624 35.9116 97.0079 33.5539C95.2932 28.8227 92.871 24.3692 89.8167 20.348C85.8452 15.1192 80.8826 10.7238 75.2124 7.41289C69.5422 4.10194 63.2754 1.94025 56.7698 1.05124C51.7666 0.367541 46.6976 0.446843 41.7345 1.27873C39.2613 1.69328 37.813 4.19778 38.4501 6.62326C39.0873 9.04874 41.5694 10.4717 44.0505 10.1071C47.8511 9.54855 51.7191 9.52689 55.5402 10.0491C60.8642 10.7766 65.9928 12.5457 70.6331 15.2552C75.2735 17.9648 79.3347 21.5619 82.5849 25.841C84.9175 28.9121 86.7997 32.2913 88.1811 35.8758C89.083 38.2158 91.5421 39.6781 93.9676 39.0409Z"
              fill="currentFill"
            />
          </svg>
          <span className="csn:text-white">
            {loadingStep === "auth" && "AUTHENTICATING..."}
            {loadingStep === "demo" && "GETTING DEMO..."}
            {loadingStep === "upload" && "UPLOADING TO LEETIFY..."}
          </span>
        </div>
      ) : hasCountdown ? (
        <>
          <button
            style={faceitStyle}
            className={clsx(
              "csn:bg-leetify csn:drop-shadow-glow csn:mt-3 csn:mb-3.5 csn:block csn:h-8 csn:w-full csn:rounded-sm csn:border-0 csn:px-6 csn:py-2 csn:font-bold csn:text-white csn:brightness-100 csn:transition-all csn:duration-100",
              !waitingForCountdown
                ? "csn:hover:brightness-125"
                : "csn:!cursor-progress",
            )}
            onClick={!waitingForCountdown ? handleOnReadyClick : undefined}
            disabled={waitingForCountdown}
          >
            {!waitingForCountdown
              ? "UPLOAD TO LEETIFY WHEN READY"
              : "WAITING FOR DEMO TO UPLOAD"}
          </button>
          {waitingForCountdown && (
            <p className="csn:mb-5 csn:text-center csn:text-[13px] csn:text-neutral-400">
              Stay on this page to upload when ready.
            </p>
          )}
        </>
      ) : !leetifyId ? (
        <button
          style={faceitStyle}
          className="csn:bg-leetify csn:drop-shadow-glow csn:mt-3 csn:mb-3.5 csn:block csn:h-8 csn:w-full csn:cursor-pointer csn:rounded-sm csn:border-0 csn:px-6 csn:py-2 csn:font-bold csn:text-white csn:brightness-100 csn:transition-all csn:duration-100 csn:hover:brightness-125"
          onClick={handleClick}
        >
          UPLOAD TO LEETIFY
        </button>
      ) : (
        <a
          style={faceitStyle}
          className="csn:!bg-leetify csn:drop-shadow-glow csn:mt-3 csn:mb-3.5 csn:flex csn:h-8 csn:w-full csn:items-center csn:justify-center csn:gap-2 csn:rounded-sm csn:px-6 csn:py-2 csn:font-bold csn:text-white csn:brightness-100 csn:transition-all csn:duration-100 csn:hover:brightness-125"
          href={getLeetifyRedirectUrl(leetifyId, isOldDemo)}
          target="_blank"
          rel="noreferrer"
        >
          {isOldDemo && <WarningIcon />}
          VIEW ON LEETIFY
        </a>
      )}

      {error && (
        <p className="csn:mb-5 csn:text-center csn:text-red-400">{error}</p>
      )}

      {warning && !loading && (
        <p className="csn:mb-5 csn:text-center csn:text-yellow-500">
          {warning}
        </p>
      )}

      {showToast && (
        <FaceitToast
          busy
          title="Match is processing on Leetify"
          description="This usually takes 2 to 15 minutes."
          onClose={() => setShowToast(false)}
        />
      )}

      {automaticallyUpload && (
        <FaceitToast
          busy
          title="Uploading to Leetify"
          description="Please wait until you are redirected back."
        />
      )}

      <Captcha />
    </>
  );
}

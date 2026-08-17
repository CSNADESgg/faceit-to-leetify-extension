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
import {
  CSREP_MATCH_URL,
  CSREP_ORIGIN,
  LEETIFY_PROCESS_LIMIT,
  LEETIFY_OLD_DEMO_WARNING,
} from "../constants";
import WarningIcon from "../components/WarningIcon";
import CSRepIcon from "../components/CSRepIcon";
import LeetifyIcon from "../components/LeetifyIcon";
import UploadArrow from "../components/UploadArrow";
import { CSRepMatch, ProcessedMatch } from "../storage";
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

// Returns to wherever the import was started from, defaulting to the match page
function getCSRepRedirectUrl(csrepId: string) {
  const returnUrl = global.csrepReturnUrl;
  if (returnUrl) {
    try {
      if (new URL(returnUrl).origin === CSREP_ORIGIN) {
        return returnUrl;
      }
    } catch {
      // Fall through to the match page
    }
  }

  return `${CSREP_MATCH_URL}/${csrepId}`;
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

export default function FaceitToLeetifyButton() {
  const { component: Captcha, getToken } = useTurnstileCaptcha(
    "leetify",
    "matchroomFinished_downloadDemos",
  );
  const { component: CSRepCaptcha, getToken: getCSRepToken } =
    useTurnstileCaptcha("csrep", "matchroomFinished_downloadDemos");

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
  const csrepAutomatically = !!global.csrepAutomatic;
  const [csrepLoading, setCsrepLoading] = useState(csrepAutomatically);
  const [csrepId, setCsrepId] = useState<string>();

  async function handleClick(auto = false) {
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

      // Auto upload sends the same signed URL to CSRep, so only one captcha
      // has to be solved. A manual upload only goes where it was asked to.
      if (auto && !csrepId) {
        const csrepResponse: { error: string } | { id: string } =
          await sendMessage({
            type: ServiceWorkerMessageType.SEND_TO_CSREP,
            payload: { url, faceitId: id },
          } satisfies ServiceWorkerMessage);

        if (csrepResponse && !("error" in csrepResponse)) {
          setCsrepId(csrepResponse.id);
        }
      }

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

  async function handleCSRepClick() {
    const id = getFaceitMatchId();

    setCsrepLoading(true);
    setError(undefined);

    try {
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

      if (faceitMatchDetails.payload.demoURLs.length !== 1) {
        setError(
          "More than 1 demo URL was found. This is not currently supported.",
        );
        return;
      }
      const demoUrl = faceitMatchDetails.payload.demoURLs[0];

      const token = await getCSRepToken();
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

      const response: { error: string } | { id: string } = await sendMessage({
        type: ServiceWorkerMessageType.SEND_TO_CSREP,
        payload: { url, faceitId: id },
      } satisfies ServiceWorkerMessage);

      if (!response) {
        setError("No response from extension");
        return;
      }
      if ("error" in response) {
        if (response.error === FaceitErrors.CSREP_IMPORT_FAILED) {
          setError("CSRep could not process this demo.");
          return;
        }
        throw new Error(response.error);
      }

      // Redirect back to CSRep if was automatic
      if (csrepAutomatically) {
        location.href = getCSRepRedirectUrl(response.id);
        return;
      }

      setCsrepId(response.id);
    } catch (error) {
      console.error(error);
      setError(error.toString());
    } finally {
      setCsrepLoading(false);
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
        handleClick(global.autoUpload);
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
        handleClick(global.autoUpload);
      }
    })();
  }, []);

  // Auto-trigger if redirect from CSRep
  useEffect(() => {
    (async () => {
      if (csrepAutomatically) {
        // Wait a bit for initial Turnstile to load
        await new Promise((resolve) => setTimeout(resolve, 1000));
        handleCSRepClick();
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

  // Fetch extension storage to check if match has already been sent to CSRep
  useEffect(() => {
    (async () => {
      const response: CSRepMatch | undefined = await sendMessage({
        type: ServiceWorkerMessageType.GET_CSREP_MATCH,
        payload: { faceitId: getFaceitMatchId() },
      } satisfies ServiceWorkerMessage);

      if (!response) {
        return;
      }

      setCsrepId(response.csrepId);
    })();
  }, []);

  return (
    <>
      {showLoginButton ? (
        <a
          className="csn:bg-leetify csn:drop-shadow-glow csn:mt-3 csn:mb-3.5 csn:block csn:h-8 csn:w-full csn:rounded-sm csn:px-6 csn:py-2 csn:font-bold csn:text-white csn:brightness-100 csn:transition-all csn:duration-100 csn:hover:brightness-125"
          href="https://leetify.com/auth/login"
          target="_blank"
          rel="noreferrer"
        >
          LOG IN TO LEETIFY
        </a>
      ) : hasCountdown && !loading ? (
        <>
          <button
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
      ) : (
        <>
          <div className="csn:flex csn:h-8 csn:w-full csn:items-center csn:justify-center csn:gap-3 csn:font-bold csn:text-white/80">
            <UploadArrow />
            Upload Demo
            <UploadArrow />
          </div>
          <div className="csn:mt-1 csn:mb-3.5 csn:flex csn:h-8 csn:w-full csn:overflow-hidden csn:rounded-sm">
            {csrepId ? (
              <button
                className="csn:flex csn:h-full csn:w-1/2 csn:cursor-pointer csn:items-center csn:justify-center csn:gap-2 csn:border-0 csn:bg-[#14231d] csn:px-3 csn:font-bold csn:text-[#0df397] csn:brightness-100 csn:transition-all csn:duration-100 csn:hover:brightness-125"
                onClick={() =>
                  window.open(
                    `${CSREP_MATCH_URL}/${csrepId}`,
                    "_blank",
                    "noopener",
                  )
                }
              >
                <CSRepIcon />
                VIEW MATCH
              </button>
            ) : (
              <button
                className={clsx(
                  "csn:flex csn:h-full csn:w-1/2 csn:items-center csn:justify-center csn:gap-2 csn:border-0 csn:bg-[#14231d] csn:px-3 csn:font-bold csn:text-[#0df397] csn:brightness-100 csn:transition-all csn:duration-100",
                  csrepLoading
                    ? "csn:!cursor-default"
                    : "csn:cursor-pointer csn:hover:brightness-125",
                )}
                onClick={handleCSRepClick}
                disabled={csrepLoading}
              >
                <CSRepIcon />
                {csrepLoading ? "SENDING..." : "CSREP"}
              </button>
            )}
            {leetifyId ? (
              <button
                className="csn:bg-leetify csn:flex csn:h-full csn:w-1/2 csn:cursor-pointer csn:items-center csn:justify-center csn:gap-2 csn:border-0 csn:px-3 csn:font-bold csn:text-white csn:brightness-100 csn:transition-all csn:duration-100 csn:hover:brightness-125"
                onClick={() =>
                  window.open(
                    getLeetifyRedirectUrl(leetifyId, isOldDemo),
                    "_blank",
                    "noopener",
                  )
                }
              >
                {isOldDemo ? <WarningIcon /> : <LeetifyIcon />}
                VIEW MATCH
              </button>
            ) : (
              <button
                className={clsx(
                  "csn:bg-leetify csn:flex csn:h-full csn:w-1/2 csn:items-center csn:justify-center csn:gap-2 csn:border-0 csn:px-3 csn:font-bold csn:text-white csn:brightness-100 csn:transition-all csn:duration-100",
                  loading
                    ? "csn:!cursor-default"
                    : "csn:cursor-pointer csn:hover:brightness-125",
                )}
                onClick={() => handleClick()}
                disabled={loading}
              >
                {loading ? (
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
                ) : (
                  <LeetifyIcon />
                )}
                {loading
                  ? loadingStep === "auth"
                    ? "AUTH..."
                    : loadingStep === "demo"
                      ? "DEMO..."
                      : "UPLOADING..."
                  : "LEETIFY"}
              </button>
            )}
          </div>
        </>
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
        <FaceitToast>
          <div className="csn:px-1.5 csn:py-2 csn:text-left csn:font-bold">
            <h2 className="csn:m-0 csn:pb-2">Match is processing on Leetify</h2>
            <p className="csn:m-0">This usually takes 2 to 15 minutes.</p>
          </div>
          <button
            className="csn:w-8 csn:rounded-sm csn:border-0 csn:bg-transparent csn:p-1 csn:text-white/60 csn:transition-colors csn:hover:bg-[#484848]/80"
            onClick={() => setShowToast(false)}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              height="24"
              width="24"
            >
              <path
                d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12 19 6.41z"
                fill="currentColor"
              />
            </svg>
          </button>
        </FaceitToast>
      )}

      {automaticallyUpload && (
        <FaceitToast>
          <div className="csn:px-1.5 csn:py-2 csn:text-left">
            <h2 className="csn:m-0 csn:pb-2">
              Match is being automatically uploaded to Leetify
            </h2>
            <p className="csn:m-0">
              Please wait until you are redirected back.
            </p>
          </div>
        </FaceitToast>
      )}

      <Captcha />
      <CSRepCaptcha />
    </>
  );
}

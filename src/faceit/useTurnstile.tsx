import { retry } from "../helpers";

import React, { useCallback, useMemo, useRef } from "react";

interface TurnstileCaptcha {
  component: React.ComponentType;
  getToken(): Promise<string>;
}

const LOG = "[FACEIT to Leetify]";
const SITE_KEY = /0x4[A-Za-z0-9_-]{15,40}/g;

function withTimeout<T>(promise: Promise<T>, ms: number, message: string) {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

// FACEIT no longer ships the site key in the scripts the page loads, but the
// match page HTML still carries it. Check a rendered widget first.
function findSiteKeyInPage(): string | null {
  const widget = document.querySelector("#cf-turnstile");
  const fromAttribute = (
    widget?.closest("[data-sitekey]") ??
    document.querySelector("[data-sitekey]")
  )?.getAttribute("data-sitekey");
  if (fromAttribute) {
    console.log(LOG, "Turnstile site key from data-sitekey");
    return fromAttribute;
  }

  for (const iframe of document.querySelectorAll<HTMLIFrameElement>(
    'iframe[src*="challenges.cloudflare.com"]',
  )) {
    const match = iframe.src.match(SITE_KEY);
    if (match) {
      console.log(LOG, "Turnstile site key from widget iframe");
      return match[0];
    }
  }

  // Anywhere in the page HTML, inline scripts included
  const inPage = document.documentElement.outerHTML.match(SITE_KEY);
  if (inPage) {
    console.log(LOG, "Turnstile site key from the page HTML");
    return inPage[0];
  }

  console.log(
    LOG,
    `No key in the page. FACEIT widget: ${widget ? widget.outerHTML.slice(0, 300) : "not found"}`,
  );
  return null;
}

// Fallback: search every FACEIT script the page has loaded, including chunks
// loaded after the first render, which never appear as <script> tags.
async function findSiteKeyInScripts(): Promise<string | null> {
  const urls = new Set<string>();
  document
    .querySelectorAll<HTMLScriptElement>("script[src]")
    .forEach((script) => urls.add(script.src));
  performance
    .getEntriesByType("resource")
    .forEach((entry) => urls.add(entry.name));

  const candidates = [...urls].filter(
    (url) =>
      /faceit/.test(new URL(url, location.href).hostname) &&
      /\.js(\?|$)/.test(url),
  );
  console.log(LOG, `Searching ${candidates.length} scripts for the site key`);

  const results = await Promise.all(
    candidates.map(async (url) => {
      try {
        const response = await fetch(url);
        if (!response.ok) return null;
        const text = await response.text();
        const keys = [...text.matchAll(SITE_KEY)];
        if (!keys.length) return null;

        // Several keys can live in one bundle: prefer the one closest to the
        // demo download action.
        const action = text.indexOf("downloadDemos");
        const best =
          action < 0
            ? keys[0]
            : keys.reduce((a, b) =>
                Math.abs(b.index! - action) < Math.abs(a.index! - action)
                  ? b
                  : a,
              );
        return { url, key: best[0], nearAction: action >= 0 };
      } catch {
        return null;
      }
    }),
  );

  const found = results.filter(Boolean) as {
    url: string;
    key: string;
    nearAction: boolean;
  }[];
  const best = found.find((result) => result.nearAction) ?? found[0];
  if (best) {
    console.log(LOG, "Turnstile site key found in", best.url);
    return best.key;
  }
  return null;
}

// Load Turnstile ourselves if the page has not, and give it up to 10 s.
async function ensureTurnstileLoaded() {
  if (window.turnstile) return;
  const src = "https://challenges.cloudflare.com/turnstile/v0/api.js";
  if (!document.querySelector(`script[src^="${src}"]`)) {
    console.log(LOG, "Turnstile is not on the page, loading it");
    const script = document.createElement("script");
    script.src = `${src}?render=explicit`;
    script.async = true;
    document.head.appendChild(script);
  }
  await retry(
    () => {
      if (!window.turnstile) {
        throw new Error("Could not load Turnstile from Cloudflare");
      }
    },
    100,
    100,
  );
}

export default function useTurnstile(id: string): TurnstileCaptcha {
  const widgetId = `faceit-to-leetify__turnstile__${id}`;
  const siteKeyRef = useRef<string>();
  const renderedWidgetRef = useRef<string>();

  const getToken = useCallback(async () => {
    if (!siteKeyRef.current) {
      siteKeyRef.current =
        findSiteKeyInPage() ?? (await findSiteKeyInScripts()) ?? undefined;
    }
    const siteKey = siteKeyRef.current;
    if (!siteKey) {
      throw new Error(
        "Could not find FACEIT's captcha site key. FACEIT probably changed its website.",
      );
    }

    console.log(LOG, `Using site key ${siteKey.slice(0, 12)}...`);
    await ensureTurnstileLoaded();

    // Turnstile rejects a render into a container that already holds a widget
    if (renderedWidgetRef.current !== undefined) {
      window.turnstile!.remove(renderedWidgetRef.current);
      renderedWidgetRef.current = undefined;
    }

    return withTimeout(
      new Promise<string>((resolve, reject) => {
        renderedWidgetRef.current = window.turnstile!.render(`#${widgetId}`, {
          sitekey: siteKey,
          action: "matchroomFinished_downloadDemos",
          callback: (token) => {
            console.log(LOG, "Got Turnstile token");
            resolve(token);
          },
          "error-callback": () => {
            // Drop the cached key: it may be the wrong one
            siteKeyRef.current = undefined;
            reject(new Error("FACEIT's captcha returned an error. Try again."));
          },
          "timeout-callback": () =>
            reject(new Error("FACEIT's captcha timed out. Try again.")),
        });
      }),
      60_000,
      "FACEIT's captcha did not answer in 60 seconds. If a checkbox appeared under the button, tick it and try again.",
    );
  }, [widgetId]);

  const component = useCallback(() => <div id={widgetId} />, [widgetId]);

  return useMemo(
    () => ({
      component,
      getToken,
    }),
    [component, getToken],
  );
}

// Turnstile types

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

/* Available methods in the turnstile instance. */
interface Turnstile {
  /**
   * Method to explicit render a widget.
   * @param container -  Element ID or HTML node element.
   * @param params -  Optional. Render parameter options. See {@link https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/#configurations the docs} for more info about this options.
   * @returns The rendered widget ID.
   */
  render: (
    container?: string | HTMLElement,
    params?: RenderOptions,
  ) => string | undefined;

  /**
   * Method to render a widget when `execution` is set to `'execute'`. This method should be called after the `.render()` method. If `execution` is set to `'render'` this method has no effect.
   * @param container -  Element ID or HTML node element.
   * @param params -  Optional. Render parameter options. See {@link https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/#configurations the docs} for more info about this options.
   */
  execute: (container?: string | HTMLElement, params?: RenderOptions) => void;

  /**
   * Method to reset a widget.
   * @param id -  Optional. ID of the widget to reset, if not provided will target the last rendered widget.
   */
  reset: (id?: string) => void;

  /**
   * Method to remove a widget.
   * @param id -  Optional. ID of the widget to remove, if not provided will target the last rendered widget.
   */
  remove: (id?: string) => void;

  /**
   * Method to get the token of a widget.
   * @param id -  Optional. ID of the widget to get the token from, if not provided will target the last rendered widget.
   * @returns The token response.
   */
  getResponse: (id?: string) => string | undefined;

  /**
   * Check if a widget is expired.
   * @param id -  Optional. ID of the widget to check, if not provided will target the last rendered widget.
   * @returns `true` if the widget is expired, `false` otherwise.
   */
  isExpired: (id?: string) => boolean;
}

interface RenderOptions {
  /**
   * The sitekey of your widget. This sitekey is created upon the widget creation.
   */
  sitekey: string;

  /**
   * A customer value that can be used to differentiate widgets under the same sitekey in analytics and which is returned upon validation. This can only contain up to 32 alphanumeric characters including _ and -.
   * @default undefined
   */
  action?: string;

  /**
   * A customer payload that can be used to attach customer data to the challenge throughout its issuance and which is returned upon validation. This can only contain up to 255 alphanumeric characters including _ and -.
   * @default undefined
   */
  cData?: string;

  /**
   * Callback invoked upon success of the challenge. The callback is passed a token that can be validated.
   * @param token - Token response.
   */
  callback?: (token: string) => void;

  /**
   * Callback invoked when there is an error (e.g. network error or the challenge failed). Refer to [Client-side errors](https://developers.cloudflare.com/turnstile/reference/client-side-errors).
   */
  "error-callback"?: () => void;

  /**
   * Execution controls when to obtain the token of the widget and can be on `'render'` (default) or on `'execute'`. See {@link https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/#execution-modes the docs} for more info.
   */
  execution?: "render" | "execute";

  /**
   * Callback invoked when a challenge expires and does not reset the widget.
   */
  "expired-callback"?: () => void;

  /**
   * Callback invoked when the challenge presents an interactive challenge but was not solved within a given time.
   */
  "timeout-callback"?: () => void;

  /**
   * Callback invoked before the challenge enters interactive mode.
   */
  "before-interactive-callback"?: () => void;

  /**
   * Callback invoked when challenge has left interactive mode.
   */
  "after-interactive-callback"?: () => void;

  /**
   * Callback invoked when a given client/browser is not supported by Turnstile.
   */
  "unsupported-callback"?: () => void;

  /**
   * The widget theme. This can be forced to light or dark by setting the theme accordingly.
   *
   * @default `auto`
   */
  theme?: TurnstileTheme;

  /**
   * Language to display, must be either: `auto` (default) to use the language that the visitor has chosen, or an ISO 639-1 two-letter language code (e.g. `en`) or language and country code (e.g. `en-US`). Refer to the [list of supported languages](https://developers.cloudflare.com/turnstile/reference/supported-languages/) for more information.
   * @default `auto`
   */
  language?: "auto" | TurnstileLangCode | (string & Record<never, never>);

  /**
   * The tabindex of Turnstile’s iframe for accessibility purposes.
   * @default 0
   */
  tabindex?: number;

  /**
   * A boolean that controls if an input element with the response token is created.
   * @default true
   */
  "response-field"?: boolean;

  /**
   * Name of the input element.
   * @default `cf-turnstile-response`
   */
  "response-field-name"?: string;

  /**
   * The widget size. Can take the following values: `normal`, `compact`. The normal size is 300x65px, the compact size is 130x120px.
   * @default `normal`
   */
  size?: "normal" | "compact";

  /**
   * Controls whether the widget should automatically retry to obtain a token if it did not succeed. The default is `'auto'`, which will retry automatically. This can be set to `'never'` to disable retry upon failure.
   * @default `auto`
   */
  retry?: "auto" | "never";

  /**
   * When `retry` is set to `'auto'`, `retry-interval` controls the time between retry attempts in milliseconds. The value must be a positive integer less than `900000`. When `retry` is set to `'never'`, this parameter has no effect.
   * @default 8000
   */
  "retry-interval"?: number;

  /**
   * Automatically refreshes the token when it expires. Can take `'auto'`, `'manual'` or `'never'`.
   * @default `auto`
   */
  "refresh-expired"?: "auto" | "manual" | "never";

  /**
   * Appearance controls when the widget is visible. It can be `'always'` (default), `'execute'`, or `'interaction-only'`. See {@link https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/#appearance-modes the docs} for more info.
   */
  appearance?: "always" | "execute" | "interaction-only";
}

type TurnstileLangCode =
  | "ar"
  | "ar-EG"
  | "de"
  | "en"
  | "es"
  | "fa"
  | "fr"
  | "id"
  | "it"
  | "ja"
  | "ko"
  | "nl"
  | "pl"
  | "pt"
  | "pt-BR"
  | "ru"
  | "tlh"
  | "tr"
  | "uk"
  | "uk-ua"
  | "zh"
  | "zh-CN"
  | "zh-TW";

type TurnstileTheme = "light" | "dark" | "auto";

import {
  CSREP_MATCHES_STORAGE_KEY,
  CSRepMatch,
  PROCESSED_MATCHES_STORAGE_KEY,
  ProcessedMatch,
} from "./storage";

// https://github.com/leetify/leetify-gcpd-upload/blob/main/src/helpers/defer.ts
export function defer<T>() {
  let res: (v: T | PromiseLike<T>) => void;
  let rej: (err?: unknown) => void;

  const promise: Promise<T> & {
    resolve: (v: T | PromiseLike<T>) => void;
    reject: (err?: unknown) => void;
  } = new Promise<T>((resolve, reject) => {
    res = resolve;
    rej = reject;
  }) as any;

  promise["resolve"] = res!;
  promise["reject"] = rej!;

  return promise;
}

export async function getProcessedDemos() {
  const { [PROCESSED_MATCHES_STORAGE_KEY]: processedDemos } =
    (await chrome.storage.local.get(PROCESSED_MATCHES_STORAGE_KEY)) as {
      [PROCESSED_MATCHES_STORAGE_KEY]?: ProcessedMatch[];
    };

  return processedDemos ?? [];
}

export async function getCSRepMatches() {
  const { [CSREP_MATCHES_STORAGE_KEY]: csrepMatches } =
    (await chrome.storage.local.get(CSREP_MATCHES_STORAGE_KEY)) as {
      [CSREP_MATCHES_STORAGE_KEY]?: CSRepMatch[];
    };

  return csrepMatches ?? [];
}

// postMessage with reply
let lastRequestId = 0;

export async function sendMessage(message: any) {
  const requestId = ++lastRequestId;

  return new Promise<any>((resolve) => {
    function onMessage(event: MessageEvent) {
      if (
        event.data?.type === "fromExtension" &&
        event.data.requestId === requestId
      ) {
        window.removeEventListener("message", onMessage);
        resolve(event.data.payload);
      }
    }

    window.addEventListener("message", onMessage);
    window.postMessage({
      type: "fromPage",
      requestId,
      payload: message,
    });
  });
}

export async function retry<T>(
  func: () => T,
  retries = 5,
  delayMs = 1000,
): Promise<T> {
  let result: T;
  for (let i = 0; i < retries; i++) {
    try {
      result = func();
      break;
    } catch (error) {
      if (i === retries - 1) {
        throw error;
      } else {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  return result!;
}

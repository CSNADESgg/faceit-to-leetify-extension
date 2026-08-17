interface Action<Type, Payload> {
  type: Type;
  payload: Payload;
}

export enum ServiceWorkerMessageType {
  SEND_TO_LEETIFY = "SEND_TO_LEETIFY",
  SEND_TO_CSREP = "SEND_TO_CSREP",
  LEETIFY_AUTH_TOKEN = "LEETIFY_AUTH_TOKEN",
  GET_PROCESSED_DEMO = "GET_PROCESSED_DEMO",
  GET_CSREP_MATCH = "GET_CSREP_MATCH",
}

export type ServiceWorkerMessage =
  | Action<
      ServiceWorkerMessageType.SEND_TO_LEETIFY,
      { url: string; faceitId: string; isOldDemo: boolean }
    >
  | Action<
      ServiceWorkerMessageType.SEND_TO_CSREP,
      { url: string; faceitId: string }
    >
  | Action<ServiceWorkerMessageType.LEETIFY_AUTH_TOKEN, { authToken?: string }>
  | Action<
      ServiceWorkerMessageType.GET_PROCESSED_DEMO,
      { faceitId: string } | { leetifyId: string }
    >
  | Action<ServiceWorkerMessageType.GET_CSREP_MATCH, { faceitId: string }>;

export enum FaceitErrors {
  NOT_LOGGED_IN_TO_LEETIFY = "NOT_LOGGED_IN_TO_LEETIFY",
  LEETIFY_NO_MATCH_ID = "LEETIFY_NO_MATCH_ID ",
  CSREP_IMPORT_FAILED = "CSREP_IMPORT_FAILED",
}

export interface FaceitToLeetifyLoadEventPayload {
  autoUpload: boolean;
}

export const global = {
  autoUpload: false,
  automatic: false,
  // Set once the extension settings (autoUpload) have reached the page
  settingsLoaded: false,
};

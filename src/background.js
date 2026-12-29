import { createWebExt } from "./lib/webext.js";
import { handleExtensionMessage } from "./lib/cookie-reset.js";

const webext = createWebExt();
const runtime = globalThis.browser?.runtime ?? globalThis.chrome?.runtime;

runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Keep callback synchronous and return true so Chrome keeps the response channel open.
  (async () => handleExtensionMessage(webext, message, sender))()
    .then((response) => {
      sendResponse(response);
    })
    .catch((err) => {
      sendResponse({
        ok: false,
        code: "INTERNAL_ERROR",
        error: err?.message || String(err),
      });
    });

  return true;
});

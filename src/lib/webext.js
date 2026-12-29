/**
 * Thin cross-browser Promise adapter for Firefox (`browser.*`) and Chrome (`chrome.*`).
 */
export function createWebExt(root = globalThis) {
  const hasBrowser = Boolean(root?.browser?.runtime);
  const api = hasBrowser ? root.browser : root?.chrome;

  if (!api) {
    throw new Error("WebExtension API is not available in this context.");
  }

  function invokeCallback(fn, context, args) {
    return new Promise((resolve, reject) => {
      try {
        fn.call(context, ...args, (result) => {
          const lastError = api.runtime?.lastError;
          if (lastError) {
            reject(new Error(lastError.message || String(lastError)));
            return;
          }
          resolve(result);
        });
      } catch (err) {
        reject(err);
      }
    });
  }

  function callApi(namespace, methodName, ...args) {
    const target = api[namespace];
    const fn = target?.[methodName];
    if (typeof fn !== "function") {
      return Promise.reject(new Error(`API ${namespace}.${methodName} is unavailable.`));
    }

    if (hasBrowser) {
      try {
        return Promise.resolve(fn.apply(target, args));
      } catch (err) {
        return Promise.reject(err);
      }
    }

    return invokeCallback(fn, target, args);
  }

  return {
    get runtimeId() {
      return api.runtime?.id;
    },

    getAllCookies(details) {
      return callApi("cookies", "getAll", details);
    },

    removeCookie(details) {
      return callApi("cookies", "remove", details);
    },

    getAllCookieStores() {
      return callApi("cookies", "getAllCookieStores");
    },

    hasHostPermission(origins) {
      return callApi("permissions", "contains", { origins });
    },

    requestHostPermission(origins) {
      return callApi("permissions", "request", { origins });
    },

    queryTabs(queryInfo) {
      return callApi("tabs", "query", queryInfo);
    },

    reloadTab(tabId) {
      return callApi("tabs", "reload", tabId);
    },

    createTab(createProperties) {
      return callApi("tabs", "create", createProperties);
    },

    sendMessage(message) {
      return callApi("runtime", "sendMessage", message);
    },

    getMessage(key, fallback) {
      try {
        const localized = api.i18n?.getMessage?.(key);
        if (typeof localized === "string" && localized.length > 0) {
          return localized;
        }
      } catch {
        // Ignore and fall back to provided string or key.
      }
      return fallback ?? key;
    },
  };
}

export const TARGET_HOST = "sugang.snu.ac.kr";
export const TARGET_ORIGINS = ["*://sugang.snu.ac.kr/*"];
export const TARGET_COOKIE_NAME = "enter";
export const TARGET_COOKIE_PATH = "/";

export function isTargetUrl(urlString) {
  if (typeof urlString !== "string" || urlString.length === 0) {
    return false;
  }
  try {
    const parsed = new URL(urlString);
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.hostname === TARGET_HOST
    );
  } catch {
    return false;
  }
}

export function isExtensionSenderUrl(urlString) {
  if (typeof urlString !== "string" || urlString.length === 0) {
    return false;
  }
  return (
    urlString.startsWith("chrome-extension://") ||
    urlString.startsWith("moz-extension://")
  );
}

export function matchesTargetCookie(cookie) {
  if (!cookie || typeof cookie !== "object") {
    return false;
  }
  const domain =
    typeof cookie.domain === "string" ? cookie.domain.toLowerCase() : "";
  return (
    cookie.name === TARGET_COOKIE_NAME &&
    (domain === TARGET_HOST || domain === `.${TARGET_HOST}`) &&
    cookie.path === TARGET_COOKIE_PATH
  );
}

export function buildCookieRemovalUrl(cookie, forceScheme) {
  const scheme = forceScheme ?? (cookie?.secure ? "https://" : "http://");
  const host = String(cookie?.domain || TARGET_HOST).replace(/^\./, "");
  const rawPath = String(cookie?.path || TARGET_COOKIE_PATH);
  const path = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
  return `${scheme}${host}${path}`;
}

export async function resolveCookieStoreId(webext, tab) {
  if (typeof tab?.cookieStoreId === "string" && tab.cookieStoreId.length > 0) {
    return tab.cookieStoreId;
  }
  if (typeof tab?.id === "number") {
    try {
      const stores = await webext.getAllCookieStores();
      if (Array.isArray(stores)) {
        const matched = stores.find(
          (store) => Array.isArray(store?.tabIds) && store.tabIds.includes(tab.id)
        );
        if (matched?.id) {
          return matched.id;
        }
      }
    } catch {
      // Fall through to default cookie store when store enumeration is unavailable.
    }
  }
  return undefined;
}

export async function getMatchingEnterCookies(webext, storeId) {
  const baseQuery = {
    name: TARGET_COOKIE_NAME,
    domain: TARGET_HOST,
    ...(storeId ? { storeId } : {}),
  };

  let cookies;
  try {
    cookies = await webext.getAllCookies({
      ...baseQuery,
      partitionKey: {},
    });
  } catch {
    // Fallback for browsers that reject empty partitionKey wildcards.
    cookies = await webext.getAllCookies(baseQuery);
  }

  return Array.isArray(cookies) ? cookies.filter(matchesTargetCookie) : [];
}

export async function getEnterCookieStatus(webext, tab) {
  const allowed = await webext.hasHostPermission(TARGET_ORIGINS);
  if (!allowed) {
    return {
      ok: false,
      code: "PERMISSION_DENIED",
      error: "Host permission for sugang.snu.ac.kr is required.",
    };
  }

  const storeId = await resolveCookieStoreId(webext, tab);
  const matched = await getMatchingEnterCookies(webext, storeId);

  return {
    ok: true,
    exists: matched.length > 0,
    count: matched.length,
  };
}

export async function resetEnterCookie(webext, tab) {
  const allowed = await webext.hasHostPermission(TARGET_ORIGINS);
  if (!allowed) {
    return {
      ok: false,
      code: "PERMISSION_DENIED",
      error: "Host permission for sugang.snu.ac.kr is required.",
    };
  }

  const storeId = await resolveCookieStoreId(webext, tab);
  const matched = await getMatchingEnterCookies(webext, storeId);

  let removedCount = 0;

  for (const cookie of matched) {
    const details = {
      url: buildCookieRemovalUrl(cookie),
      name: cookie.name,
    };

    const effectiveStoreId = cookie.storeId ?? storeId;
    if (effectiveStoreId !== undefined) {
      details.storeId = effectiveStoreId;
    }
    if (cookie.partitionKey != null) {
      details.partitionKey = cookie.partitionKey;
    }

    let result = await webext.removeCookie(details);
    if (!result && !cookie.secure) {
      result = await webext.removeCookie({
        ...details,
        url: buildCookieRemovalUrl(cookie, "https://"),
      });
    }

    if (result) {
      removedCount += 1;
    }
  }

  const remaining = await getMatchingEnterCookies(webext, storeId);

  if (matched.length > 0 && removedCount === 0 && remaining.length > 0) {
    return {
      ok: false,
      code: "REMOVE_FAILED",
      removedCount: 0,
      remainingCount: remaining.length,
      error: "Could not remove enter cookie.",
    };
  }

  return {
    ok: true,
    removedCount,
    remainingCount: remaining.length,
    alreadyAbsent: matched.length === 0,
  };
}

export async function handleExtensionMessage(webext, message, sender) {
  if (!webext.runtimeId || sender?.id !== webext.runtimeId) {
    return {
      ok: false,
      code: "FORBIDDEN_ORIGIN",
      error: "Sender is not authorized.",
    };
  }

  const messageType = message?.type;
  if (
    messageType !== "RESET_ENTER_COOKIE" &&
    messageType !== "GET_ENTER_COOKIE_STATUS"
  ) {
    return {
      ok: false,
      code: "UNKNOWN_MESSAGE",
      error: "Unsupported message type.",
    };
  }

  let targetTab = null;

  if (sender.tab) {
    if (!isTargetUrl(sender.url || sender.tab.url)) {
      return {
        ok: false,
        code: "FORBIDDEN_ORIGIN",
        error: "Content script origin is not allowed.",
      };
    }
    targetTab = sender.tab;
  } else {
    if (!isExtensionSenderUrl(sender.url)) {
      return {
        ok: false,
        code: "FORBIDDEN_ORIGIN",
        error: "Message sender URL is not allowed.",
      };
    }

    const tabs = await webext.queryTabs({ active: true, currentWindow: true });
    if (Array.isArray(tabs)) {
      if (typeof message?.tabId === "number") {
        targetTab = tabs.find((tab) => tab?.id === message.tabId) ?? null;
      } else {
        targetTab = tabs[0] ?? null;
      }
    }

    if (!isTargetUrl(targetTab?.url)) {
      return {
        ok: false,
        code: "FORBIDDEN_ORIGIN",
        error: "Active tab is not sugang.snu.ac.kr.",
      };
    }
  }

  if (messageType === "GET_ENTER_COOKIE_STATUS") {
    return getEnterCookieStatus(webext, targetTab);
  }
  return resetEnterCookie(webext, targetTab);
}

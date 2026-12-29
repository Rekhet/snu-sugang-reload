import test from "node:test";
import assert from "node:assert/strict";

import {
  TARGET_HOST,
  TARGET_ORIGINS,
  TARGET_COOKIE_NAME,
  TARGET_COOKIE_PATH,
  isTargetUrl,
  matchesTargetCookie,
  buildCookieRemovalUrl,
  resolveCookieStoreId,
  getMatchingEnterCookies,
  getEnterCookieStatus,
  resetEnterCookie,
  handleExtensionMessage,
} from "../src/lib/cookie-reset.js";
import { createWebExt } from "../src/lib/webext.js";

function createMockWebExt(overrides = {}) {
  const calls = {
    getAllCookies: [],
    removeCookie: [],
    getAllCookieStores: 0,
    hasHostPermission: [],
    queryTabs: [],
  };

  const mock = {
    runtimeId: "ext-test-id",
    calls,
    async hasHostPermission(origins) {
      calls.hasHostPermission.push(origins);
      return true;
    },
    async getAllCookieStores() {
      calls.getAllCookieStores += 1;
      return [{ id: "0", tabIds: [101] }];
    },
    async getAllCookies(details) {
      calls.getAllCookies.push(details);
      return [];
    },
    async removeCookie(details) {
      calls.removeCookie.push(details);
      return { url: details.url, name: details.name, storeId: details.storeId ?? "0" };
    },
    async queryTabs(queryInfo) {
      calls.queryTabs.push(queryInfo);
      return [{ id: 101, url: "https://sugang.snu.ac.kr/snu/cc/main.action" }];
    },
    ...overrides,
  };

  return mock;
}

test("isTargetUrl strictly allows only http/https sugang.snu.ac.kr", () => {
  assert.equal(isTargetUrl("https://sugang.snu.ac.kr/"), true);
  assert.equal(isTargetUrl("http://sugang.snu.ac.kr/snu/cc/main.action"), true);
  assert.equal(isTargetUrl("HTTPS://SUGANG.SNU.AC.KR/test?a=1"), true);

  assert.equal(isTargetUrl("https://my.snu.ac.kr/"), false);
  assert.equal(isTargetUrl("https://snu.ac.kr/"), false);
  assert.equal(isTargetUrl("https://sub.sugang.snu.ac.kr/"), false);
  assert.equal(isTargetUrl("https://sugang.snu.ac.kr.evil.com/"), false);
  assert.equal(isTargetUrl("chrome://extensions"), false);
  assert.equal(isTargetUrl("moz-extension://abc/popup.html"), false);
  assert.equal(isTargetUrl(""), false);
  assert.equal(isTargetUrl(null), false);
});

test("matchesTargetCookie matches only enter cookie on sugang.snu.ac.kr path /", () => {
  assert.equal(
    matchesTargetCookie({ name: "enter", domain: "sugang.snu.ac.kr", path: "/" }),
    true
  );
  assert.equal(
    matchesTargetCookie({ name: "enter", domain: ".sugang.snu.ac.kr", path: "/" }),
    true
  );
  assert.equal(
    matchesTargetCookie({ name: "enter", domain: "SUGANG.SNU.AC.KR", path: "/" }),
    true
  );

  // Must reject parent domain and other cookies
  assert.equal(
    matchesTargetCookie({ name: "enter", domain: ".snu.ac.kr", path: "/" }),
    false
  );
  assert.equal(
    matchesTargetCookie({ name: "enter", domain: "snu.ac.kr", path: "/" }),
    false
  );
  assert.equal(
    matchesTargetCookie({ name: "enter", domain: "sub.sugang.snu.ac.kr", path: "/" }),
    false
  );
  assert.equal(
    matchesTargetCookie({ name: "JSESSIONID", domain: "sugang.snu.ac.kr", path: "/" }),
    false
  );
  assert.equal(
    matchesTargetCookie({ name: "enter", domain: "sugang.snu.ac.kr", path: "/snu" }),
    false
  );
});

test("buildCookieRemovalUrl constructs scheme, stripped host, and path accurately", () => {
  assert.equal(
    buildCookieRemovalUrl({ domain: "sugang.snu.ac.kr", path: "/", secure: false }),
    "http://sugang.snu.ac.kr/"
  );
  assert.equal(
    buildCookieRemovalUrl({ domain: ".sugang.snu.ac.kr", path: "/", secure: true }),
    "https://sugang.snu.ac.kr/"
  );
  assert.equal(
    buildCookieRemovalUrl({ domain: "sugang.snu.ac.kr", path: "/", secure: false }, "https://"),
    "https://sugang.snu.ac.kr/"
  );
  assert.equal(
    buildCookieRemovalUrl({ domain: "sugang.snu.ac.kr", path: "sub", secure: false }),
    "http://sugang.snu.ac.kr/sub"
  );
});

test("resolveCookieStoreId prefers Firefox tab.cookieStoreId and falls back to cookie stores", async () => {
  const webext = createMockWebExt({
    async getAllCookieStores() {
      return [
        { id: "0", tabIds: [1] },
        { id: "1", tabIds: [42] },
      ];
    },
  });

  assert.equal(
    await resolveCookieStoreId(webext, { id: 42, cookieStoreId: "firefox-container-3" }),
    "firefox-container-3"
  );
  assert.equal(await resolveCookieStoreId(webext, { id: 42 }), "1");
  assert.equal(await resolveCookieStoreId(webext, { id: 999 }), undefined);

  const throwingWebExt = createMockWebExt({
    async getAllCookieStores() {
      throw new Error("stores unavailable");
    },
  });
  assert.equal(await resolveCookieStoreId(throwingWebExt, { id: 42 }), undefined);
});

test("getMatchingEnterCookies retries without partitionKey on rejection and filters parent domains", async () => {
  const calls = [];
  const webext = createMockWebExt({
    async getAllCookies(details) {
      calls.push(details);
      if ("partitionKey" in details) {
        throw new Error("partitionKey unsupported");
      }
      return [
        { name: "enter", domain: "sugang.snu.ac.kr", path: "/", secure: false, httpOnly: true },
        { name: "enter", domain: ".snu.ac.kr", path: "/", secure: false },
        { name: "JSESSIONID", domain: "sugang.snu.ac.kr", path: "/", secure: true },
      ];
    },
  });

  const matched = await getMatchingEnterCookies(webext, "0");
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].partitionKey, {});
  assert.equal("partitionKey" in calls[1], false);
  assert.equal(matched.length, 1);
  assert.equal(matched[0].domain, "sugang.snu.ac.kr");
  assert.equal(matched[0].name, TARGET_COOKIE_NAME);
  assert.equal(matched[0].path, TARGET_COOKIE_PATH);
});

test("getEnterCookieStatus reports presence or permission denial", async () => {
  const denied = createMockWebExt({ async hasHostPermission() { return false; } });
  const deniedRes = await getEnterCookieStatus(denied, { id: 101 });
  assert.equal(deniedRes.ok, false);
  assert.equal(deniedRes.code, "PERMISSION_DENIED");

  const present = createMockWebExt({
    async getAllCookies() {
      return [
        { name: "enter", domain: "sugang.snu.ac.kr", path: "/", secure: false },
        { name: "enter", domain: ".snu.ac.kr", path: "/", secure: false },
      ];
    },
  });
  const presentRes = await getEnterCookieStatus(present, { id: 101 });
  assert.deepEqual(presentRes, { ok: true, exists: true, count: 1 });
  assert.deepEqual(present.calls.hasHostPermission[0], TARGET_ORIGINS);
});

test("resetEnterCookie removes HttpOnly non-secure and partitioned cookies safely", async () => {
  let state = [
    {
      name: "enter",
      domain: "sugang.snu.ac.kr",
      path: "/",
      secure: false,
      httpOnly: true,
      storeId: "firefox-container-2",
      partitionKey: { topLevelSite: "https://sugang.snu.ac.kr" },
    },
    {
      name: "enter",
      domain: ".snu.ac.kr",
      path: "/",
      secure: false,
      storeId: "firefox-container-2",
    },
  ];
  const webext = createMockWebExt({
    async getAllCookies() {
      return state;
    },
    async removeCookie(details) {
      webext.calls.removeCookie.push(details);
      state = state.filter((c) => c.domain !== "sugang.snu.ac.kr");
      return { url: details.url, name: details.name, storeId: details.storeId };
    },
  });

  const res = await resetEnterCookie(webext, { id: 101, cookieStoreId: "firefox-container-2" });
  assert.deepEqual(res, {
    ok: true,
    removedCount: 1,
    remainingCount: 0,
    alreadyAbsent: false,
  });
  assert.equal(webext.calls.removeCookie.length, 1);
  assert.deepEqual(webext.calls.removeCookie[0], {
    url: "http://sugang.snu.ac.kr/",
    name: "enter",
    storeId: "firefox-container-2",
    partitionKey: { topLevelSite: "https://sugang.snu.ac.kr" },
  });
  // Parent .snu.ac.kr cookie must stay untouched.
  assert.equal(state.length, 1);
  assert.equal(state[0].domain, ".snu.ac.kr");
});

test("resetEnterCookie retries https scheme when http remove returns null for secure=false", async () => {
  let state = [{ name: "enter", domain: "sugang.snu.ac.kr", path: "/", secure: false }];
  const removedUrls = [];
  const webext = createMockWebExt({
    async getAllCookies() {
      return state;
    },
    async removeCookie(details) {
      removedUrls.push(details.url);
      if (details.url.startsWith("https://")) {
        state = [];
        return { url: details.url, name: details.name };
      }
      return null;
    },
  });

  const res = await resetEnterCookie(webext, { id: 101 });
  assert.deepEqual(removedUrls, ["http://sugang.snu.ac.kr/", "https://sugang.snu.ac.kr/"]);
  assert.deepEqual(res, {
    ok: true,
    removedCount: 1,
    remainingCount: 0,
    alreadyAbsent: false,
  });
});

test("resetEnterCookie handles secure=true, already absent, and persistent removal failure", async () => {
  // secure: true uses https:// directly
  let secState = [{ name: "enter", domain: "sugang.snu.ac.kr", path: "/", secure: true }];
  const secRemoved = [];
  const secWebExt = createMockWebExt({
    async getAllCookies() {
      return secState;
    },
    async removeCookie(details) {
      secRemoved.push(details.url);
      secState = [];
      return { url: details.url, name: details.name };
    },
  });
  const secRes = await resetEnterCookie(secWebExt, { id: 101 });
  assert.deepEqual(secRemoved, ["https://sugang.snu.ac.kr/"]);
  assert.equal(secRes.ok, true);
  assert.equal(secRes.removedCount, 1);

  // already absent
  const absentRes = await resetEnterCookie(createMockWebExt(), { id: 101 });
  assert.deepEqual(absentRes, {
    ok: true,
    removedCount: 0,
    remainingCount: 0,
    alreadyAbsent: true,
  });

  // persistent removal failure
  const stuckCookie = [{ name: "enter", domain: "sugang.snu.ac.kr", path: "/", secure: false }];
  const failWebExt = createMockWebExt({
    async getAllCookies() {
      return stuckCookie;
    },
    async removeCookie() {
      return null;
    },
  });
  const failRes = await resetEnterCookie(failWebExt, { id: 101 });
  assert.equal(failRes.ok, false);
  assert.equal(failRes.code, "REMOVE_FAILED");
  assert.equal(failRes.remainingCount, 1);
});

test("handleExtensionMessage validates sender identity, message type, and origin", async () => {
  const webext = createMockWebExt({
    async getAllCookies() {
      return [{ name: "enter", domain: "sugang.snu.ac.kr", path: "/", secure: false }];
    },
  });

  // Wrong sender.id
  assert.equal(
    (await handleExtensionMessage(webext, { type: "RESET_ENTER_COOKIE" }, { id: "other" })).code,
    "FORBIDDEN_ORIGIN"
  );

  // Undefined runtimeId must fail closed
  const noId = createMockWebExt({ runtimeId: undefined });
  assert.equal(
    (await handleExtensionMessage(noId, { type: "RESET_ENTER_COOKIE" }, { id: undefined })).code,
    "FORBIDDEN_ORIGIN"
  );

  // Unknown message type
  assert.equal(
    (await handleExtensionMessage(webext, { type: "OTHER" }, { id: "ext-test-id" })).code,
    "UNKNOWN_MESSAGE"
  );

  // Content script on allowed origin succeeds
  const csOk = await handleExtensionMessage(
    webext,
    { type: "RESET_ENTER_COOKIE" },
    {
      id: "ext-test-id",
      url: "https://sugang.snu.ac.kr/snu/cc/main.action",
      tab: { id: 101, url: "https://sugang.snu.ac.kr/snu/cc/main.action" },
    }
  );
  assert.equal(csOk.ok, true);
  assert.equal(csOk.removedCount, 1);

  // Content script on disallowed origin fails
  const csBad = await handleExtensionMessage(
    webext,
    { type: "RESET_ENTER_COOKIE" },
    {
      id: "ext-test-id",
      url: "https://my.snu.ac.kr/",
      tab: { id: 102, url: "https://my.snu.ac.kr/" },
    }
  );
  assert.equal(csBad.code, "FORBIDDEN_ORIGIN");

  // Popup sender (chrome-extension:// and moz-extension://) works for active target tab
  const popupChrome = await handleExtensionMessage(
    webext,
    { type: "GET_ENTER_COOKIE_STATUS", tabId: 101 },
    { id: "ext-test-id", url: "chrome-extension://abcdef/popup.html" }
  );
  assert.deepEqual(popupChrome, { ok: true, exists: true, count: 1 });

  const popupFirefox = await handleExtensionMessage(
    webext,
    { type: "GET_ENTER_COOKIE_STATUS" },
    { id: "ext-test-id", url: "moz-extension://1234/popup.html" }
  );
  assert.deepEqual(popupFirefox, { ok: true, exists: true, count: 1 });

  // Non-extension sender without tab is rejected
  const nonExt = await handleExtensionMessage(
    webext,
    { type: "GET_ENTER_COOKIE_STATUS" },
    { id: "ext-test-id", url: `https://${TARGET_HOST}/` }
  );
  assert.equal(nonExt.code, "FORBIDDEN_ORIGIN");

  // Popup when active tab is not sugang.snu.ac.kr is rejected
  const otherTabWebExt = createMockWebExt({
    async queryTabs() {
      return [{ id: 202, url: "https://example.com/" }];
    },
  });
  const popupOther = await handleExtensionMessage(
    otherTabWebExt,
    { type: "RESET_ENTER_COOKIE" },
    { id: "ext-test-id", url: "chrome-extension://abcdef/popup.html" }
  );
  assert.equal(popupOther.code, "FORBIDDEN_ORIGIN");
});

test("createWebExt supports Firefox Promise API and Chrome callback API + lastError", async () => {
  // Firefox browser.* Promise mock
  const fx = createWebExt({
    browser: {
      runtime: { id: "fx-id", sendMessage: async (msg) => ({ echo: msg }) },
      cookies: {
        getAll: async (details) => [{ name: details.name }],
        remove: async (details) => details,
        getAllCookieStores: async () => [],
      },
      permissions: {
        contains: async () => true,
        request: async () => true,
      },
      tabs: {
        query: async () => [],
        reload: async () => undefined,
        create: async () => ({ id: 1 }),
      },
      i18n: {
        getMessage: (k) => (k === "hello" ? "안녕" : ""),
      },
    },
  });

  assert.equal(fx.runtimeId, "fx-id");
  assert.deepEqual(await fx.getAllCookies({ name: "enter" }), [{ name: "enter" }]);
  assert.equal(fx.getMessage("hello", "fallback"), "안녕");
  assert.equal(fx.getMessage("missing", "fallback"), "fallback");

  // Chrome chrome.* callback mock with lastError handling
  const chromeRuntime = { id: "ch-id", lastError: null };
  const ch = createWebExt({
    chrome: {
      runtime: chromeRuntime,
      cookies: {
        getAll: (details, cb) => cb([{ name: details.name }]),
        remove: (_details, cb) => {
          chromeRuntime.lastError = { message: "boom" };
          cb(undefined);
          chromeRuntime.lastError = null;
        },
      },
      i18n: {
        getMessage: () => "",
      },
    },
  });

  assert.equal(ch.runtimeId, "ch-id");
  assert.deepEqual(await ch.getAllCookies({ name: "enter" }), [{ name: "enter" }]);
  await assert.rejects(() => ch.removeCookie({ url: "http://sugang.snu.ac.kr/", name: "enter" }), /boom/);
  assert.equal(ch.getMessage("absent", "default"), "default");
});

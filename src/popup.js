import { createWebExt } from "./lib/webext.js";
import { TARGET_ORIGINS, isTargetUrl } from "./lib/cookie-reset.js";

const webext = createWebExt();
const TARGET_SITE_URL = "https://sugang.snu.ac.kr/";

const el = {
  title: document.getElementById("title"),
  subtitle: document.getElementById("subtitle"),
  permissionSection: document.getElementById("permission-section"),
  permissionTitle: document.getElementById("permission-title"),
  permissionDesc: document.getElementById("permission-desc"),
  grantBtn: document.getElementById("grant-btn"),
  targetSection: document.getElementById("target-section"),
  statusDot: document.getElementById("status-dot"),
  statusText: document.getElementById("status-text"),
  resetBtn: document.getElementById("reset-btn"),
  otherSection: document.getElementById("other-section"),
  otherDesc: document.getElementById("other-desc"),
  openSiteBtn: document.getElementById("open-site-btn"),
  feedback: document.getElementById("feedback"),
  footerNote: document.getElementById("footer-note"),
};

let activeTab = null;
let isBusy = false;

function localizeStaticText() {
  const titleText = webext.getMessage("extName", "SNU Sugang Reload");
  document.title = titleText;
  el.title.textContent = titleText;
  el.subtitle.textContent = webext.getMessage("popupSubtitle", "sugang.snu.ac.kr");
  el.permissionTitle.textContent = webext.getMessage(
    "popupPermissionTitle",
    "사이트 권한이 필요합니다"
  );
  el.permissionDesc.textContent = webext.getMessage(
    "popupPermissionDesc",
    "sugang.snu.ac.kr에서 확장을 사용하려면 사이트 접근 권한을 허용해 주세요."
  );
  el.grantBtn.textContent = webext.getMessage("popupGrantPermission", "권한 허용");
  el.resetBtn.textContent = webext.getMessage("popupReloadButton", "새로고침");
  el.otherDesc.textContent = webext.getMessage(
    "popupNotTarget",
    "현재 탭은 sugang.snu.ac.kr이 아닙니다."
  );
  el.openSiteBtn.textContent = webext.getMessage(
    "popupOpenSite",
    "sugang.snu.ac.kr 열기"
  );
  el.footerNote.textContent = webext.getMessage(
    "popupFooterNote",
    "이 확장은 어떤 데이터도 외부로 수집하거나 전송하지 않습니다."
  );
}

function showFeedback(text, kind) {
  el.feedback.textContent = text;
  el.feedback.classList.remove("hidden", "ok", "error");
  el.feedback.classList.add(kind);
}

function clearFeedback() {
  el.feedback.textContent = "";
  el.feedback.classList.add("hidden");
  el.feedback.classList.remove("ok", "error");
}

function setStatusBadge(kind, text) {
  el.statusDot.className = `dot ${kind}`;
  el.statusText.textContent = text;
}

function hideAllSections() {
  el.permissionSection.classList.add("hidden");
  el.targetSection.classList.add("hidden");
  el.otherSection.classList.add("hidden");
}

async function init() {
  clearFeedback();
  hideAllSections();

  let hasPermission = false;
  try {
    hasPermission = Boolean(await webext.hasHostPermission(TARGET_ORIGINS));
  } catch {
    hasPermission = false;
  }

  if (!hasPermission) {
    el.permissionSection.classList.remove("hidden");
    return;
  }

  let tabs = [];
  try {
    tabs = await webext.queryTabs({ active: true, currentWindow: true });
  } catch {
    tabs = [];
  }

  activeTab = Array.isArray(tabs) ? tabs[0] ?? null : null;

  if (!isTargetUrl(activeTab?.url)) {
    el.otherSection.classList.remove("hidden");
    return;
  }

  el.targetSection.classList.remove("hidden");
  setStatusBadge(
    "absent",
    webext.getMessage("statusReady", "sugang.snu.ac.kr에서 사용 가능")
  );
}

el.grantBtn.addEventListener("click", async () => {
  clearFeedback();
  el.grantBtn.disabled = true;
  try {
    // Must stay directly inside user click handler for Firefox user-gesture policy.
    const granted = await webext.requestHostPermission(TARGET_ORIGINS);
    if (granted) {
      await init();
    } else {
      showFeedback(
        webext.getMessage("errPermissionGrantFailed", "권한이 허용되지 않았습니다."),
        "error"
      );
    }
  } catch {
    showFeedback(
      webext.getMessage("errPermissionGrantFailed", "권한이 허용되지 않았습니다."),
      "error"
    );
  } finally {
    el.grantBtn.disabled = false;
  }
});

el.resetBtn.addEventListener("click", async () => {
  if (isBusy || !activeTab?.id) {
    return;
  }
  isBusy = true;
  clearFeedback();
  el.resetBtn.disabled = true;
  el.resetBtn.textContent = webext.getMessage("fabBusy", "새로고침 중...");

  try {
    const response = await webext.sendMessage({
      type: "RESET_ENTER_COOKIE",
      tabId: activeTab.id,
    });
    if (response?.ok) {
      const msg = webext.getMessage("statusReloading", "새로고침 중...");
      showFeedback(msg, "ok");
      await webext.reloadTab(activeTab.id);
      setTimeout(() => {
        window.close();
      }, 350);
      return;
    }

    if (response?.code === "PERMISSION_DENIED") {
      hideAllSections();
      el.permissionSection.classList.remove("hidden");
    } else {
      const errMsg =
        response?.code === "REMOVE_FAILED"
          ? webext.getMessage(
              "errReloadFailed",
              "새로고침에 실패했습니다. 다시 시도해 주세요."
            )
          : webext.getMessage(
              "errGeneric",
              "오류가 발생했습니다. 잠시 후 다시 시도해 주세요."
            );
      showFeedback(errMsg, "error");
    }
  } catch {
    showFeedback(
      webext.getMessage("errGeneric", "오류가 발생했습니다. 잠시 후 다시 시도해 주세요."),
      "error"
    );
  } finally {
    isBusy = false;
    el.resetBtn.disabled = false;
    el.resetBtn.textContent = webext.getMessage("popupReloadButton", "새로고침");
  }
});

el.openSiteBtn.addEventListener("click", async () => {
  try {
    await webext.createTab({ url: TARGET_SITE_URL });
    window.close();
  } catch {
    showFeedback(
      webext.getMessage("errGeneric", "오류가 발생했습니다. 잠시 후 다시 시도해 주세요."),
      "error"
    );
  }
});

localizeStaticText();
init();

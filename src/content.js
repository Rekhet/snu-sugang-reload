(() => {
  "use strict";

  const HOST_ID = "snu-sugang-reload-host";
  if (document.getElementById(HOST_ID)) {
    return;
  }

  const hasBrowser = Boolean(globalThis.browser?.runtime);
  const api = hasBrowser ? globalThis.browser : globalThis.chrome;
  if (!api?.runtime) {
    return;
  }

  const SVG_NS = "http://www.w3.org/2000/svg";

  function getMessage(key, fallback) {
    try {
      const value = api.i18n?.getMessage?.(key);
      if (typeof value === "string" && value.length > 0) {
        return value;
      }
    } catch {
      // Fall back to default copy.
    }
    return fallback;
  }

  function sendRuntimeMessage(message) {
    if (hasBrowser) {
      return Promise.resolve(api.runtime.sendMessage(message));
    }
    return new Promise((resolve, reject) => {
      try {
        api.runtime.sendMessage(message, (response) => {
          const lastError = api.runtime?.lastError;
          if (lastError) {
            reject(new Error(lastError.message || String(lastError)));
            return;
          }
          resolve(response);
        });
      } catch (err) {
        reject(err);
      }
    });
  }

  function createResetIconSvg() {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "26");
    svg.setAttribute("height", "26");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2.3");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    const pathArc = document.createElementNS(SVG_NS, "path");
    pathArc.setAttribute("d", "M21 12a9 9 0 1 1-3-6.7L21 8");
    const pathHead = document.createElementNS(SVG_NS, "path");
    pathHead.setAttribute("d", "M21 3v5h-5");

    svg.appendChild(pathArc);
    svg.appendChild(pathHead);
    return svg;
  }

  const host = document.createElement("div");
  host.id = HOST_ID;
  host.style.cssText =
    "all: initial; position: fixed; right: 20px; bottom: 20px; z-index: 2147483647; display: block;";

  const shadow = host.attachShadow({ mode: "open" });

  const style = document.createElement("style");
  style.textContent = `
    :host {
      all: initial;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif;
    }

    .container {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 10px;
    }

    .toast {
      max-width: 280px;
      padding: 8px 12px;
      border-radius: 8px;
      font-size: 12px;
      line-height: 1.4;
      color: #ffffff;
      background: #0f2c59;
      box-shadow: 0 6px 18px rgba(15, 44, 89, 0.28);
      opacity: 0;
      transform: translateY(4px);
      pointer-events: none;
      transition: opacity 0.16s ease, transform 0.16s ease;
    }

    .toast.visible {
      opacity: 1;
      transform: translateY(0);
    }

    .toast.error {
      background: #b42318;
      box-shadow: 0 6px 18px rgba(180, 35, 24, 0.28);
    }

    .reset-btn {
      width: 54px;
      height: 54px;
      padding: 0;
      border-radius: 50%;
      border: 1px solid rgba(255, 255, 255, 0.18);
      background: linear-gradient(180deg, #18427a 0%, #0d2547 100%);
      color: #ffffff;
      box-shadow: 0 8px 24px rgba(15, 44, 89, 0.34), 0 2px 6px rgba(0, 0, 0, 0.16);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: transform 0.15s ease, box-shadow 0.15s ease, background 0.15s ease, opacity 0.15s ease;
    }

    .reset-btn:hover:not(:disabled) {
      background: linear-gradient(180deg, #1f5296 0%, #11315e 100%);
      transform: translateY(-1px);
      box-shadow: 0 10px 28px rgba(15, 44, 89, 0.4), 0 3px 8px rgba(0, 0, 0, 0.18);
    }

    .reset-btn:active:not(:disabled) {
      transform: scale(0.96);
    }

    .reset-btn:focus-visible {
      outline: 2px solid #93c5fd;
      outline-offset: 2px;
    }

    .reset-btn:disabled {
      opacity: 0.8;
      cursor: wait;
    }

    @keyframes snu-reload-spin {
      to {
        transform: rotate(360deg);
      }
    }

    .reset-btn.busy svg {
      animation: snu-reload-spin 0.8s linear infinite;
    }

    @media (prefers-reduced-motion: reduce) {
      .reset-btn.busy svg {
        animation: none;
      }

      .reset-btn,
      .toast {
        transition: none;
      }
    }
  `;

  const container = document.createElement("div");
  container.className = "container";

  const toast = document.createElement("div");
  toast.className = "toast";
  toast.setAttribute("role", "status");
  toast.setAttribute("aria-live", "polite");

  const defaultLabel = getMessage("fabLabel", "Reload");
  const resetBtn = document.createElement("button");
  resetBtn.type = "button";
  resetBtn.className = "reset-btn";
  resetBtn.setAttribute("aria-label", defaultLabel);
  resetBtn.title = defaultLabel;
  resetBtn.appendChild(createResetIconSvg());

  container.appendChild(toast);
  container.appendChild(resetBtn);

  shadow.appendChild(style);
  shadow.appendChild(container);

  let isBusy = false;
  let toastTimer = null;

  function showToast(text, isError) {
    if (toastTimer !== null) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    toast.textContent = text;
    toast.classList.toggle("error", Boolean(isError));
    toast.classList.add("visible");

    if (isError) {
      toastTimer = setTimeout(() => {
        toast.classList.remove("visible");
        toastTimer = null;
      }, 4500);
    }
  }

  resetBtn.addEventListener("click", async () => {
    if (isBusy) {
      return;
    }
    isBusy = true;
    resetBtn.disabled = true;
    resetBtn.setAttribute("aria-busy", "true");
    resetBtn.classList.add("busy");
    const busyLabel = getMessage("fabBusy", "새로고침 중...");
    resetBtn.setAttribute("aria-label", busyLabel);
    resetBtn.title = busyLabel;

    try {
      const response = await sendRuntimeMessage({ type: "RESET_ENTER_COOKIE" });
      if (response?.ok) {
        const msg = getMessage("statusReloading", "새로고침 중...");
        showToast(msg, false);
        setTimeout(() => {
          window.location.reload();
        }, 150);
        return;
      }

      const errorText =
        response?.code === "PERMISSION_DENIED"
          ? getMessage(
              "errPermissionDenied",
              "사이트 권한이 필요합니다. 툴바 아이콘을 열어 권한을 허용해 주세요."
            )
          : response?.code === "REMOVE_FAILED"
          ? getMessage(
              "errReloadFailed",
              "새로고침에 실패했습니다. 다시 시도해 주세요."
            )
          : getMessage("errGeneric", "오류가 발생했습니다. 잠시 후 다시 시도해 주세요.");
      showToast(errorText, true);
    } catch {
      showToast(
        getMessage("errGeneric", "오류가 발생했습니다. 잠시 후 다시 시도해 주세요."),
        true
      );
    } finally {
      if (!toast.classList.contains("visible") || toast.classList.contains("error")) {
        isBusy = false;
        resetBtn.disabled = false;
        resetBtn.removeAttribute("aria-busy");
        resetBtn.classList.remove("busy");
        resetBtn.setAttribute("aria-label", defaultLabel);
        resetBtn.title = defaultLabel;
      }
    }
  });

  const mountTarget = document.documentElement || document.body;
  if (mountTarget) {
    mountTarget.appendChild(host);
  }
})();

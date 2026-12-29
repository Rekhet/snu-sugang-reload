#!/usr/bin/env node
/**
 * Capture 1280x800 Chrome Web Store / Firefox AMO screenshots on live sugang.snu.ac.kr
 * using headless Google Chrome + CDP (no Playwright dependency required), and convert
 * them to strict 24-bit RGB PNG (no alpha channel) via scripts/generate_store_assets.py.
 */

import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT_DIR = path.join(ROOT, "store-assets");
const TARGET_URL = "https://sugang.snu.ac.kr/";
const VIEWPORT_WIDTH = 1280;
const VIEWPORT_HEIGHT = 800;

function findChromeBinary() {
  for (const candidate of ["google-chrome", "chromium"]) {
    try {
      const resolved = execFileSync("which", [candidate], { encoding: "utf8" }).trim();
      if (resolved) {
        return resolved;
      }
    } catch {
      // Try next binary name.
    }
  }
  throw new Error("google-chrome or chromium binary is required.");
}

function waitForDevToolsWsUrl(proc, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    let stderrBuf = "";
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`Timed out waiting for Chrome DevTools URL.\nStderr:\n${stderrBuf}`));
    }, timeoutMs);

    const onData = (chunk) => {
      stderrBuf += chunk.toString("utf8");
      const match = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) {
        cleanup();
        resolve(match[1]);
      }
    };

    const onExit = (code, signal) => {
      cleanup();
      reject(new Error(`Chrome exited early (code=${code}, signal=${signal}).\nStderr:\n${stderrBuf}`));
    };

    function cleanup() {
      clearTimeout(timer);
      proc.stderr.off("data", onData);
      proc.off("exit", onExit);
    }

    proc.stderr.on("data", onData);
    proc.once("exit", onExit);
  });
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();

    this.ready = new Promise((resolve, reject) => {
      const onOpen = () => {
        cleanup();
        resolve();
      };
      const onErr = (err) => {
        cleanup();
        reject(err?.error ?? new Error("CDP WebSocket connection failed."));
      };
      const cleanup = () => {
        this.ws.removeEventListener("open", onOpen);
        this.ws.removeEventListener("error", onErr);
      };
      this.ws.addEventListener("open", onOpen);
      this.ws.addEventListener("error", onErr);
    });

    this.ws.addEventListener("message", (event) => {
      const msg = JSON.parse(String(event.data));
      if (typeof msg.id === "number") {
        const entry = this.pending.get(msg.id);
        if (!entry) {
          return;
        }
        this.pending.delete(msg.id);
        clearTimeout(entry.timer);
        if (msg.error) {
          entry.reject(new Error(`CDP ${entry.method}: ${msg.error.message}`));
        } else {
          entry.resolve(msg.result);
        }
        return;
      }
      if (msg.method) {
        const set = this.listeners.get(msg.method);
        if (set) {
          for (const handler of [...set]) {
            handler(msg.params);
          }
        }
      }
    });
  }

  async connect() {
    await this.ready;
  }

  send(method, params = {}, timeoutMs = 20000) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout on ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  waitForEvent(method, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        remove();
        reject(new Error(`Timed out waiting for event ${method}`));
      }, timeoutMs);

      const handler = (params) => {
        remove();
        resolve(params);
      };

      const remove = () => {
        clearTimeout(timer);
        const set = this.listeners.get(method);
        if (set) {
          set.delete(handler);
        }
      };

      if (!this.listeners.has(method)) {
        this.listeners.set(method, new Set());
      }
      this.listeners.get(method).add(handler);
    });
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // Ignore close errors.
    }
  }
}

function convertToRgb24Png(rawPath, outPath, expectedW, expectedH) {
  const pyCode = [
    "import sys",
    "from pathlib import Path",
    "sys.path.insert(0, sys.argv[1])",
    "from generate_store_assets import decode_png_to_rgb24, write_rgb24_png, verify_rgb24_png",
    "src, dst, ew, eh = Path(sys.argv[2]), Path(sys.argv[3]), int(sys.argv[4]), int(sys.argv[5])",
    "w, h, rgb = decode_png_to_rgb24(src)",
    "assert (w, h) == (ew, eh), f'Size mismatch: {(w, h)} vs {(ew, eh)}'",
    "write_rgb24_png(dst, w, h, rgb)",
    "verify_rgb24_png(dst, ew, eh)",
    "print(f'Saved {dst.name} ({w}x{h}, 24-bit RGB, no alpha, {dst.stat().st_size} bytes)')",
  ].join("\n");

  const output = execFileSync(
    "python3",
    ["-c", pyCode, path.join(ROOT, "scripts"), rawPath, outPath, String(expectedW), String(expectedH)],
    { encoding: "utf8" }
  ).trim();
  console.log(output);
}

async function stopChrome(proc) {
  if (!proc || proc.exitCode !== null) {
    return;
  }
  await new Promise((resolve) => {
    const killTimer = setTimeout(() => {
      try {
        proc.kill("SIGKILL");
      } catch {
        // Already exited.
      }
      resolve();
    }, 2000);

    proc.once("exit", () => {
      clearTimeout(killTimer);
      resolve();
    });

    try {
      proc.kill("SIGTERM");
    } catch {
      clearTimeout(killTimer);
      resolve();
    }
  });
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const chromeBin = findChromeBinary();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "snu-reload-cap-"));
  const userDataDir = path.join(tmpDir, "profile");
  fs.mkdirSync(userDataDir, { recursive: true });

  const koMessagesRaw = JSON.parse(
    fs.readFileSync(path.join(ROOT, "src/_locales/ko/messages.json"), "utf8")
  );
  const koMessages = Object.fromEntries(
    Object.entries(koMessagesRaw).map(([key, entry]) => [key, entry.message])
  );
  const contentJs = fs.readFileSync(path.join(ROOT, "src/content.js"), "utf8");
  const popupCssRaw = fs.readFileSync(path.join(ROOT, "src/popup.css"), "utf8");
  const popupCss = popupCssRaw
    .replace(/:root\s*\{/, ":host {")
    .replace(/\bbody\s*\{/, ".popup-frame {");
  const icon32Base64 = fs.readFileSync(path.join(ROOT, "src/icons/icon-32.png")).toString("base64");

  const proc = spawn(
    chromeBin,
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-dev-shm-usage",
      "--hide-scrollbars",
      "--remote-debugging-port=0",
      `--user-data-dir=${userDataDir}`,
      `--window-size=${VIEWPORT_WIDTH},${VIEWPORT_HEIGHT}`,
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] }
  );

  let cdp = null;

  try {
    const browserWsUrl = await waitForDevToolsWsUrl(proc);
    const parsedWs = new URL(browserWsUrl);
    const targetsRes = await fetch(`http://${parsedWs.host}/json/list`);
    const targets = await targetsRes.json();
    const pageTarget = targets.find((t) => t.type === "page");
    if (!pageTarget?.webSocketDebuggerUrl) {
      throw new Error("Could not find CDP page target.");
    }

    cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();

    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: VIEWPORT_WIDTH,
      height: VIEWPORT_HEIGHT,
      deviceScaleFactor: 1,
      mobile: false,
    });

    const loadPromise = cdp.waitForEvent("Page.loadEventFired", 15000).catch(() => null);
    await cdp.send("Page.navigate", { url: TARGET_URL });
    await loadPromise;

    // Wait for sugang.snu.ac.kr/ to finish its normal redirect to /sugang/co/co010.action.
    let pageInfo = null;
    let lastInfo = null;
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 500));
      try {
        const res = await cdp.send("Runtime.evaluate", {
          expression: `({
            pathname: location.pathname,
            href: location.href,
            title: document.title,
            readyState: document.readyState,
            bodyLen: document.body?.innerText?.trim().length || 0
          })`,
          returnByValue: true,
        });
        const info = res.result?.value;
        lastInfo = info ?? lastInfo;
        if (info && info.pathname !== "/" && info.bodyLen > 100 && info.readyState !== "loading") {
          pageInfo = info;
          break;
        }
      } catch (err) {
        const msg = String(err?.message || err);
        if (msg.includes("navigated or closed") || msg.includes("context was destroyed")) {
          continue;
        }
        throw err;
      }
    }

    if (!pageInfo) {
      throw new Error(
        `Timed out waiting for sugang.snu.ac.kr to finish loading non-empty content. Last state: ${JSON.stringify(lastInfo)}`
      );
    }

    await cdp.send("Runtime.evaluate", {
      expression: `(async () => {
        if (document.fonts?.ready) {
          await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 4000))]);
        }
        await new Promise((r) => setTimeout(r, 800));
        return true;
      })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    console.log("Loaded page:", JSON.stringify(pageInfo));

    // Inject lightweight runtime/i18n shim and execute real src/content.js verbatim.
    const shimAndContent = `(() => {
      const msgs = ${JSON.stringify(koMessages)};
      if (!globalThis.chrome?.runtime) {
        globalThis.chrome = {
          runtime: {
            id: "preview-ext-id",
            lastError: null,
            sendMessage(_msg, cb) {
              if (typeof cb === "function") cb({ ok: true });
            }
          },
          i18n: {
            getMessage(key) {
              return msgs[key] || "";
            }
          }
        };
      }
      ${contentJs}
      return Boolean(document.getElementById("snu-sugang-reload-host"));
    })();`;

    const injectRes = await cdp.send("Runtime.evaluate", {
      expression: shimAndContent,
      returnByValue: true,
    });
    if (injectRes.exceptionDetails) {
      throw new Error(`content.js injection error: ${injectRes.exceptionDetails.text}`);
    }
    if (!injectRes.result?.value) {
      throw new Error("snu-sugang-reload-host was not mounted.");
    }

    await cdp.send("Runtime.evaluate", {
      expression: "new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 200))))",
      awaitPromise: true,
    });

    const shot1 = await cdp.send("Page.captureScreenshot", { format: "png" });
    const raw1 = path.join(tmpDir, "raw1.png");
    const out1 = path.join(OUT_DIR, "screenshot-1-floating-1280x800.png");
    fs.writeFileSync(raw1, Buffer.from(shot1.data, "base64"));
    convertToRgb24Png(raw1, out1, VIEWPORT_WIDTH, VIEWPORT_HEIGHT);

    // Mount top-right Shadow DOM popup preview using real src/popup.css + icon-32.png + ko strings.
    const popupPreviewScript = `(() => {
      const msgs = ${JSON.stringify(koMessages)};
      const css = ${JSON.stringify(popupCss)};
      const iconUri = "data:image/png;base64,${icon32Base64}";

      const prev = document.getElementById("snu-sugang-reload-popup-preview");
      if (prev) prev.remove();

      const host = document.createElement("div");
      host.id = "snu-sugang-reload-popup-preview";
      host.style.cssText = "all: initial; position: fixed; top: 14px; right: 16px; z-index: 2147483647; display: block;";
      const shadow = host.attachShadow({ mode: "open" });

      const style = document.createElement("style");
      style.textContent = css + \`
        .popup-frame {
          border-radius: 12px;
          border: 1px solid #cbd5e1;
          box-shadow: 0 18px 42px rgba(15, 23, 42, 0.24), 0 4px 12px rgba(15, 23, 42, 0.12);
          overflow: hidden;
        }
      \`;

      const frame = document.createElement("div");
      frame.className = "popup-frame";

      const main = document.createElement("main");
      main.className = "popup";

      const header = document.createElement("header");
      header.className = "header";
      const logo = document.createElement("img");
      logo.className = "logo";
      logo.src = iconUri;
      logo.alt = "";
      logo.width = 28;
      logo.height = 28;

      const headerText = document.createElement("div");
      headerText.className = "header-text";
      const h1 = document.createElement("h1");
      h1.textContent = msgs.extName;
      const subtitle = document.createElement("p");
      subtitle.className = "subtitle";
      subtitle.textContent = msgs.popupSubtitle;
      headerText.appendChild(h1);
      headerText.appendChild(subtitle);
      header.appendChild(logo);
      header.appendChild(headerText);

      const section = document.createElement("section");
      section.className = "card";
      const statusRow = document.createElement("div");
      statusRow.className = "status-row";
      const dot = document.createElement("span");
      dot.className = "dot absent";
      const statusText = document.createElement("span");
      statusText.className = "status-text";
      statusText.textContent = msgs.statusReady;
      statusRow.appendChild(dot);
      statusRow.appendChild(statusText);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-primary";
      btn.textContent = msgs.popupReloadButton;

      section.appendChild(statusRow);
      section.appendChild(btn);

      const footer = document.createElement("footer");
      footer.className = "footer";
      const footerNote = document.createElement("p");
      footerNote.textContent = msgs.popupFooterNote;
      footer.appendChild(footerNote);

      main.appendChild(header);
      main.appendChild(section);
      main.appendChild(footer);
      frame.appendChild(main);
      shadow.appendChild(style);
      shadow.appendChild(frame);
      document.documentElement.appendChild(host);

      return new Promise((resolve) => {
        const finish = () => setTimeout(() => resolve(true), 250);
        if (logo.complete) finish();
        else {
          logo.addEventListener("load", finish, { once: true });
          logo.addEventListener("error", finish, { once: true });
        }
      });
    })();`;

    const popupRes = await cdp.send("Runtime.evaluate", {
      expression: popupPreviewScript,
      awaitPromise: true,
      returnByValue: true,
    });
    if (popupRes.exceptionDetails) {
      throw new Error(`popup preview error: ${popupRes.exceptionDetails.text}`);
    }

    const shot2 = await cdp.send("Page.captureScreenshot", { format: "png" });
    const raw2 = path.join(tmpDir, "raw2.png");
    const out2 = path.join(OUT_DIR, "screenshot-2-popup-1280x800.png");
    fs.writeFileSync(raw2, Buffer.from(shot2.data, "base64"));
    convertToRgb24Png(raw2, out2, VIEWPORT_WIDTH, VIEWPORT_HEIGHT);
  } finally {
    if (cdp) {
      cdp.close();
    }
    await stopChrome(proc);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

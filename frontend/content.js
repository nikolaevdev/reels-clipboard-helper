(() => {
  if (window.__REELS_CLIPBOARD_CONTENT_LOADED__) {
    return;
  }

  window.__REELS_CLIPBOARD_CONTENT_LOADED__ = true;

  const MESSAGE_GET_PAGE_MEDIA = "GET_PAGE_MEDIA";
  const MESSAGE_GET_REEL_VIDEO = "GET_REEL_VIDEO"; // совместимость со старым popup
  const MESSAGE_COPY = "REELS_CLIPBOARD_COPY";
  const MESSAGE_HEALTH = "REELS_CLIPBOARD_HEALTH";
  const MESSAGE_TRIGGER_COPY = "REELS_CLIPBOARD_TRIGGER_COPY";

  const BUTTON_ID = "reels-clipboard-inline-button";
  const TOAST_ID = "reels-clipboard-toast";
  const SUCCESS_ID = "reels-clipboard-success-check";
  const TRUSTED_MEDIA_HOST_SUFFIXES = [
    "cdninstagram.com",
    "fbcdn.net",
    "instagram.com"
  ];

  let currentMedia = null;
  let isBusy = false;
  let healthOk = false;
  let lastHealthCheckAt = 0;
  let healthTimerId = null;

  function injectStyles() {
    if (document.getElementById("reels-clipboard-inline-styles")) {
      return;
    }

    const style = document.createElement("style");
    style.id = "reels-clipboard-inline-styles";
    style.textContent = `
      #${BUTTON_ID} {
        position: fixed;
        z-index: 2147483647;
        min-width: 136px;
        height: 38px;
        border: 1px solid rgba(255, 255, 255, 0.28);
        border-radius: 999px;
        display: none;
        align-items: center;
        justify-content: center;
        gap: 7px;
        padding: 0 13px;
        cursor: pointer;
        color: #ffffff;
        background: rgba(17, 24, 39, 0.46);
        box-shadow: 0 10px 26px rgba(0, 0, 0, 0.22);
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        font-family: Arial, sans-serif;
        font-size: 13px;
        font-weight: 700;
        line-height: 1;
        opacity: 0.66;
        transition:
          transform 0.14s ease,
          opacity 0.14s ease,
          background 0.14s ease,
          border-color 0.14s ease,
          box-shadow 0.14s ease;
      }

      #${BUTTON_ID}:hover {
        opacity: 1;
        transform: translateY(-1px);
        border-color: rgba(255, 255, 255, 0.5);
        background: linear-gradient(135deg, rgba(79, 70, 229, 0.94), rgba(236, 72, 153, 0.94));
        box-shadow: 0 14px 32px rgba(79, 70, 229, 0.32);
      }

      #${BUTTON_ID}:active {
        transform: translateY(0) scale(0.98);
      }

      #${BUTTON_ID}.rcp-busy {
        cursor: wait;
        opacity: 0.9;
        background: rgba(17, 24, 39, 0.72);
      }

      #${BUTTON_ID}.rcp-busy::after {
        content: "";
        width: 16px;
        height: 16px;
        border: 2px solid rgba(255, 255, 255, 0.42);
        border-top-color: #ffffff;
        border-radius: 50%;
        animation: rcp-spin 0.75s linear infinite;
      }

      #${BUTTON_ID}.rcp-busy .rcp-icon,
      #${BUTTON_ID}.rcp-busy .rcp-label,
      #${BUTTON_ID}.rcp-busy .rcp-badge {
        display: none;
      }

      #${BUTTON_ID}.rcp-ok {
        opacity: 1;
        background: linear-gradient(135deg, rgba(4, 120, 87, 0.96), rgba(22, 163, 74, 0.96));
      }

      #${BUTTON_ID}.rcp-error {
        opacity: 1;
        background: linear-gradient(135deg, rgba(153, 27, 27, 0.96), rgba(239, 68, 68, 0.96));
      }

      #${BUTTON_ID}.rcp-helper-off {
        background: rgba(55, 65, 81, 0.56);
      }

      #${BUTTON_ID}.rcp-helper-off:hover {
        background: linear-gradient(135deg, rgba(245, 158, 11, 0.94), rgba(249, 115, 22, 0.94));
        box-shadow: 0 14px 32px rgba(245, 158, 11, 0.24);
      }

      #${BUTTON_ID} .rcp-icon {
        font-size: 15px;
        line-height: 1;
      }

      #${BUTTON_ID} .rcp-label {
        max-width: 96px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      #${BUTTON_ID} .rcp-badge {
        width: 8px;
        height: 8px;
        border-radius: 999px;
        background: #22c55e;
        box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.58);
      }

      #${BUTTON_ID}.rcp-helper-off .rcp-badge {
        background: #f59e0b;
      }


      #${SUCCESS_ID} {
        position: fixed;
        z-index: 2147483647;
        display: none;
        align-items: center;
        justify-content: center;
        gap: 9px;
        min-width: 150px;
        height: 42px;
        padding: 0 15px;
        border: 1px solid rgba(255, 255, 255, 0.42);
        border-radius: 999px;
        color: #ffffff;
        background: linear-gradient(135deg, rgba(4, 120, 87, 0.96), rgba(34, 197, 94, 0.96));
        box-shadow: 0 16px 36px rgba(22, 163, 74, 0.38);
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        font-family: Arial, sans-serif;
        font-size: 14px;
        font-weight: 800;
        line-height: 1;
        pointer-events: none;
        opacity: 0;
        transform: translateY(-8px) scale(0.96);
      }

      #${SUCCESS_ID}.rcp-success-show {
        display: flex;
        animation: rcp-success-pop 2.8s ease forwards;
      }

      #${SUCCESS_ID} .rcp-success-icon {
        width: 23px;
        height: 23px;
        border-radius: 999px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: #047857;
        background: #ffffff;
        font-size: 16px;
        font-weight: 900;
      }

      #${TOAST_ID} {
        position: fixed;
        z-index: 2147483647;
        display: none;
        max-width: 300px;
        padding: 10px 12px;
        border-radius: 14px;
        color: #ffffff;
        background: rgba(17, 24, 39, 0.92);
        box-shadow: 0 12px 28px rgba(0, 0, 0, 0.32);
        font-family: Arial, sans-serif;
        font-size: 13px;
        line-height: 1.35;
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
      }

      @keyframes rcp-success-pop {
        0% { opacity: 0; transform: translateY(-8px) scale(0.96); }
        12% { opacity: 1; transform: translateY(0) scale(1); }
        72% { opacity: 1; transform: translateY(0) scale(1); }
        100% { opacity: 0; transform: translateY(-8px) scale(0.98); }
      }

      @keyframes rcp-spin {
        to { transform: rotate(360deg); }
      }
    `;

    document.documentElement.appendChild(style);
  }

  function createButton() {
    let button = document.getElementById(BUTTON_ID);

    if (button) {
      return button;
    }

    button = document.createElement("button");
    button.id = BUTTON_ID;
    button.type = "button";
    button.title = "Скопировать медиа как файл";
    button.setAttribute("aria-label", "Скопировать медиа как файл");
    button.innerHTML = `<span class="rcp-icon">⧉</span><span class="rcp-label">Скопировать</span><span class="rcp-badge" aria-hidden="true"></span>`;

    button.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      await copyCurrentMediaFromPage();
    }, true);

    document.documentElement.appendChild(button);
    return button;
  }

  function createToast() {
    let toast = document.getElementById(TOAST_ID);

    if (toast) {
      return toast;
    }

    toast = document.createElement("div");
    toast.id = TOAST_ID;
    document.documentElement.appendChild(toast);
    return toast;
  }


  function createSuccessCheck() {
    let success = document.getElementById(SUCCESS_ID);

    if (success) {
      return success;
    }

    success = document.createElement("div");
    success.id = SUCCESS_ID;
    success.setAttribute("aria-hidden", "true");
    success.innerHTML = `<span class="rcp-success-icon">✓</span><span>Скопировано</span>`;
    document.documentElement.appendChild(success);
    return success;
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function isTrustedMediaUrl(value) {
    let parsed;
    try {
      parsed = new URL(value, window.location.href);
    } catch {
      return false;
    }

    if (parsed.protocol !== "https:") {
      return false;
    }

    const host = parsed.hostname.toLowerCase();
    return TRUSTED_MEDIA_HOST_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
  }

  function normalizeMediaUrl(value) {
    if (!value || value.startsWith("blob:") || value.startsWith("data:")) {
      return null;
    }

    let parsed;
    try {
      parsed = new URL(value, window.location.href);
    } catch {
      return null;
    }

    return isTrustedMediaUrl(parsed.href) ? parsed.href : null;
  }

  function getElementUrl(element, type) {
    if (!element) return null;

    if (type === "video") {
      const src =
        element.currentSrc ||
        element.src ||
        element.querySelector("source")?.src ||
        null;

      return normalizeMediaUrl(src);
    }

    if (type === "image") {
      const src =
        element.currentSrc ||
        element.src ||
        pickLargestFromSrcset(element.getAttribute("srcset")) ||
        null;

      return normalizeMediaUrl(src);
    }

    return null;
  }

  function pickLargestFromSrcset(srcset) {
    if (!srcset) return null;

    const candidates = srcset
      .split(",")
      .map((part) => part.trim())
      .map((part) => {
        const [url, size = "0w"] = part.split(/\s+/);
        const numericSize = Number.parseInt(size, 10) || 0;
        return { url, numericSize };
      })
      .filter((item) => item.url);

    if (!candidates.length) return null;

    candidates.sort((a, b) => b.numericSize - a.numericSize);
    return candidates[0].url;
  }

  function getMediaCandidates() {
    const viewportCenterY = window.innerHeight / 2;
    const viewportCenterX = window.innerWidth / 2;
    const elements = [];

    document.querySelectorAll("video").forEach((element) => {
      elements.push({ element, type: "video" });
    });

    document.querySelectorAll("img").forEach((element) => {
      elements.push({ element, type: "image" });
    });

    return elements
      .map(({ element, type }) => {
        const rect = element.getBoundingClientRect();
        const url = getElementUrl(element, type);
        const width = rect.width || element.naturalWidth || 0;
        const height = rect.height || element.naturalHeight || 0;
        const area = width * height;
        const visibleWidth = Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0);
        const visibleHeight = Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0);
        const visibleArea = Math.max(0, visibleWidth) * Math.max(0, visibleHeight);
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        const distanceToCenter = Math.abs(centerY - viewportCenterY) + Math.abs(centerX - viewportCenterX) * 0.28;
        const insideArticle = Boolean(element.closest("article"));
        const insideDialog = Boolean(element.closest('[role="dialog"]'));
        const isMainSize = type === "video"
          ? width >= 120 && height >= 120
          : width >= 160 && height >= 160;
        const looksLikeAvatar = type === "image" && width <= 96 && height <= 96;
        const isVisible =
          Boolean(url) &&
          isMainSize &&
          !looksLikeAvatar &&
          rect.bottom > 0 &&
          rect.top < window.innerHeight &&
          rect.right > 0 &&
          rect.left < window.innerWidth &&
          visibleArea >= 16000;

        const priority =
          (type === "video" ? 240 : 170) +
          (insideArticle ? 60 : 0) +
          (insideDialog ? 70 : 0) +
          Math.min(120, visibleArea / 8500);

        return {
          element,
          type,
          url,
          rect,
          area,
          visibleArea,
          distanceToCenter,
          priority,
          isVisible
        };
      })
      .filter((item) => item.isVisible)
      .sort((a, b) => {
        const priorityDiff = b.priority - a.priority;
        if (Math.abs(priorityDiff) > 25) return priorityDiff;
        return a.distanceToCenter - b.distanceToCenter || b.visibleArea - a.visibleArea;
      });
  }

  function getVisibleMedia() {
    const candidates = getMediaCandidates();
    return candidates[0] || null;
  }

  async function waitForMediaUrl(media = getVisibleMedia()) {
    const delays = [0, 180, 320, 550, 900, 1400];

    for (const delay of delays) {
      if (delay) await sleep(delay);

      const updatedMedia = media || getVisibleMedia();
      if (!updatedMedia) continue;

      const url = getElementUrl(updatedMedia.element, updatedMedia.type);
      if (url) {
        return {
          ...updatedMedia,
          url,
          rect: updatedMedia.element.getBoundingClientRect()
        };
      }
    }

    return null;
  }

  function getSafeRect(media) {
    if (!media?.element) {
      return null;
    }

    const rect = media.element.getBoundingClientRect();

    if (!rect || rect.width <= 80 || rect.height <= 80) {
      return null;
    }

    return rect;
  }

  function setButtonState(state) {
    const button = createButton();
    button.classList.remove("rcp-busy", "rcp-ok", "rcp-error", "rcp-helper-off");

    const icon = button.querySelector(".rcp-icon");
    const label = button.querySelector(".rcp-label");

    if (state === "busy") {
      button.classList.add("rcp-busy");
      button.disabled = true;
      return;
    }

    button.disabled = false;

    if (state === "ok") {
      button.classList.add("rcp-ok");
      if (icon) icon.textContent = "✓";
      if (label) label.textContent = "В буфере";
      button.title = "Файл скачан и помещён в буфер обмена";
      setTimeout(() => setButtonState(healthOk ? "idle" : "helper-off"), 3600);
      return;
    }

    if (state === "error") {
      button.classList.add("rcp-error");
      if (icon) icon.textContent = "!";
      if (label) label.textContent = "Ошибка";
      setTimeout(() => setButtonState(healthOk ? "idle" : "helper-off"), 1700);
      return;
    }

    if (state === "helper-off") {
      button.classList.add("rcp-helper-off");
      if (icon) icon.textContent = "⧉";
      if (label) label.textContent = "Helper";
      button.title = "Helper не найден. Запустите Instagram Media Clipboard Helper";
      return;
    }

    if (icon) icon.textContent = currentMedia?.type === "image" ? "▧" : "⧉";
    if (label) label.textContent = currentMedia?.type === "image" ? "Фото" : "Видео";
    button.title = currentMedia?.type === "image"
      ? "Скопировать фото как файл"
      : "Скопировать видео как файл";
  }

  function positionToastNearButton() {
    const button = createButton();
    const toast = createToast();
    const rect = button.getBoundingClientRect();

    const left = Math.min(Math.max(12, rect.left - 210), window.innerWidth - 312);
    const top = Math.min(Math.max(12, rect.top + 48), window.innerHeight - 94);

    toast.style.left = `${left}px`;
    toast.style.top = `${top}px`;
  }

  function showToast(message, durationMs = 3200) {
    const toast = createToast();
    toast.textContent = message;
    positionToastNearButton();
    toast.style.display = "block";

    window.clearTimeout(showToast._timer);
    showToast._timer = window.setTimeout(() => {
      toast.style.display = "none";
    }, durationMs);
  }


  function showSuccessCheck(media = currentMedia) {
    const success = createSuccessCheck();
    const rect = getSafeRect(media) || createButton().getBoundingClientRect();

    const estimatedWidth = 160;
    const left = Math.max(10, Math.min(rect.left + (rect.width - estimatedWidth) / 2, window.innerWidth - estimatedWidth - 10));
    const top = Math.max(10, Math.min(rect.top + 12, window.innerHeight - 56));

    success.style.left = `${Math.round(left)}px`;
    success.style.top = `${Math.round(top)}px`;
    success.classList.remove("rcp-success-show");

    // Принудительный reflow нужен, чтобы анимация корректно перезапускалась при повторном клике.
    void success.offsetWidth;

    success.classList.add("rcp-success-show");

    window.clearTimeout(showSuccessCheck._timer);
    showSuccessCheck._timer = window.setTimeout(() => {
      success.classList.remove("rcp-success-show");
    }, 2900);
  }

  function updateButtonPosition() {
    const button = createButton();
    const media = getVisibleMedia();
    const rect = getSafeRect(media);

    currentMedia = media;

    if (!media || !rect) {
      button.style.display = "none";
      return;
    }

    const buttonWidth = 136;
    const buttonHeight = 38;
    const margin = 10;

    // Кнопка теперь располагается сверху у блока медиа, а не в popup расширения.
    let left = rect.right - buttonWidth - margin;
    let top = rect.top + margin;

    if (rect.width < buttonWidth + margin * 2) {
      left = rect.left + Math.max(0, (rect.width - buttonWidth) / 2);
    }

    left = Math.max(8, Math.min(left, window.innerWidth - buttonWidth - 8));
    top = Math.max(8, Math.min(top, window.innerHeight - buttonHeight - 8));

    button.style.left = `${Math.round(left)}px`;
    button.style.top = `${Math.round(top)}px`;
    button.style.display = "flex";

    setButtonState(isBusy ? "busy" : healthOk ? "idle" : "helper-off");
  }

  function schedulePositionUpdate() {
    window.requestAnimationFrame(updateButtonPosition);
  }

  async function refreshHealth(force = false) {
    const now = Date.now();

    if (!force && now - lastHealthCheckAt < 8000) {
      return healthOk;
    }

    lastHealthCheckAt = now;

    try {
      const response = await chrome.runtime.sendMessage({ type: MESSAGE_HEALTH });
      healthOk = Boolean(response?.ok);
    } catch {
      healthOk = false;
    }

    if (!isBusy) {
      setButtonState(healthOk ? "idle" : "helper-off");
    }

    return healthOk;
  }

  async function copyCurrentMediaFromPage() {
    if (isBusy) {
      return;
    }

    isBusy = true;
    setButtonState("busy");

    try {
      const helperAvailable = await refreshHealth(true);

      if (!helperAvailable) {
        throw new Error("Helper не запущен. Запустите Instagram Media Clipboard Helper на компьютере.");
      }

      const media = await waitForMediaUrl(currentMedia || getVisibleMedia());

      if (!media?.url) {
        throw new Error("Не удалось найти прямую ссылку на фото или видео. Дождитесь загрузки публикации и попробуйте снова.");
      }

      const label = media.type === "image" ? "фото" : "видео";
      showToast(`Скачиваю ${label} и кладу файл в буфер обмена...`, 5000);

      const result = await chrome.runtime.sendMessage({
        type: MESSAGE_COPY,
        pageUrl: window.location.href,
        mediaUrl: media.url,
        mediaType: media.type,
        // Для совместимости со старым helper'ом, если пользователь не обновил серверную часть.
        videoUrl: media.type === "video" ? media.url : undefined
      });

      if (!result?.ok) {
        throw new Error(result?.error || "Не удалось скопировать медиа.");
      }

      setButtonState("ok");
      showSuccessCheck(media);
      showToast(`Готово: ${result.fileName || "файл"}. Теперь нажмите Ctrl + V в мессенджере.`, 5200);
    } catch (error) {
      setButtonState("error");
      showToast(error?.message || "Произошла ошибка при копировании медиа.", 5600);
    } finally {
      isBusy = false;
      window.setTimeout(schedulePositionUpdate, 300);
    }
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === MESSAGE_GET_PAGE_MEDIA || message?.type === MESSAGE_GET_REEL_VIDEO) {
      waitForMediaUrl(currentMedia || getVisibleMedia())
        .then((media) => {
          sendResponse({
            ok: Boolean(media?.url),
            pageUrl: window.location.href,
            mediaUrl: media?.url || null,
            mediaType: media?.type || null,
            videoUrl: media?.type === "video" ? media.url : null,
          });
        })
        .catch((error) => {
          sendResponse({
            ok: false,
            pageUrl: window.location.href,
            mediaUrl: null,
            mediaType: null,
            videoUrl: null,
            error: error?.message || "Не удалось получить медиа со страницы.",
          });
        });

      return true;
    }

    if (message?.type === MESSAGE_TRIGGER_COPY) {
      copyCurrentMediaFromPage().finally(() => {
        sendResponse({ ok: true });
      });

      return true;
    }

    return false;
  });

  function init() {
    injectStyles();
    createButton();
    createToast();
    createSuccessCheck();
    updateButtonPosition();
    refreshHealth(true);

    window.setInterval(updateButtonPosition, 900);
    healthTimerId = window.setInterval(() => refreshHealth(true), 12000);

    window.addEventListener("scroll", schedulePositionUpdate, { passive: true, capture: true });
    window.addEventListener("resize", schedulePositionUpdate, { passive: true });
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) {
        schedulePositionUpdate();
        refreshHealth(true);
      }
    });
  }

  init();
})();

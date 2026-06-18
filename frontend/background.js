const DEFAULT_SETTINGS = {
  helperUrl: "http://127.0.0.1:37845",
  token: "change-this-token"
};

const MESSAGE_HEALTH = "REELS_CLIPBOARD_HEALTH";
const MESSAGE_COPY = "REELS_CLIPBOARD_COPY";

function normalizeHelperUrl(value) {
  return (value || DEFAULT_SETTINGS.helperUrl).trim().replace(/\/+$/, "");
}

async function getSettings() {
  const stored = await chrome.storage.local.get(DEFAULT_SETTINGS);

  return {
    helperUrl: normalizeHelperUrl(stored.helperUrl),
    token: stored.token || DEFAULT_SETTINGS.token
  };
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 7000) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      cache: "no-store"
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

async function checkHelper() {
  const settings = await getSettings();
  const response = await fetchWithTimeout(`${settings.helperUrl}/health`, {}, 2500);
  const result = await response.json();

  if (!response.ok || !result.ok) {
    throw new Error(result.error || "Helper не отвечает.");
  }

  return result;
}

async function copyMediaToClipboard(payload) {
  const settings = await getSettings();
  const mediaUrl = payload?.mediaUrl || payload?.videoUrl;
  const mediaType = payload?.mediaType || (payload?.videoUrl ? "video" : "media");
  const pageUrl = payload?.pageUrl || "";

  if (!mediaUrl) {
    throw new Error("Ссылка на фото или видео не передана.");
  }

  const response = await fetchWithTimeout(
    `${settings.helperUrl}/clip`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Reels-Token": settings.token
      },
      body: JSON.stringify({ pageUrl, mediaUrl, mediaType })
    },
    90000
  );

  const result = await response.json();

  if (!response.ok || !result.ok) {
    throw new Error(result.error || "Helper вернул ошибку.");
  }

  return result;
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(DEFAULT_SETTINGS).then((stored) => {
    chrome.storage.local.set({
      helperUrl: normalizeHelperUrl(stored.helperUrl),
      token: stored.token || DEFAULT_SETTINGS.token
    });
  });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === MESSAGE_HEALTH) {
    checkHelper()
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Helper не найден." }));

    return true;
  }

  if (message?.type === MESSAGE_COPY) {
    copyMediaToClipboard(message)
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Ошибка копирования медиа." }));

    return true;
  }

  return false;
});

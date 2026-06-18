const DEFAULT_SETTINGS = {
  helperUrl: "http://127.0.0.1:37845",
  token: ""
};

const LEGACY_INSECURE_TOKEN = "change-this-token";
const ALLOWED_HELPER_ORIGIN = "http://127.0.0.1:37845";
const TRUSTED_MEDIA_HOST_SUFFIXES = [
  "cdninstagram.com",
  "fbcdn.net",
  "instagram.com"
];

const MESSAGE_HEALTH = "REELS_CLIPBOARD_HEALTH";
const MESSAGE_COPY = "REELS_CLIPBOARD_COPY";

function normalizeHelperUrl(value) {
  const raw = (value || DEFAULT_SETTINGS.helperUrl).trim().replace(/\/+$/, "");

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("Некорректный helper URL. Используйте http://127.0.0.1:37845");
  }

  if (parsed.protocol !== "http:" || parsed.hostname !== "127.0.0.1" || parsed.port !== "37845") {
    throw new Error("Разрешён только локальный helper: http://127.0.0.1:37845");
  }

  return ALLOWED_HELPER_ORIGIN;
}

function normalizeToken(value) {
  const token = (value || "").trim();

  if (!token || token === LEGACY_INSECURE_TOKEN) {
    return "";
  }

  return token;
}

function assertTokenIsUsable(token) {
  if (!token) {
    throw new Error("Укажите token из server_cpp/settings.ini. Старый token change-this-token больше не используется.");
  }

  if (token.length < 32 || /[\r\n]/.test(token)) {
    throw new Error("Token должен быть не короче 32 символов и не должен содержать переносы строк.");
  }
}

function isTrustedMediaUrl(value) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") {
    return false;
  }

  const host = parsed.hostname.toLowerCase();
  return TRUSTED_MEDIA_HOST_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
}

function isTrustedPageUrl(value) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }

  return parsed.protocol === "https:" && parsed.hostname === "www.instagram.com";
}

async function getSettings() {
  const stored = await chrome.storage.local.get(DEFAULT_SETTINGS);
  const settings = {
    helperUrl: normalizeHelperUrl(stored.helperUrl),
    token: normalizeToken(stored.token)
  };

  if (stored.token === LEGACY_INSECURE_TOKEN) {
    await chrome.storage.local.set({ token: "" });
  }

  return settings;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 7000) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer"
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

async function readJsonResponse(response) {
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.toLowerCase().includes("application/json")) {
    throw new Error("Helper вернул не JSON-ответ.");
  }

  return response.json();
}

async function checkHelper() {
  const settings = await getSettings();
  assertTokenIsUsable(settings.token);

  const response = await fetchWithTimeout(
    `${settings.helperUrl}/health`,
    {
      method: "GET",
      headers: {
        "X-Reels-Token": settings.token
      }
    },
    2500
  );
  const result = await readJsonResponse(response);

  if (!response.ok || !result.ok) {
    throw new Error(result.error || "Helper не отвечает.");
  }

  return result;
}

async function copyMediaToClipboard(payload) {
  const settings = await getSettings();
  assertTokenIsUsable(settings.token);

  const mediaUrl = payload?.mediaUrl || payload?.videoUrl;
  const mediaType = payload?.mediaType || (payload?.videoUrl ? "video" : "media");
  const pageUrl = payload?.pageUrl || "";

  if (!mediaUrl || !isTrustedMediaUrl(mediaUrl)) {
    throw new Error("Недоверенная ссылка на медиа. Разрешены только HTTPS-ссылки Instagram/CDN.");
  }

  if (!isTrustedPageUrl(pageUrl)) {
    throw new Error("Команда копирования разрешена только со страниц https://www.instagram.com/.");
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

  const result = await readJsonResponse(response);

  if (!response.ok || !result.ok) {
    throw new Error(result.error || "Helper вернул ошибку.");
  }

  return result;
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(DEFAULT_SETTINGS).then((stored) => {
    chrome.storage.local.set({
      helperUrl: normalizeHelperUrl(stored.helperUrl),
      token: normalizeToken(stored.token)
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

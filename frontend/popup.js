const DEFAULT_SETTINGS = {
  helperUrl: "http://127.0.0.1:37845",
  token: ""
};

const LEGACY_INSECURE_TOKEN = "change-this-token";
const ALLOWED_HELPER_ORIGIN = "http://127.0.0.1:37845";

const MESSAGE_HEALTH = "REELS_CLIPBOARD_HEALTH";
const MESSAGE_TRIGGER_COPY = "REELS_CLIPBOARD_TRIGGER_COPY";
const MESSAGE_GET_PAGE_MEDIA = "GET_PAGE_MEDIA";

const copyVideoBtn = document.getElementById("copyVideoBtn");
const statusEl = document.getElementById("status");
const helperStatusEl = document.getElementById("helperStatus");
const helperDotEl = document.getElementById("helperDot");
const healthDetailsEl = document.getElementById("healthDetails");
const helperUrlInput = document.getElementById("helperUrlInput");
const tokenInput = document.getElementById("tokenInput");
const saveSettingsBtn = document.getElementById("saveSettingsBtn");
const checkHelperBtn = document.getElementById("checkHelperBtn");

let currentSettings = { ...DEFAULT_SETTINGS };
let healthTimerId = null;

function setMessage(text) {
  statusEl.textContent = text;
}

function setHelperStatus(mode, text, details = "") {
  helperDotEl.className = `dot dot-${mode}`;
  helperStatusEl.textContent = text;
  healthDetailsEl.textContent = details || "—";
}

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
  return token === LEGACY_INSECURE_TOKEN ? "" : token;
}

function assertTokenIsUsable(token) {
  if (!token) {
    throw new Error("Укажите token из server_cpp/settings.ini. Старый token change-this-token больше не используется.");
  }

  if (token.length < 32 || /[\r\n]/.test(token)) {
    throw new Error("Token должен быть не короче 32 символов и не должен содержать переносы строк.");
  }
}

function formatBytes(bytes) {
  if (!bytes) return "0 МБ";
  const mb = bytes / 1024 / 1024;
  return `${mb.toFixed(1)} МБ`;
}

async function loadSettings() {
  const stored = await chrome.storage.local.get(DEFAULT_SETTINGS);
  currentSettings = {
    helperUrl: normalizeHelperUrl(stored.helperUrl),
    token: normalizeToken(stored.token)
  };

  if (stored.token === LEGACY_INSECURE_TOKEN) {
    await chrome.storage.local.set({ token: "" });
  }

  helperUrlInput.value = currentSettings.helperUrl;
  tokenInput.value = currentSettings.token;
}

async function saveSettings() {
  try {
    currentSettings = {
      helperUrl: normalizeHelperUrl(helperUrlInput.value),
      token: normalizeToken(tokenInput.value)
    };

    assertTokenIsUsable(currentSettings.token);
    await chrome.storage.local.set(currentSettings);
    setMessage("Настройки подключения сохранены.");
    await checkHelper();
  } catch (error) {
    setMessage(error?.message || "Не удалось сохранить настройки.");
  }
}

async function checkHelper() {
  try {
    const result = await chrome.runtime.sendMessage({ type: MESSAGE_HEALTH });

    if (!result?.ok) {
      throw new Error(result?.error || "Helper не отвечает.");
    }

    const details = `Temp: ${result.tempFiles} файл(ов), ${formatBytes(result.tempBytes)}. Буфер: ${result.clipboardHasOwnFile ? "наш файл" : "не наш файл"}.`;
    setHelperStatus("good", "Helper работает", details);
    return true;
  } catch (error) {
    setHelperStatus("bad", "Helper не найден", error?.message || "Запустите Instagram Media Clipboard Helper на компьютере.");
    return false;
  }
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function isInstagramTab(tab) {
  try {
    const parsed = new URL(tab?.url || "");
    return parsed.protocol === "https:" && parsed.hostname === "www.instagram.com";
  } catch {
    return false;
  }
}

async function injectContentIfNeeded(tabId) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: MESSAGE_GET_PAGE_MEDIA });
  } catch {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["content.js"]
    });
  }
}

async function triggerCopyOnPage() {
  copyVideoBtn.disabled = true;

  try {
    const tab = await getActiveTab();

    if (!isInstagramTab(tab)) {
      throw new Error("Откройте страницу Instagram с фото или видео.");
    }

    const helperOk = await checkHelper();

    if (!helperOk) {
      throw new Error("Helper не запущен или token не совпадает. Проверьте server_cpp/settings.ini и настройки расширения.");
    }

    await injectContentIfNeeded(tab.id);
    await chrome.tabs.sendMessage(tab.id, { type: MESSAGE_TRIGGER_COPY });

    setMessage("Команда отправлена на страницу. Основной статус появится сверху у блока фото или видео.");
  } catch (error) {
    setMessage(error?.message || "Произошла ошибка.");
  } finally {
    copyVideoBtn.disabled = false;
  }
}

copyVideoBtn.addEventListener("click", triggerCopyOnPage);
saveSettingsBtn.addEventListener("click", saveSettings);
checkHelperBtn.addEventListener("click", checkHelper);

loadSettings().then(() => {
  checkHelper();
  healthTimerId = setInterval(checkHelper, 7000);
});

window.addEventListener("unload", () => {
  if (healthTimerId) clearInterval(healthTimerId);
});

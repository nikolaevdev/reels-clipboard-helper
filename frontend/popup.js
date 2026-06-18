const DEFAULT_SETTINGS = {
  helperUrl: "http://127.0.0.1:37845",
  token: "change-this-token"
};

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
  return (value || DEFAULT_SETTINGS.helperUrl).trim().replace(/\/+$/, "");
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
    token: stored.token || DEFAULT_SETTINGS.token
  };

  helperUrlInput.value = currentSettings.helperUrl;
  tokenInput.value = currentSettings.token;
}

async function saveSettings() {
  currentSettings = {
    helperUrl: normalizeHelperUrl(helperUrlInput.value),
    token: tokenInput.value.trim() || DEFAULT_SETTINGS.token
  };

  await chrome.storage.local.set(currentSettings);
  setMessage("Настройки подключения сохранены.");
  await checkHelper();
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
    setHelperStatus("bad", "Helper не найден", "Запустите Instagram Media Clipboard Helper на компьютере.");
    return false;
  }
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function isInstagramTab(tab) {
  return tab?.url?.startsWith("https://www.instagram.com/");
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
      throw new Error("Helper не запущен. Откройте серверное приложение и повторите попытку.");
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

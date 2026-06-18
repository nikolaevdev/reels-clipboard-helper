# Security audit report — v1.5.1-security

Дата проверки: 2026-06-18

## Область проверки

Проверены:

- `frontend/manifest.json`
- `frontend/background.js`
- `frontend/popup.js`
- `frontend/content.js`
- `server_cpp/src/main.cpp`
- `server_cpp/settings.example.ini`
- документация и сборочные сценарии

Бинарный helper не пересобирался в Linux-среде проверки; внесены изменения в исходники C++ и frontend.

## Найденные проблемы и исправления

| Критичность | Проблема | Исправление |
|---|---|---|
| Critical | Дефолтный token `change-this-token` в frontend и helper | Helper генерирует случайный 64-символьный token; frontend больше не использует legacy-token |
| Critical | `Access-Control-Allow-Origin: *` в локальном HTTP API | Wildcard удалён; CORS отдаётся только extension-origin |
| High | Token требовался только для `/clip`; `/health`, `/clear-temp`, `/clear-clipboard` были без авторизации | Token требуется на всех endpoint, кроме preflight `OPTIONS` |
| High | Расширение имело широкие `host_permissions` для `127.0.0.1/*` и `localhost/*` | Оставлен только `http://127.0.0.1:37845/*` |
| High | Helper скачивал URL без проверки доверенного CDN-хоста и мог следовать redirect | Добавлена allowlist-проверка host, HTTPS-only и запрет auto-redirect |
| High | Не было ограничения размера скачиваемого файла | Добавлен лимит 200 МБ по `Content-Length` и фактическому объёму чтения |
| Medium | Helper не проверял Content-Type | Разрешены только поддерживаемые `image/*` и `video/*` типы |
| Medium | `pageUrl` использовался как Referer без строгой проверки endpoint’ом | Endpoint `/clip` принимает только `https://www.instagram.com/...` |
| Medium | HTTP body мог быть до нескольких МБ | Лимит входящего HTTP body уменьшен до 64 КБ |
| Medium | Временная очистка удаляла только `.mp4`, оставляя изображения | Очистка переведена на все файлы во временной папке helper’а, кроме активного файла из буфера |
| Low | CSP расширения не была явно задана | Добавлена `content_security_policy` для extension pages |
| Medium | Релизный скрипт мог положить в архив локальный `dist/settings.ini` с реальным token разработчика | Релиз теперь копирует `settings.example.ini`, а token генерируется у пользователя при первом запуске |
| Low | `.gitignore` игнорировал `*.png`, из-за чего иконки расширения могли не попасть в Git | Глобальный ignore изображений убран; оставлен ignore видео-файлов |

## Остаточные риски

- Любое локальное приложение пользователя технически может обращаться к `127.0.0.1`; защита строится на token.
- Расширение получает прямые CDN-ссылки из DOM Instagram. Если Instagram изменит структуру страницы или CDN-домены, allowlist может потребовать обновления.
- C++ helper использует простой встроенный JSON-extractor без полноценной JSON-библиотеки; входящий body ограничен 64 КБ и принимаются только нужные поля.
- В этой среде не выполнена Windows-сборка `.exe`; требуется собрать на Windows через `BUILD_MSVC.cmd`, Visual Studio или GitHub Actions.

## Проверки

- `node --check frontend/background.js`
- `node --check frontend/popup.js`
- `node --check frontend/content.js`
- статический grep по legacy-token и wildcard CORS

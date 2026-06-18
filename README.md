# Reels Clipboard Helper

Локальное Windows-приложение и расширение для Яндекс Браузера / Chromium, которое позволяет скопировать видимое фото или видео из Instagram в буфер обмена как файл, чтобы затем вставить его в мессенджер через `Ctrl + V`.

> Проект предназначен для личного использования. Используйте его только для контента, которым Вы имеете право делиться.

## Возможности

- Кнопка прямо поверх активного блока с фото или видео.
- Поддержка `/reel/`, `/reels/`, `/p/` и видимых медиа на других страницах Instagram.
- Поддержка видео и фото.
- Зелёная галочка после успешного копирования.
- Локальный Windows-helper без Python.
- Скачивание через WinINet для более стабильной работы с VPN/proxy.
- Копирование файла в буфер обмена Windows через `CF_HDROP`.
- Автоочистка временных файлов и безопасная очистка буфера.
- Сборка через Visual Studio, CMD или GitHub Actions.

## Структура проекта

```text
frontend/   — расширение для Яндекс Браузера / Chromium
server_cpp/ — нативный Windows-helper на C++
docs/       — инструкции по установке, сборке и отладке
.github/    — GitHub Actions, issue templates, PR template
```

## Быстрый запуск из исходников

### 1. Собрать helper

Откройте `x64 Native Tools Command Prompt for VS` и выполните:

```bat
cd /d путь_к_проекту\server_cpp
BUILD_MSVC.cmd
START.cmd
```

Или откройте в Visual Studio:

```text
server_cpp/ReelsClipboardHelper.sln
```

Выберите `Release | x64` и выполните `Сборка → Собрать решение`.

### 2. Скопировать token helper’а

При первом запуске helper создаёт `settings.ini` рядом с `ReelsClipboardHelper.exe` и записывает туда случайный token.
Откройте `server_cpp/dist/settings.ini` и скопируйте значение `token=` — оно понадобится в popup расширения.

### 3. Установить расширение

1. Откройте в Яндекс Браузере `browser://extensions`.
2. Включите режим разработчика.
3. Нажмите `Загрузить распакованное расширение`.
4. Выберите папку `frontend`.
5. Откройте popup расширения, вставьте token из `settings.ini` и сохраните настройки.
6. Откройте Instagram, наведитесь на фото/видео и нажмите кнопку поверх блока.

После успешного скачивания появится галочка `Скопировано`. Затем откройте мессенджер и нажмите `Ctrl + V`.

## Сборка релиза

```bat
cd server_cpp
BUILD_RELEASE.cmd
```

Готовый архив будет создан здесь:

```text
server_cpp/release/ReelsClipboard_Cpp_release.zip
```

## GitHub Actions

В проект добавлен workflow:

```text
.github/workflows/windows-build.yml
```

Он собирает helper на Windows, формирует релизный архив и прикладывает его как artifact к запуску workflow.

## Документация

- [Установка](docs/INSTALL.md)
- [Сборка](docs/BUILD.md)
- [Архитектура](docs/ARCHITECTURE.md)
- [Ошибки и отладка](docs/TROUBLESHOOTING.md)
- [История изменений](CHANGELOG.md)
- [Безопасность](SECURITY.md)
- [Security audit report](AUDIT_REPORT.md)
- [Публикация на GitHub](GITHUB_PUBLISH.md)

## Ограничения

- Helper работает только на Windows.
- Вставка через `Ctrl + V` зависит от конкретного приложения. Desktop-мессенджеры обычно подходят лучше, чем веб-версии.
- Расширение работает только с медиа, которое уже загружено и видно на странице.
- Проект не предназначен для обхода авторизации, ограничений доступа или массового сбора данных.
- Если меняете порт helper’а, обновите также `frontend/manifest.json` и проверку `helperUrl` в frontend, потому что по умолчанию разрешён только `127.0.0.1:37845`.

## Лицензия

MIT. Подробности в файле [LICENSE](LICENSE).

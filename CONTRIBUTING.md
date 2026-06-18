# Contributing

## Локальная разработка

1. Установите Visual Studio 2019/2022 с workload `Desktop development with C++`.
2. Откройте `server_cpp/ReelsClipboardHelper.sln`.
3. Соберите конфигурацию `Release | x64`.
4. Установите расширение из папки `frontend` в режиме разработчика.

## Стиль изменений

- Изменения фронтенда держать в `frontend/`.
- Изменения helper-приложения держать в `server_cpp/`.
- Не коммитить `dist/`, `release/`, временные медиафайлы и персональные настройки.
- Перед отправкой проверить, что `manifest.json` валиден, а C++ helper собирается в Release x64.

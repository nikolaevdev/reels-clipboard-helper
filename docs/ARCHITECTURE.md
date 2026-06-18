# Архитектура

```text
Instagram page
    ↓
frontend/content.js
    ↓
frontend/background.js
    ↓ HTTP 127.0.0.1:37845 + X-Reels-Token
server_cpp/ReelsClipboardHelper.exe
    ↓
Temp media file
    ↓
Windows Clipboard CF_HDROP
    ↓
Messenger Ctrl + V
```

## frontend

Расширение отвечает за поиск видимого медиа на странице Instagram, отрисовку кнопки поверх блока и передачу `mediaUrl` в локальный helper.

## server_cpp

Нативное Windows-приложение слушает `127.0.0.1`, проверяет `X-Reels-Token`, скачивает файл через WinINet, сохраняет его во временную папку и помещает путь к файлу в буфер обмена Windows как `CF_HDROP`. Helper принимает только доверенные HTTPS-ссылки Instagram/CDN, проверяет Content-Type и не следует автоматическим redirect.

## Почему нужен helper

Браузерное расширение не может надёжно положить произвольный MP4/JPG-файл в системный буфер обмена как файл. Для вставки через `Ctrl + V` в мессенджеры на Windows используется нативный формат `CF_HDROP`, поэтому нужна локальная программа.

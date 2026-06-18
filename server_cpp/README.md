# Instagram Media Clipboard Helper C++

Нативный Windows-helper без Python. Он принимает ссылку на MP4 от расширения, скачивает видео во временную папку и кладёт файл в системный буфер обмена Windows как `CF_HDROP`.

## Сборка через CMD

```bat
BUILD_MSVC.cmd
```

или:

```bat
BUILD_MINGW.cmd
```

## Сборка через Visual Studio

Откройте:

```text
ReelsClipboardHelper.sln
```

Выберите:

```text
Release | x64
```

И выполните сборку решения.

Готовый файл:

```text
dist\ReelsClipboardHelper.exe
```

## Запуск

```bat
START.cmd
```

Если `.exe` ещё не собран, `START.cmd` попробует собрать его через MSVC.

## Релизный архив

```bat
BUILD_RELEASE.cmd
```

Результат:

```text
release\ReelsClipboard_Cpp_release.zip
```

## Настройки

Файл настроек находится рядом с `.exe`:

```text
dist\settings.ini
```

Основные параметры:

```ini
[server]
host=127.0.0.1
port=37845
token=change-this-token

[cleanup]
temp_max_age_hours=24
clipboard_auto_clear_minutes=10
```

Буфер обмена очищается только если там всё ещё находится файл, созданный helper'ом.


## v1.3: исправление скачивания через VPN/proxy

В C++ helper скачивание переведено на WinINet с `INTERNET_OPEN_TYPE_PRECONFIG`. Это ближе к поведению браузера/Python и лучше работает, когда VPN-приложение поднимает системный proxy или использует пользовательские интернет-настройки Windows. Также добавлен браузерный User-Agent и более подробные ошибки CDN/WinINet.


### v1.4
Endpoint `/clip` принимает `mediaUrl` и `mediaType` (`video`, `image`). Старое поле `videoUrl` сохранено для совместимости.

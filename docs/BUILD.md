# Сборка

## Visual Studio

Откройте:

```text
server_cpp/ReelsClipboardHelper.sln
```

Выберите:

```text
Release | x64
```

Выполните:

```text
Сборка → Собрать решение
```

Результат появится в:

```text
server_cpp/dist/ReelsClipboardHelper.exe
```

## CMD + MSVC

Откройте `x64 Native Tools Command Prompt for VS` и выполните:

```bat
cd /d путь_к_проекту\server_cpp
BUILD_MSVC.cmd
```

## Релизный архив

```bat
cd server_cpp
BUILD_RELEASE.cmd
```

Архив будет создан здесь:

```text
server_cpp/release/ReelsClipboard_Cpp_release.zip
```

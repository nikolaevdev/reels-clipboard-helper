# Публикация на GitHub

## Вариант 1. Через CMD-скрипты

1. Создайте пустой репозиторий на GitHub.
2. Распакуйте этот проект.
3. Запустите:

```bat
INIT_GIT.cmd
```

4. Затем запустите:

```bat
PUSH_TO_GITHUB.cmd
```

5. Вставьте URL репозитория, например:

```text
https://github.com/username/reels-clipboard-helper.git
```

## Вариант 2. Вручную через терминал

```bat
git init
git branch -M main
git add .
git commit -m "Initial Reels Clipboard project"
git remote add origin https://github.com/username/reels-clipboard-helper.git
git push -u origin main
```

## Проверка GitHub Actions

После push откройте вкладку `Actions` в GitHub-репозитории. Workflow `Windows build` должен собрать helper и приложить релизный ZIP как artifact.

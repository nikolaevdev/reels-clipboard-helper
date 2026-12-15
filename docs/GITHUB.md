# Публикация на GitHub

Создайте пустой репозиторий (без README), распакуйте архив и откройте терминал в папке с README.md. Замените `YOUR_ACCOUNT` и `YOUR_REPOSITORY` своими значениями.

```bash
git init -b main
git add .
git commit -m "Reels Clipboard 3.0.0"
git remote add origin https://github.com/YOUR_ACCOUNT/YOUR_REPOSITORY.git
git push -u origin main
```

Проверьте Actions → Windows build. Только после успешной сборки:

```bash
git tag v3.0.0
git push origin v3.0.0
```

В Actions должен пройти build и release; в Releases появятся файлы. При сбое release проверьте права GitHub Actions на создание релиза. Повторный запуск release после успешной публикации может завершиться ошибкой «already exists»; не перезаписывайте опубликованный релиз молча, выпускайте новую версию.

Для публичного доступа и обновлений userscript репозиторий/релизы должны быть публичными. В private-репозитории пользователю потребуется доступ, а автоматическое обновление может не работать. Не включайте в репозиторий скачанные медиа, cookies, токены, личные данные и каталоги сборки. После первого успешного build рекомендуется добавить сгенерированный `Cargo.lock` из артефакта в `host/Cargo.lock` и перейти на `cargo ... --locked` в CI для воспроизводимости.

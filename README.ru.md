# Davflare

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · **Русский**

**Файлы и закладки в вашем собственном облаке.**

Разверните Davflare на Cloudflare Workers и R2. Синхронизируйте файлы по WebDAV или сохраняйте закладки и ищите их локально в расширении браузера.

[Официальный сайт](https://davflare.com/ru/) · [Демонстрация](https://davflare.com/ru/demo/) · [Инструкция](https://davflare.com/ru/deploy/) · [Скачать](https://github.com/fanchenggang/Davflare/releases/latest)

**Руководства**　[Запуск на R2](https://davflare.com/ru/guides/deploy-cloudflare-workers/) · [Подключение rclone](https://davflare.com/ru/guides/webdav-server/) · [Синхронизация Obsidian](https://davflare.com/ru/guides/obsidian-remotely-save/) · [Закладки Chrome и Edge](https://davflare.com/ru/guides/webdav-bookmark-sync/) · [Ошибки WebDAV](https://davflare.com/ru/guides/webdav-errors/)

**Стоимость хранения**　[Калькулятор R2](https://davflare.com/ru/guides/r2-storage-costs/) · [Сравнение R2 и Amazon S3](https://davflare.com/ru/guides/r2-vs-s3/)

**Файлы и ИИ**　[Ограничить доступ одной папкой](https://davflare.com/ru/ai-drive/) · [Проверить переименование через MCP или CLI](https://davflare.com/ru/guides/ai-file-organization/)

## Быстрый старт

Установите Git и Node.js 24 и выполняйте команды в корне проекта. Данные хранятся в выбранном вами закрытом хранилище. Хранение и запросы могут быть платными.

### Cloudflare Workers + R2

Включите R2, привяжите закрытый бакет как `BUCKET`, задайте секреты `WEBDAV_USERNAME` и `WEBDAV_PASSWORD`. После развёртывания войдите в `/#/setup` и проверьте загрузку и скачивание.

По умолчанию используются Workers + R2. Для существующих проектов Pages и хранилищ только с R2 ничего менять не нужно. Для ускорения поиска достаточно D1. Если в бакет пишут другие инструменты, Worker может получать уведомления R2 через Cloudflare Queues. [Настройка синхронизации индекса](docs/worker-index-sync.md)

[Инструкция](https://davflare.com/ru/guides/deploy-cloudflare-workers/) · [Cloudflare Workers](https://deploy.workers.cloudflare.com/?url=https://github.com/fanchenggang/Davflare)

### Cloudflare Pages

Проверьте сборку локально. Замените имена проекта и бакета в мастере. Используйте `--apply` только после проверки.

```sh
npm ci
npm run deploy:guided -- --check-build --project=my-davflare --bucket=my-davflare
```

[Инструкция](docs/self-host.md#cloudflare-pages)

### Docker + S3

Подготовьте отдельный закрытый бакет и создайте `deployment/.env` по инструкции. Проверьте `http://localhost:8080` перед открытием доступа по HTTPS.

[Инструкция](https://davflare.com/ru/guides/docker-s3/)

## Расширение для браузера

Распакуйте обычную версию `davflare-extension.zip` или вариант с заменой новой вкладки `davflare-bookmark-newtab.zip`. Включите режим разработчика на `chrome://extensions/` и загрузите папку с `manifest.json` как распакованное расширение.

Выберите локальный режим в настройках. Сохраните открытую страницу через `Alt+Shift+S` и найдите её через `Alt+Shift+F`. Данные хранятся в профиле браузера. До удаления расширения или очистки данных экспортируйте JSON.

[Расширение для браузера](extension/README.ru.md) · [Конфиденциальность](docs/extension-privacy.ru.md)

### Отдельный WebDAV

Введите полный корневой адрес HTTPS. `/webdav/` не добавляется. Нужны Basic, MKCOL, ETag и условная запись. На всех устройствах используйте один аккаунт и папку.

[Синхронизация](https://davflare.com/ru/guides/webdav-bookmark-sync/) · [rclone](https://davflare.com/ru/guides/webdav-server/)

## Помощь и поддержка

Проверьте адрес, разрешения и учётные данные. При сообщении об ошибках скройте личные адреса, имена файлов и ключи. Все функции бесплатны, поддержка добровольна.

[Сообщить об ошибке](https://github.com/fanchenggang/Davflare/issues) · [Поддержать](https://davflare.com/sponsor/?lang=ru) · [MIT](https://github.com/fanchenggang/Davflare/blob/main/LICENSE)

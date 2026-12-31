# Davflare · Расширение для браузера

[English](README.md) · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [Deutsch](README.de.md) · **Русский**

← [Davflare](../README.ru.md) · [Официальный сайт](https://davflare.com/ru/) · [Демонстрация](https://davflare.com/ru/demo/) · [Инструкция](https://davflare.com/ru/deploy/) · [Скачать](https://github.com/fanchenggang/Davflare/releases/latest)

## Установка и локальный режим

Распакуйте обычную версию `davflare-extension.zip` или вариант с заменой новой вкладки `davflare-bookmark-newtab.zip`. Включите режим разработчика на `chrome://extensions/` и загрузите папку с `manifest.json` как распакованное расширение.

Выберите локальный режим в настройках. Сохраните открытую страницу через `Alt+Shift+S` и найдите её через `Alt+Shift+F`. Данные хранятся в профиле браузера. До удаления расширения или очистки данных экспортируйте JSON.

## Davflare

Включите R2, привяжите закрытый бакет как `BUCKET`, задайте секреты `WEBDAV_USERNAME` и `WEBDAV_PASSWORD`. После развёртывания войдите в `/#/setup` и проверьте загрузку и скачивание.

[Инструкция](https://davflare.com/ru/guides/deploy-cloudflare-workers/)

## Отдельный WebDAV

Введите полный корневой адрес HTTPS. `/webdav/` не добавляется. Нужны Basic, MKCOL, ETag и условная запись. На всех устройствах используйте один аккаунт и папку.

[Синхронизация](https://davflare.com/ru/guides/webdav-bookmark-sync/)

## Разрешения и приватность

Расширение читает адреса и заголовки вкладок и локально проверяет наличие закладок. Для работы с закладками Chrome нужно отдельное разрешение. Панель, снимки и проверка ссылок используют разрешённые сайты. Права можно отозвать в Chrome. Разработчик не получает аналитику или рекламные данные. Данные не продаются и не используются для рекламы, оценки кредитоспособности и посторонних целей.

[Конфиденциальность](../docs/extension-privacy.ru.md) · [Chrome Web Store](https://github.com/fanchenggang/Davflare/blob/extension-privacy/docs/extension-privacy.md)

## Помощь и поддержка

Проверьте адрес, разрешения и учётные данные. При сообщении об ошибках скройте личные адреса, имена файлов и ключи. Все функции бесплатны, поддержка добровольна.

[Сообщить об ошибке](https://github.com/fanchenggang/Davflare/issues) · [Поддержать](https://davflare.com/sponsor/?lang=ru) · [MIT](https://github.com/fanchenggang/Davflare/blob/main/LICENSE)

# Личный диск с Docker Compose и S3

Разверните Davflare на своём сервере и проверьте сохранность файлов до открытия внешнего доступа.

## Подготовьте хранилище

Установите Docker Compose. Создайте пустой закрытый бакет и отдельные ключи. Проверьте условную запись, загрузку частями, чтение диапазонов, списки и метаданные.

## Настройте и запустите

Создайте `deployment/.env` с доступом только для себя. Замените значения из примера. Для стандартного AWS опустите `S3_ENDPOINT`, настройте адресацию по требованиям провайдера. Не добавляйте файл в Git. Запустите команды из корня проекта.

```ini
WEBDAV_USERNAME=replace-user
WEBDAV_PASSWORD=replace-with-a-unique-password
S3_BUCKET=replace-bucket
S3_ENDPOINT=https://s3.example.com
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=replace-id
AWS_SECRET_ACCESS_KEY=replace-secret
S3_PATH_STYLE=true
```

```sh
docker compose up -d --build
docker compose ps
```

## Проверьте данные

Загрузите пробный файл на `http://localhost:8080`. После завершения выполните `docker compose restart`, войдите заново и сравните скачанный файл. При сбое проверьте `S3_BUCKET` и ключи. Смена бакета не переносит данные.

## Подключитесь извне

По умолчанию доступ локальный. Настройте HTTPS на обратном прокси, сохраните заголовок Host, добавьте `PUBLIC_ORIGIN=https://drive.example.com` и повторите запуск.

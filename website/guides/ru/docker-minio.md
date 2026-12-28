# Подключение Docker Compose к существующему бакету MinIO

Подключите Davflare к S3 API MinIO и проверьте доступность файла после перезапуска.

## Подготовьте закрытый бакет

По [инструкции Compose](../docker-s3/) создайте пустой закрытый бакет и ключ с ограниченными правами. Укажите доступный из контейнера [адрес S3 API](https://docs.min.io/aistor/administration/console/). У консоли другой адрес.

## Задайте адрес

Сохраните данные входа, ключи и регион в `deployment/.env`. Замените адрес и бакет в примере. localhost указывает на сам контейнер.

```ini
S3_ENDPOINT=https://s3.example.com
S3_BUCKET=davflare-test
S3_PATH_STYLE=true
```

## Проверьте хранение

Выполните команды в корне проекта. Загрузите файл через `http://localhost:8080` и проверьте бакет. После `docker compose restart davflare` скачайте и сравните файл. Если пришёл HTML, проверьте адрес API и маршрут прокси.

```sh
docker compose up -d --build
docker compose ps
```

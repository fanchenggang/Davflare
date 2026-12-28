# Как подключить WebDAV через rclone в Windows и macOS

Откройте файлы в Проводнике или Finder. Для проверки подключите диск только для чтения.

## Проверьте подключение

[Настройте rclone](../webdav-server/) и выполните `rclone lsf davflare:`. Устраните [ошибки подключения](../webdav-errors/) до установки драйвера.

## Windows и WinFsp

Установите WinFsp по [инструкции](https://rclone.org/commands/rclone_mount/). Выберите свободную букву диска и запустите команду в сеансе пользователя Проводника.

```powershell
rclone mount davflare: X: --read-only
```

## macOS и macFUSE

Используйте сборку rclone с поддержкой монтирования и macFUSE. Создайте пустой каталог. Если он существует, замените имя в обеих командах.

```sh
mkdir "$HOME/Davflare-test" &&
  rclone mount davflare: "$HOME/Davflare-test" --read-only
```

## Проверка и отключение

Оставьте терминал открытым и сравните небольшой файл с веб-версией. Закройте файл и нажмите Ctrl+C в терминале. Диск исчезнет, а файл останется на сервере.

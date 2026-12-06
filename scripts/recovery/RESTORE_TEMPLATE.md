# Восстановление GPM

Эта копия содержит реальные данные клиентов и секреты. Архив зашифрован AES-256-GCM. Файл GPM-recovery-key.txt храните отдельно от архива; без него восстановление невозможно. Не загружайте ключ или расшифрованную копию в публичные сервисы. Скопируйте архив на другой носитель, а ключ — отдельно в надёжное место. Одна локальная копия не защищает от потери компьютера.

## Что сохранено

- Свежий согласованный снимок рабочей PostgreSQL: все доступные таблицы магазина и история Prisma, идентификаторы, связи, товары, категории, цвета, переводы, заказы, остатки, настройки.
- Supabase Auth: пользователи с хешами паролей, identities, профили и роли; схема колонок и версии миграций, MFA/SSO/WebAuthn-данные (если они есть). Auth зашифрован в Supabase до выгрузки. Активные сессии, refresh-токены и одноразовые токены намеренно не восстанавливаются.
- Все текущие изображения типа image/upload из Cloudinary, карта URL/public_id и локальные исходные фотографии. В Supabase Storage на момент снимка объектов нет.
- Код, lockfile, PostgreSQL/SQLite-схемы и миграции, public, Google-подтверждение, wrangler.jsonc и готовый .open-next Worker. Приватные настройки — отдельно зашифрованы внутри архива.
- Зашифрованный логический снимок локальной SQLite. Это самостоятельная старая локальная база, не зеркало текущей облачной.

Снимок базы магазина проверен настоящим восстановлением в отдельную PostgreSQL 17: все строки всех таблиц сравнены по SHA-256. Копия Auth расшифрована только в памяти и проверена по структуре и количеству записей. Восстановление входа в новый живой Supabase-проект не проверялось. Содержимое всего архива проверено расшифровкой, распаковкой и проверкой SHA-256 каждого файла.

## 1. Открыть архив

Нужен Node.js 22/24 и tar (на macOS установлен). Работайте в закрытом локальном каталоге.

```sh
node restore-backup.mjs --archive GPM-full-backup.enc --key-file GPM-recovery-key.txt --output recovered.tar.gz --extract recovered
```

Команда проверяет подлинность архива до распаковки и сверяет manifest.json. Не используйте непроверенный архив. Корневой restore-backup.mjs также умеет открывать отдельные зашифрованные компоненты:

```sh
node restore-backup.mjs --archive recovered/database/store.dump.enc --key-file GPM-recovery-key.txt --output store.dump
```

## 2. Вернуть базу магазина

Сначала остановите приём заказов или направьте сайт на техническую страницу. При подозрении на взлом отзовите сессии и смените скомпрометированные ключи. Восстанавливайте в НОВУЮ пустую PostgreSQL 17 или новее; не перезаписывайте рабочую базу с новыми заказами.

Задайте PGHOST, PGPORT, PGUSER, PGDATABASE и PGPASSWORD в защищённом окружении (пароль не вставляйте в команды или чат). Для Supabase используйте session pooler либо прямое подключение, verify-full и CA Supabase. Пример после задания переменных:

```sh
pg_restore --dbname "$PGDATABASE" --no-owner --no-acl --exit-on-error store.dump
```

Сверьте таблицы с recovered/database/table-checksums.json и отчётом restore-check.json. Создайте/перенастройте Hyperdrive на восстановленную базу, сохраните проверку TLS, отключённый query cache и лимит соединений. Пароль роли из архива после взлома нужно заменить.

## 3. Вернуть Auth и приватные параметры

Если прежний Supabase Auth цел, сохраните прежний проект и пользователей. При утрате проекта создайте новый Supabase с совместимой Auth-схемой. Подключённый рабочий gpm_store_worker не имеет права восстанавливать auth; нужен владелец базы. Никогда не выдавайте браузеру service_role или права владельца.

Проверка зашифрованных компонентов без записи секретов:

```sh
node recovered/project/scripts/recovery/unpack-private.mjs --backup-root recovered --key-file GPM-recovery-key.txt
```

Получение конфигурации и SQL восстановления аккаунтов в новый закрытый каталог:

```sh
node recovered/project/scripts/recovery/unpack-private.mjs --backup-root recovered --key-file GPM-recovery-key.txt --output recovered-private --apply-private
```

В recovered-private/project находятся прежние .env-файлы и служебные параметры. Не применяйте их вслепую к другой среде: обновите host, пароль, ключи, Supabase URL/publishable key и домен. SQL из recovered-private/auth-restore.sql сохраняет UUID, identities, хеши паролей и ADMIN/CUSTOMER-роли. До его применения создайте public.gpm_profiles из recovered/project/supabase/auth-schema.sql. SQL специально отказывается работать, если auth.users или gpm_profiles уже содержат записи. Владелец БД должен проверить совместимость колонок Auth и выполнить SQL сначала в отдельном тестовом проекте. Аккаунты сохраняют старые пароли, но старые сеансы входа не возвращаются. В этой копии MFA/SSO/WebAuthn-таблицы пусты; при их непустом состоянии нужен отдельный план восстановления.

Секреты платформы Supabase (JWT signing keys, provider OAuth secrets, SMTP и настройки Dashboard) доступный connector не экспортирует. Для прежнего проекта они остаются у Supabase; для нового проекта их нужно заново настроить. Адреса Auth: Site URL https://gpmbags.online; разрешите /auth/callback?next=/account, /auth/callback?next=/reset-password, /auth/callback и /auth/confirm. Письма заказов Resend на момент резервирования не подключены.

## 4. Вернуть фотографии

Если Cloudinary цел, существующие ссылки можно сохранить. Если изображения удалены, загрузите файлы из recovered/images/cloudinary с исходными public_id из cloudinary-map.json в тот же cloud, без перезаписи сохранившихся изображений. Manifest содержит SHA-256 и размер каждого файла. Локальные исходники — recovered/images/local, статические изображения — recovered/project/public/images.

Если cloud сменился, сохраните карту old URL → new secure_url и обновите ВСЕ связанные поля в восстановленной базе: ProductImage.url, Category.image, ProductVariant.imageUrl и gallery, StoreSetting.value и остальные вложенные значения настроек. Не меняйте идентификаторы товаров/вариантов. Проверьте каждый URL. Это работа администратора при восстановлении, не автоматическая запись в текущий Cloudinary. API-ключи берите из recovered-private/project/.env.migration или создайте новые после взлома.

## 5. Поднять сайт

```sh
cd recovered/project
pnpm install --frozen-lockfile
pnpm db:generate
```

Восстановите/обновите .env.cloudflare. Production runtime secrets задайте заново через wrangler secret put или закрытый JSON для secret bulk. Не публикуйте приватные файлы в Git. Настройте Hyperdrive binding в wrangler.jsonc на восстановленную базу. Убедитесь, что APP_URL=https://gpmbags.online.

```sh
pnpm cf:build
pnpm cf:dry-run:production
pnpm cf:deploy:production --confirm-production
```

Текущий домен использует Workers Route gpmbags.online/* в Cloudflare-зоне. Информация DNS — recovered/dns.json. При сохранении того же аккаунта/зоны маршрут и domain registration останутся. Если зона потеряна, восстановите её, nameservers в Spaceship, proxied DNS и маршрут к Worker. Резервная копия не заменяет доступ к аккаунтам Cloudflare, Spaceship, Supabase, Cloudinary и Google; храните их данные восстановления отдельно.

Проверьте: главную, каталог, категории, каждый цвет и фото, RU/EN/RO, вход владельца и админку, корзину, MDL, доставку, заказ без дубля, остатки, robots.txt, sitemap.xml и Google HTML-файл. Только после проверки переключайте посетителей на восстановленный экземпляр. Если после даты копии появились новые заказы, их нужно сохранить отдельно перед откатом.

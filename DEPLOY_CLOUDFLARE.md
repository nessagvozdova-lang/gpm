# Публикация GPM в Cloudflare Workers

29 ноября 2026 года магазин опубликован с разрешения владельца на https://gpm-store.nessagvozdova.workers.dev. Все 15 production-миграций применены, 380 записей перенесены и сравнены по полям, 45 фотографий сохранены в Cloudinary. Команды ниже предназначены также для повторного развёртывания; не запускайте все этапы заново без проверки актуальности снимка. Локальная SQLite и облачная база автоматически не синхронизируются. Владелец купил gpmbags.online в Spaceship; зона Cloudflare активна, магазин подключён через production Workers Route gpmbags.online/* поверх существующей proxied DNS-записи.

## Выбранный способ

Используется Next.js 16.4.5 с закреплённым OpenNext 1.20.19 и Wrangler 4.169.1. Версии зафиксированы в `package.json` и `pnpm-lock.yaml`. Cloudflare рекомендует vinext для новых приложений. Для этого существующего магазина выбран адаптер OpenNext, который сохраняет установленный Next.js, серверные маршруты, React и Supabase SSR. Переход на другое исполнение Next.js потребовал бы отдельной проверки приложения.

Официальные источники, проверенные при подготовке

- [Руководство Cloudflare по OpenNext](https://developers.cloudflare.com/workers/framework-guides/web-apps/opennext/)
- [Совместимость OpenNext](https://opennext.js.org/cloudflare)
- [Собственный Worker](https://opennext.js.org/cloudflare/howtos/custom-worker)
- [Prisma 6 в Workers](https://www.prisma.io/docs/orm/v6/prisma-client/deployment/edge/deploy-to-cloudflare)
- [Переменные и секреты Workers](https://developers.cloudflare.com/workers/configuration/secrets/)
- [Адреса возврата Supabase](https://supabase.com/docs/guides/auth/redirect-urls)

Поддержка Node.js Proxy в OpenNext экспериментальная. В локальном Workers требуется проверить не только сборку, но и вход, обновление сессии, закрытые страницы и API. Проверки подготовки описаны в конце документа. После обновления Next.js, OpenNext или Wrangler повторяйте их.

`cloudflare/worker.mjs` создаёт отдельный контекст PostgreSQL для каждого запроса и закрывает клиент после завершения потокового ответа. Prisma генерируется с `engineType = "client"` в отдельный пакет `node_modules/@gpm/prisma-cloudflare` и используется с адаптером `@prisma/adapter-pg`. Next оставляет этот пакет внешним, чтобы OpenNext выбрал его экспорт `workerd`, а Wrangler включил готовый WebAssembly-компилятор запросов. Стандартный SQLite-клиент не заменяется. Нативный движок Prisma в Worker не используется. PostgreSQL нужен отдельно, Cloudflare D1 здесь не подходит. В обычной локальной разработке остаются SQLite и штатный Prisma Client.

Изображения в Workers загружаются в Cloudinary. Проверка размера, формата и разрешения выполняется без Sharp, полное декодирование выполняет Cloudinary. `next/image` работает с `unoptimized` в облачной сборке. Отдельный платный сервис Cloudflare Images не требуется. Изображения передаются в исходном разрешении, поэтому большие исходники следует подготовить для веба до загрузки. Локальный режим сохраняет Sharp.

Встроенный ISR-кеш не подключён. Страницы магазина динамические, персональные данные и API не следует кешировать правилами Cache Everything. R2 и Durable Objects для этой конфигурации создавать не нужно. Файловая система Worker не служит постоянным хранилищем товаров или фото. Статические файлы из `public` включаются в assets каждой публикации. Загруженные через админку фото хранятся в Cloudinary.

## 1. Подготовка компьютера

Откройте терминал в проекте.

```sh
cd /Users/nessagvozdova/Documents/ChatGPT/gpm/gpm-store
node --version
pnpm --version
pnpm install --frozen-lockfile
```

Используйте актуальный Node.js 22 LTS или новее, совместимый с установленным Next.js, и pnpm 11.25.0. При отсутствии pnpm установите закреплённую версию через Corepack или официальный установщик pnpm. npm и другой lockfile для этого проекта не нужны.

Для облачной резервной копии нужны `pg_dump` и `pg_restore` не старше версии целевой PostgreSQL. На macOS их можно установить через `brew install libpq`, затем добавить каталог `bin` установленного libpq в PATH. На другом компьютере используйте PostgreSQL client tools. Скрипт принимает абсолютный путь `PG_DUMP_BIN`, если `pg_dump` отсутствует в PATH. Без успешной резервной копии запись данных и миграции через подготовленные команды не начнутся.

Не запускайте `db:seed`, `setup`, SQLite-миграции или `prisma migrate reset` на облачной базе. Они не предназначены для публикации реальных данных.

## 2. Авторизация и ресурсы

```sh
pnpm exec wrangler login
pnpm exec wrangler whoami
```

В Cloudflare нужен аккаунт с доступом к Workers. Подготовлены отдельные имена `gpm-store-staging` и `gpm-store`. Они создаются первой публикацией соответствующего окружения. Для сборки вход в Cloudflare не нужен. При нескольких аккаунтах задайте `CLOUDFLARE_ACCOUNT_ID` вне репозитория. Для CI вместо браузерного входа используйте ограниченный API token с правом Workers Scripts Edit и нужным доступом к домену.

Подготовьте отдельную тестовую PostgreSQL и затем рабочую PostgreSQL. Можно использовать базу существующего Supabase или отдельный PostgreSQL. Сохраняйте текущий проект Supabase Auth, чтобы существующие пользователи и их UUID продолжали работать. Перенос `auth.users` в новый проект Supabase этими скриптами не выполняется.

Для Workers с Supabase используйте настроенный Hyperdrive: его origin — прямой адрес PostgreSQL, порт 5432, verify-full и CA Supabase. Прямой Supabase URL без Hyperdrive отклоняется серверным кодом Workers. Для локальных миграций и `pg_dump` нужен прямой адрес или session pooler, а не transaction pooler на порту 6543. Если пароль содержит специальные символы, кодируйте их в URL. Не отключайте проверку TLS для устранения ошибок сертификата.

Рабочая роль Prisma должна иметь серверный доступ к commerce-таблицам. Политики проекта запрещают доступ браузерным ролям `anon` и `authenticated`. Publishable key Supabase не заменяет строку подключения PostgreSQL. Commerce-таблицы принадлежат отдельному gpm_store_worker; пароль origin хранится в Hyperdrive, а локальная копия для административных команд — в закрытых файлах вне репозитория.

Создайте или выберите Cloudinary cloud в Dashboard → Settings → API Keys. Лучше использовать разные clouds для staging и production, чтобы тестовые фотографии не смешивались с рабочими. Создайте Resend API key и подтвердите отправляющий домен, если нужны письма о заказах.

Для текущего Supabase настроен Hyperdrive с binding `HYPERDRIVE` в production, проверкой TLS verify-full и публичным корневым сертификатом Supabase. Он подключается напрямую к PostgreSQL под отдельным `gpm_store_worker`. Кеш запросов отключён, максимум соединений Hyperdrive равен 5. Пароль соединения хранится в Hyperdrive. Локальная разработка остаётся на SQLite. Локальные миграции и перенос используют проверенное session-pooler подключение из `.env.migration`.

## 3. Переменные окружения

```sh
cp .env.cloudflare.example .env.cloudflare
cp .dev.vars.example .dev.vars
cp .env.migration.example .env.migration
chmod 600 .env.cloudflare .dev.vars .env.migration
```

Заполните их вручную. Значения из шаблонов не являются рабочими учётными данными. `.env` локальной SQLite оставьте на месте.

| Переменная | Когда нужна | Где получить |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | При сборке и в runtime | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | При сборке и в runtime, это публичный ключ | Supabase → API Keys → Publishable key |
| `APP_URL` | При сборке и в runtime, точный HTTPS origin сайта | Адрес staging Worker или собственный домен |
| `DATABASE_URL` | Локальный Workers preview или другая PostgreSQL без Hyperdrive | Для текущего Supabase production вместо него используется binding HYPERDRIVE |
| `MIGRATION_DATABASE_URL` | Только локальные команды переноса и миграций | Прямой адрес или session pooler целевой базы |
| `CLOUDINARY_CLOUD_NAME` | Runtime и перенос изображений, имя публично | Cloudinary dashboard |
| `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Runtime и перенос, хранить как secrets | Cloudinary API Keys |
| `RESEND_API_KEY`, `EMAIL_FROM` | Runtime, отправка уведомлений | Resend и подтверждённый адрес отправителя |
| `ALLOW_COD` | Runtime, уже `true` в конфигурации | Оплата при получении разрешена |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Только runtime, необязательно | Stripe dashboard, только если подключена оплата картой |
| `OPENAI_API_KEY` | Только runtime, необязательно | Только для существующей дополнительной функции перевода в админке |
| `PG_DUMP_BIN` | Только локальный перенос, при нестандартном PATH | Путь к PostgreSQL client tools |

Ручной ввод русского, румынского и английского не зависит от OpenAI. Ключ OpenAI для публикации не требуется. Service role key Supabase приложению сейчас не нужен. Не добавляйте его в публичные переменные.

`.env.cloudflare` содержит только публичные параметры сборки. Скрипт сборки исключает ключи платежей, почты и Cloudinary из окружения дочерней сборки. Приватные значения не записываются в `next.config.ts` или `wrangler.jsonc`.

`.dev.vars` нужен исключительно локальному Workers preview. Он не публикуется автоматически как набор secrets. `.env.migration` читается исключительно подготовленными командами переноса. Эти файлы, SQLite, резервные копии и build outputs исключены из Git. Перед передачей проекта проверьте также содержимое архивов, а не только Git.

Для каждого облачного окружения задайте секреты отдельно. Следующая команда запрашивает значение интерактивно, поэтому пароль не попадает в историю терминала.

```sh
pnpm exec wrangler secret put DATABASE_URL --env staging
pnpm exec wrangler secret put APP_URL --env staging
pnpm exec wrangler secret put NEXT_PUBLIC_SUPABASE_URL --env staging
pnpm exec wrangler secret put NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY --env staging
pnpm exec wrangler secret put CLOUDINARY_CLOUD_NAME --env staging
pnpm exec wrangler secret put CLOUDINARY_API_KEY --env staging
pnpm exec wrangler secret put CLOUDINARY_API_SECRET --env staging
pnpm exec wrangler secret put RESEND_API_KEY --env staging
pnpm exec wrangler secret put EMAIL_FROM --env staging
```

Повторите с `--env production` и рабочими значениями только на этапе подтверждённого запуска. Production secrets настраиваются на этапе согласованного запуска. Staging secrets используются только с тестовыми ресурсами. Если Worker ещё не существует, Wrangler может предложить создать его. Не публикуйте магазин посетителям до заполнения обязательных secrets. Сборочный и runtime Supabase должны совпадать.

## 4. Резервная копия текущего магазина

Перед окончательным переносом временно прекратите изменения товаров и приём заказов в старой версии. Иначе изменения после снимка не попадут в облако. Это не двусторонняя синхронизация.

```sh
pnpm deploy:backup
```

Команда печатает абсолютный путь созданной папки. Сохраните его в переменной, подставив реальный путь из вывода.

```sh
GPM_BACKUP='/absolute/path/from/backup/output'
```

Внутри находятся согласованный SQLite-снимок `store.db`, все таблицы в `snapshot.json`, контрольные суммы `backup.json` и копии используемых локальных фото в `photos`. Исходный SQLite не меняется. Каталог защищён правами доступа. Скопируйте его на отдельный зашифрованный носитель. В нём есть персональные данные покупателей.

При подготовке создана копия `.data/deploy-backups/2026-11-29T15-17-14.853Z` с 378 записями и 45 фотографиями. Для реального запуска создайте свежую копию, поскольку магазин может измениться.

## 5. Репетиция переноса без облака

```sh
pnpm deploy:test:safety
pnpm deploy:test --backup "$GPM_BACKUP"
```

Команда запускает новую изолированную PostgreSQL локально на порту 6544, применяет все существующие PostgreSQL-миграции, переносит копию записей, сравнивает поля, повторяет перенос и проверяет отказ при конфликте. Создаёт только тестовые ссылки Cloudinary в памяти. Ничего не загружает и не подключается к облачной базе. В конце удаляет временную PostgreSQL. Для другого порта добавьте `--port 6545`. На других ОС embedded-postgres может потребовать разрешения postinstall для своей платформы. Не включайте произвольные посторонние install scripts.

## 6. Миграции целевой PostgreSQL

Сначала в `.env.migration` укажите тестовую базу. Проверка статуса не изменяет таблицы.

```sh
pnpm deploy:migrate
```

Код возврата может быть ненулевым, если есть ещё неприменённые миграции. Для применения на staging выполните следующую команду.

```sh
pnpm deploy:migrate --apply --environment staging
```

Она сначала делает `pg_dump` в `.data/postgresql-backups`, затем выполняет `prisma migrate deploy --schema prisma/postgresql/schema.prisma`. Используются существующие 15 PostgreSQL-миграций, история не заменяется. Никакого `db push` или reset нет. Перед записью в рабочую базу нужно отдельное подтверждение владельца и явный флаг.

```sh
pnpm deploy:migrate --apply --environment production --confirm-production
```

Имя окружения является защитой от случайного запуска, оно не переключает адрес автоматически. Всегда проверяйте, какой адрес указан в `.env.migration`. При существующих commerce-таблицах без `_prisma_migrations` остановитесь и выполните отдельный аудит схемы. Не помечайте миграции применёнными вслепую.

При сохранении текущего проекта Supabase Auth его `gpm_profiles`, триггеры и роли остаются. Если Auth настраивается в чистом тестовом Supabase, отдельно изучите и примените существующие `supabase/auth-schema.sql` и `supabase/owner-provisioning.sql` через SQL Editor. Роль администратора назначайте только нужному подтверждённому пользователю по существующей инструкции проекта. Commerce-миграции не создают и не переносят пользователей Supabase Auth.

## 7. Перенос фотографий и данных

Заполните Cloudinary в `.env.migration`. Сначала получите только план загрузки фото.

```sh
pnpm deploy:photos --backup "$GPM_BACKUP"
```

Для загрузки в выбранный тестовый Cloudinary выполните следующую команду.

```sh
pnpm deploy:photos --backup "$GPM_BACKUP" --apply --environment staging
```

Фото загружаются под детерминированными public IDs `gpm-migrated/<sha256>`, с `overwrite=false`. После каждого файла сохраняется `cloudinary-map.json` внутри копии. Повторный запуск продолжает работу по карте и не создаёт новые ID. При обрыве между загрузкой и сохранением карты Cloudinary получает тот же ID. Не удаляйте карту после переноса и не используйте её с другим Cloudinary cloud.

Команда переносит все используемые загруженные фото из `/images/catalog/…`, включая ссылки внутри JSON, галерей вариантов, настроек главной и обложек категорий. Статические файлы из `public/images` остаются в Workers assets, их не нужно вручную загружать в Cloudinary. Уже существующие внешние Cloudinary URL сохраняются.

После загрузки всех фото проверьте план данных.

```sh
pnpm deploy:data --backup "$GPM_BACKUP"
```

План выполняет только чтение PostgreSQL и проверяет совпадение существующих первичных ключей. Для записи в тестовую базу выполните следующие команды.

```sh
pnpm deploy:data --backup "$GPM_BACKUP" --apply --environment staging
pnpm deploy:verify --backup "$GPM_BACKUP"
```

Перед записью `deploy:data` обязательно сохраняет отдельный `pg_dump`. Все строки добавляются одной транзакцией с блокировкой от параллельного запуска этого же переноса. Существующие совпадающие строки пропускаются. Отличающаяся строка с тем же первичным ключом останавливает перенос. Другие ограничения уникальности также откатывают всю транзакцию. Существующие данные не перезаписываются и не удаляются.

Сохраняются ID, даты, цены в банях MDL, внешние ключи, `Product.categoryId`, связь `_ProductCategories`, варианты и второй оттенок, галереи, фотографии, остатки, переводы, настройки страниц, заказы, корзины и ссылки `supabaseId`. Меняются только локальные ссылки на перенесённые фотографии во всех текстовых и JSON-полях. Проверка сравнивает каждое исходное поле и проверяет доступность облачных изображений через HEAD. Она не требует, чтобы в целевой базе отсутствовали любые дополнительные записи.

Старые адреса `/images/catalog/<hash>.webp` в облаке перенаправляются в `gpm-migrated` текущего Cloudinary. Это сохраняет старые ссылки, например в письмах. Загрузите фото до переключения магазина.

Для production повторите процедуру со свежей копией и рабочими значениями `.env.migration`. В командах записи замените `--environment staging` на `--environment production --confirm-production`. До подтверждения владельца эти команды не выполнять.

## 8. Сборка и локальная проверка Workers

```sh
pnpm typecheck
pnpm test:unit
pnpm cf:build
pnpm cf:dry-run
pnpm cf:preview
```

`cf:build` читает публичные параметры `.env.cloudflare`, использует стандартный `.next` и создаёт `.open-next`. Остановите локальный Next dev перед сборкой, поскольку оба режима используют `.next`. `cf:dry-run` только проверяет упаковку staging Worker и не публикует его. `cf:preview` запускает собранный сайт в workerd, обычно на `http://localhost:8787`, с runtime-параметрами `.dev.vars`. Для preview используйте только тестовую PostgreSQL и тестовые провайдеры. При изменении публичных параметров нужна новая сборка. Не публикуйте пакет, собранный с локальным имитатором Supabase.

Для воспроизведения проверки на локальном PostgreSQL можно удержать тестовый сервер, созданный на шаге 5.

```sh
pnpm deploy:test --backup "$GPM_BACKUP" --hold
```

В отдельном терминале запустите локальные имитаторы.

```sh
node --input-type=module -e 'import {startServices} from "./qa/services.mjs"; await startServices({port:3911,appURL:"http://localhost:8787"})'
```

Затем соберите и запустите именно тестовую версию.

```sh
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3911 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=qa-publishable-key APP_URL=http://localhost:8787 pnpm cf:build
pnpm exec wrangler dev --local --env-file .qa/cloudflare-worker.env --ip localhost --port 8787
```

Пока сервер и имитаторы работают, в ещё одном терминале выполните `pnpm deploy:test:worker`. На macOS тест использует установленный Chrome. На другом компьютере задайте `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`. Тест создаёт заказы исключительно в новой локальной базе.

Этот режим работает с копией настоящего каталога, но с искусственными ключами и локальными имитаторами. Он не проверяет облачные учётные данные. Остановите оба тестовых процесса после проверки. Для рабочей публикации повторно соберите сайт с настоящим `.env.cloudflare`.

## 9. Supabase Auth и домен

В Supabase → Authentication → URL Configuration задайте Site URL равным рабочему HTTPS origin без пути. В Redirect URLs добавьте точные адреса staging и production для `/auth/callback` и `/auth/confirm`. Сохраните локальные адреса, если нужна локальная разработка. Для регистрации приложение использует `/auth/callback?next=/account`, для восстановления пароля — `/auth/callback?next=/reset-password`; разрешите оба адреса с query string. Для текущего origin это `https://gpmbags.online/auth/callback?next=/account` и `https://gpmbags.online/auth/callback?next=/reset-password`. Доступный connector не предоставляет изменение URL Configuration; владелец должен проверить настройки в панели. После подключения своего домена замените origin. Проверьте существующие шаблоны писем Supabase, чтобы подтверждение вело через предусмотренный маршрут и не возвращалось на localhost.

В Authentication → Providers убедитесь, что Email включён. Настройте SMTP Supabase для писем подтверждения и восстановления. Resend приложения и SMTP Supabase выполняют разные задачи. Не меняйте проект Auth без отдельного плана переноса пользователей. В новой вкладке браузера после изменения домена потребуется войти заново. Гостевая cookie корзины также привязана к origin, хотя сами записи корзин перенесены.

После успешной проверки staging заполните production secrets и публичный `.env.cloudflare` рабочим доменом, выполните новую сборку, затем дождитесь подтверждения публикации.

```sh
pnpm cf:build
pnpm cf:dry-run
pnpm cf:deploy:staging
```

Staging-публикация использует отдельный Worker и тестовые ресурсы. Публикуйте её только со staging-параметрами. Для финального запуска используйте следующую команду только после подтверждения владельца.

```sh
pnpm cf:deploy:production --confirm-production
```

Не запускайте `wrangler deploy` без `--env`. В конфигурации разделены staging и production. Скрипты deploy публикуют уже собранный `.open-next`, сверяют публичные параметры с файлом сборки и отклоняют локальную тестовую сборку. При изменении параметров нужна новая сборка. Для production требуется явный флаг `--confirm-production`. OpenNext перед загрузкой читает bindings через локальный platform proxy; deploy.mjs подставляет для него недоступный loopback-адрес без пароля. Обращений к базе на этом этапе нет. Опубликованный Worker использует настоящий Hyperdrive binding.

В Cloudflare → Workers & Pages → `gpm-store` → Settings → Domains & Routes → Add → Custom Domain добавьте нужный домен. Зона домена должна быть доступна в том же аккаунте Cloudflare. Дождитесь DNS и сертификата HTTPS. Отдельно настройте переход между `www` и основным доменом. Итоговый origin должен совпадать с `APP_URL` и разрешёнными адресами Supabase. При изменении origin повторно соберите сайт и обновите runtime `APP_URL`.

Клиент Stripe переведён на Fetch HTTP transport, поддерживаемый Workers. При наличии Stripe создайте webhook рабочего домена `/api/store/payments/webhook` и задайте его signing secret только для существующего маршрута приложения. Оплату при получении оставьте включённой. Поддержка MDL и доступность Stripe для конкретного аккаунта проверяются отдельно, регистрация нового Stripe-аккаунта этим комплектом не выполняется.

## 10. Проверка после публикации

Проверьте сайт в отдельном браузере и на телефоне.

- Главная, раздел о бренде, категории, несколько категорий у одного товара, поиск, фильтры и карточка товара.
- Русский, румынский и английский, варианты цвета, несколько фото каждого цвета и обложки.
- Вход владельца, выход, восстановление пароля и подтверждение email. Без входа `/admin` перенаправляет на login, а admin API возвращает отказ.
- Корзина, изменение количества, наличие товара и оформление тестового заказа с оплатой при получении.
- Только MDL. Стандарт по Молдове в течение 3 дней за 100 леев, бесплатно от 800. Экспресс только по Кишинёву в течение дня за 100 леев, бесплатно от 2000. Румыния недоступна.
- Промокод GPM21, остатки после заказа, повторная отправка checkout без дубля, уведомление на тестовый email.
- В админке добавление тестового товара с переводами, двумя категориями, двумя цветами и несколькими фото. Проверка фото после новой публикации Worker.
- Статусы заказа, работа без трек-номера для собственной доставки, закрытые данные других клиентов.

Посмотреть ошибки можно в Cloudflare Observability или через следующую команду.

```sh
pnpm exec wrangler tail --env staging
```

Не копируйте в общий чат логи с персональными данными, токенами или строками подключения. Проверьте реальную нагрузку на staging и при необходимости выберите тариф Workers с достаточным CPU и лимитом размера Worker. Факт прохождения локальной сборки не гарантирует прохождения лимитов аккаунта или скорости удалённой базы.

## 11. Резервное копирование и откат

Сохраняйте зашифрованные копии SQLite и `photos`, дампы целевой PostgreSQL, `cloudinary-map.json`, `transfer-receipt.json`, исходники, lockfile и сведения о версии Worker. Настройте регулярные PostgreSQL backups/PITR у провайдера и политику хранения Cloudinary. Локальные дампы не заменяют резервные копии после начала продаж в облаке.

Если в новой базе уже появились настоящие заказы, не возвращайте старый SQLite и не восстанавливайте старый дамп без переноса новых заказов. Сначала закройте оформление, снимите свежую копию и согласуйте восстановление.

Для отката только кода откройте Deployments нужного Worker, выберите предыдущую рабочую версию и выполните Rollback. Также можно использовать официальную команду, выбрав верный Worker.

```sh
pnpm exec wrangler rollback --env production
```

Откат Worker не откатывает PostgreSQL, Cloudinary, secrets или настройки домена. Перед изменением схемы и secrets сохраните их предыдущее состояние вне репозитория. При необходимости восстановите дамп в новую изолированную базу, проверьте и переключите `DATABASE_URL` на неё. Для восстановления используйте `pg_restore --no-owner --no-acl` и защищённый `PGDATABASE`, затем отдельную проверку. После задания защищённых переменных, включая пароль через PGPASSWORD или закрытый pgpass, можно использовать `PGHOST="$GPM_RESTORE_HOST" PGPORT=5432 PGUSER="$GPM_RESTORE_USER" PGSSLMODE=verify-full PGSSLROOTCERT=.generated/supabase-ca.crt pg_restore --dbname "$GPM_RESTORE_DATABASE_NAME" --no-owner --no-acl "$GPM_DUMP"`. Не добавляйте `--clean` к команде на рабочей базе без отдельного плана.

До переключения можно продолжать работать локально.

```sh
pnpm db:generate
pnpm dev
```

Если сервер для production-проверки нужен на компьютере, используйте обычные `pnpm build` и `pnpm start` с локальным `.env`. Cloudflare-клиент генерируется отдельно и не заменяет SQLite Client. Оставляйте исходный каталог `.data/product-images` до полного завершения переноса и проверки резервных копий.

## 12. Результаты подготовки и оставшиеся проверки

Магазин опубликован на https://gpm-store.nessagvozdova.workers.dev. Первая версия Worker: `f23889f5-eae9-44b8-9b2e-85e72abfcb2b`.

- Сборка Next.js 16.4.5 через OpenNext выполнена.
- Проверка упаковки Wrangler без публикации выполнена.
- Все 15 PostgreSQL-миграций применены в рабочем Supabase и в изолированной PostgreSQL 17.
- В production перенесены 380 записей в 21 таблице, все поля сверены. Повторный запуск, остановка при конфликте и откат транзакции проверены локально.
- Все 45 локальных фотографий сохранены в резервной копии и загружены в Cloudinary; доступность HTTPS проверена.
- Бэкап и восстановление commerce-данных в другую PostgreSQL 17 проверены на 380 записях.
- На опубликованном сайте проверены главная, каталог, карточка товара и о бренде на en/ru/ro, мобильная ширина 390 px и desktop. Ошибок JavaScript, гидратации, загрузки фотографий и горизонтального переполнения не обнаружено.
- Гостевой доступ к admin API закрыт кодом 401, страница admin перенаправляет на login. Реальные тестовые заказы в облаке не создавались.
- Дополнительные результаты runtime-проверок находятся в `CLOUDFLARE_CHECKS.md`.

Владелец купил gpmbags.online в Spaceship; зона Cloudflare активна. Основной origin — https://gpmbags.online; HTTPS, главная, каталог и защита админки проверены. Resend не подключён: письма подтверждения заказов не отправляются. Для завершения Auth-проверки нужны URL Configuration Supabase и реальные письма регистрации/восстановления. Вход владельца и загрузку фото в опубликованной админке следует проверить с его сессией. Stripe не настроен и с реальными платежами не проверялся; доступна оплата при получении.


### Ввод ключей Cloudinary через локальную форму

Вместо ручного редактирования ключей можно выполнить `pnpm cf:connect:photos`. Откроется форма в Safari на адресе 127.0.0.1. В Cloudinary Console откройте Settings → API Keys или Go to API Keys и перенесите Cloud name, API Key и API Secret в эту локальную форму. Не отправляйте секрет в чат.

Кнопка «Сохранить и проверить» проверяет доступ через Cloudinary Admin API и сохраняет значения в `.env.migration` и `.dev.vars` с правами 600. Другие настройки в этих файлах сохраняются. Страница не публикуется, не является частью магазина и закрывается через 30 минут. Это подключение Cloudinary на компьютере. Workers secrets задаются отдельно при публикации, как описано выше.

### Подключение существующего Supabase через локальную форму

Команда `pnpm cf:connect:database` открывает в Safari локальную форму для URI из Connect → Session pooler. Пароль можно ввести отдельно вместо `[YOUR-PASSWORD]`. Форма принимает только существующий проект GPM, использует TLS с проверкой сертификата и проверяет соединение запросом в read-only транзакции. При успешной проверке сохраняет `MIGRATION_DATABASE_URL` в `.env.migration` и `DATABASE_URL` в `.dev.vars` с правами 600. Параметры Cloudinary сохраняются. Это ещё не применение миграций и не перенос товаров.

### Сертификат PostgreSQL Supabase

Подготовленные команды и локальная форма используют публичный Supabase Root 2021 CA, включённый в `src/lib/postgres-tls.ts`. В pg параметр CA передаётся явно с проверкой сертификата и имени сервера. Для pg_dump создаётся публичный `.generated/supabase-ca.crt` и используется verify-full. Нативный Prisma CLI на этом macOS не принял CA через штатные параметры. Поэтому `prisma-command.mjs` открывает временный proxy только на 127.0.0.1 и передаёт PostgreSQL-трафик через Node TLS с проверкой CA и имени сервера. Только локальный loopback-hop использует sslmode=disable; удалённое соединение всегда зашифровано и проверено. Proxy закрывается после команды. Источник требований — [Supabase SSL](https://supabase.com/docs/guides/platform/ssl-enforcement) и [Prisma PostgreSQL v6](https://www.prisma.io/docs/orm/v6/overview/databases/postgresql). В production TLS до PostgreSQL обеспечивает Hyperdrive; реальные запросы каталога после публикации работают.

### Текущее рабочее подключение и подготовка миграций

С отдельного явного разрешения владельца создан `gpm_store_worker` с LOGIN, CONNECT и CREATE/USAGE только в public, без SUPERUSER, CREATEDB, CREATEROLE и BYPASSRLS. Основной пароль postgres не менялся. Подключение под ним проверено. Пароль лежит в закрытых локальных файлах и не включён в исходники.

Hyperdrive `gpm-store-postgres` настроен на прямое подключение к Supabase, verify-full и отключённый кеш. Его binding находится в production-секции `wrangler.jsonc`. Проверка упаковки production выполняется командой `pnpm cf:dry-run:production`. В бесплатном тарифе Hyperdrive имеет дневной лимит запросов по [официальным условиям](https://developers.cloudflare.com/hyperdrive/platform/pricing/). Платный тариф автоматически не включался.

В Supabase уже есть public.gpm_profiles. `deploy:migrate --apply` сначала сохраняет commerce-дамп, затем при отсутствии таблиц GPM и истории Prisma применяет первый существующий SQL-файл в транзакции. Создание уже существующей public пропускается, чтобы не выдавать сервисному пользователю CREATE на всю базу. Далее первый файл регистрируется через migrate resolve, и остальные миграции выполняются обычным migrate deploy. SQL-файлы миграций не изменены. При наличии commerce-таблиц без истории команда останавливается для аудита.

Дампы `backupTarget` включают таблицы магазина и `_prisma_migrations`. Auth и Storage резервируются отдельно средствами Supabase. Перед созданием таблиц дамп фиксирует пустое commerce-состояние. Доступ к public.gpm_profiles новому пользователю не предоставлялся.

На этом компьютере установлены PostgreSQL client tools 17.12 из официального Postgres.app 2.9.7 внутри `.dev/tools/postgresql-17`. SHA-256 исходного образа проверен по GitHub release. Путь pg_dump сохранён в `.env.migration`. Полный цикл миграций, дампа и восстановления в другую локальную PostgreSQL 17 проверяется командой `pnpm deploy:test:backup --backup "$GPM_BACKUP"`. Команда создаёт и удаляет только локальные тестовые базы, не запускайте её из изменённой копии скрипта без проверки пути и порта.

Почтовые уведомления приложения ещё не подключены. Подключите подтверждённый домен и Resend перед полноценным запуском рассылки подтверждений заказов. Настройки разрешённых адресов Supabase Auth также следует проверить для нового origin.

## Домен gpmbags.online

Подключён 29 ноября 2026 года. Зона 055c203c5ceea3bc63862c8b49a7b9bc активна. Домен куплен в Spaceship, nameservers Cloudflare подтверждены. Custom Domain отклонён из-за существующей внешне управляемой DNS-записи; вместо удаления записи настроен Workers Route gpmbags.online/* на gpm-store. Маршрут сохранён в production-секции wrangler.jsonc. APP_URL в сборке и Worker обновлён на https://gpmbags.online. workers_dev явно включён в конфигурации. Резервная копия прежнего origin находится в .dev/domain-backup-*, указатель .dev/domain-origin.json. Для восстановления домена используйте эту конфигурацию, а не повторное создание Custom Domain.

В Supabase Authentication → URL Configuration необходимо задать Site URL https://gpmbags.online и разрешить https://gpmbags.online/auth/callback?next=/account, https://gpmbags.online/auth/callback?next=/reset-password, https://gpmbags.online/auth/callback и https://gpmbags.online/auth/confirm. Это не изменено автоматически: доступный connector не управляет Auth URL Configuration.

## Google Search Console

Добавьте ресурс с префиксом https://gpmbags.online/ в https://search.google.com/search-console/welcome. Выберите подтверждение HTML-тегом. Публичное значение content тега google-site-verification задаётся в Worker командой pnpm exec wrangler secret put GOOGLE_SITE_VERIFICATION --env production. Поддержка тега уже включена в generateMetadata; это серверная runtime-переменная, она не является паролем. Не подменяйте её полным HTML-тегом. При добавлении переменной после развёртывания проверьте настоящий HTML главной перед нажатием «Подтвердить».

После успешного подтверждения откройте Sitemaps/Файлы Sitemap и отправьте https://gpmbags.online/sitemap.xml. Через «Проверка URL» проверьте https://gpmbags.online/ и запросите индексирование. При необходимости повторите для /shop и нескольких основных товаров. Успешная отправка sitemap и запрос обхода не гарантируют индексацию или место в выдаче. Статусы подтверждения, отправки и индексации фиксируются отдельно.

Сейчас языки выбираются cookie на одинаковых URL. Подготовка индексации не создаёт отдельные /ru, /ro, /en страницы и не объявляет отсутствующие hreflang URL. Если потребуется независимая индексация трёх языков, это отдельная задача маршрутизации и проверки переводов.

Дополнительное подтверждение Google HTML-файлом: public/google3f4135d7822e2f1d.html. Не удаляйте файл после подтверждения: Google может проверять его повторно. Он автоматически включается в следующие сборки через public. В assets задано html_handling: none, чтобы URL /google3f4135d7822e2f1d.html возвращал исходное содержимое напрямую, а не перенаправлял на адрес без расширения. Это единственный статический HTML-файл; страницы приложения обслуживает Next.js. Существующий HTML-метатег подтверждения сохранён.

## SEO бренда GPM bags

Тексты поисковых заголовков и описаний хранятся в src/lib/seo.ts на русском, румынском и английском. Главная, каталог, о бренде, контакты и доставка получают отдельные title/description/Open Graph. У карточек товаров остаются индивидуальные названия и ручные описания, бренд добавляется шаблоном title. H1 главной содержит GPM bags; пользовательский текст hero сохраняется. H2 категорий и H1 полного каталога описывают ассортимент GPM. На главной добавлены WebSite и Organization с именами GPM bags/GPM, годом 1995 и официальными соцсетями. Адрес магазина не выдумывается: LocalBusiness добавляется после получения подтверждённой локации. Meta keywords не используется, поскольку Google игнорирует этот тег. Изменения не означают фактическое включение в индекс: Search Console, sitemap submission и статус URL проверяются отдельно.

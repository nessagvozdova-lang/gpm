# Проверки публикации GPM

29 ноября 2026. Магазин опубликован с явного разрешения владельца: https://gpm-store.nessagvozdova.workers.dev. Версия Worker: f23889f5-eae9-44b8-9b2e-85e72abfcb2b.

## Результаты

- Все 15 существующих production-миграций применены, SQL-файлы не менялись.
- 380 записей в 21 таблице перенесены в Supabase и сверены по всем полям. Идентификаторы, связи, категории, варианты, фото, остатки и переводы сохранены.
- 45 фото загружены в Cloudinary, все проверены через HTTPS. Повторная загрузка не нужна.
- Источник: .data/deploy-backups/2026-11-29T17-33-40.475Z. Исходная SQLite сохранена.
- Созданы commerce-дампы до миграций, перед переносом и после переноса: последний .data/postgresql-backups/target-2026-11-29T17-50-55.102Z.dump. Дампы не включают Supabase Auth, Storage и gpm_profiles.
- В изолированной PostgreSQL 17 проверены все миграции, перенос 380 записей, дамп 22 таблиц, восстановление и полное сравнение. Повторный перенос и конфликт с откатом проверены локально.
- Cloudflare build и production dry-run прошли. Worker около 2.55 MiB gzip. Платные тарифы не включались.
- TypeScript, ESLint изменённых серверных файлов, 47 модульных тестов и 2 проверки безопасности прошли.
- Production HTTPS: главная, config, каталог и связи товара работают. MDL, страны только MD, оплата при получении включена, карты выключены.
- Chrome: 12 проверок главной, /shop, /about и карточки на en/ru/ro. Мобильная ширина 390 px, также desktop 1440 px. Нет ошибок JavaScript/гидратации, битых загруженных изображений и горизонтального переполнения. Отчёт: .qa/cloudflare-live-report.json.
- Гостевая /admin перенаправляет на login; admin API возвращает 401.
- В локальном workerd с изолированной базой проверены корзина, повтор checkout без дублей, уменьшение остатков, ограничения доставки, роли CUSTOMER/ADMIN, выход и загрузка Cloudinary через имитаторы. Отчёт: .qa/cloudflare-worker-report.json. Реальные тестовые заказы в production не создавались.
- Новая роль gpm_store_worker не имеет SUPERUSER/CREATEDB/CREATEROLE/BYPASSRLS. Все commerce-таблицы имеют RLS. Таблица служебной истории Prisma без RLS; security advisor не сообщает о её публичной экспозиции.
- Security advisor: единственное предупреждение — отключена проверка скомпрометированных паролей Supabase Auth. Настройка: https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection.

## Подключение

Workers использует Hyperdrive 13fb374d8ee44ed2b3a0efddcc858a3f с прямым PostgreSQL origin, verify-full, CA Supabase, отключённым кешем и лимитом 5 соединений. Локальные команды используют session pooler. Для Prisma CLI временный loopback proxy обеспечивает проверенный удалённый Node TLS; исходная история миграций сохранена. 6 runtime secrets сохранены в Workers с отдельного согласия владельца. Секреты не включены в исходники.

## Осталось

- Владелец купил gpmbags.online в Spaceship. Nameservers dilbert.ns.cloudflare.com и zariyah.ns.cloudflare.com подтверждены; зона active. Основной origin — https://gpmbags.online; HTTPS, главная, каталог и защита админки проверены.
- Проверить URL Configuration Supabase для рабочего origin, вход владельца, реальные письма регистрации и восстановления. Доступный connector не предоставляет изменение Auth URL Configuration.
- Resend и SMTP ещё не настроены; подтверждения заказов приложением не отправляются.
- Загрузку фото из опубликованной админки проверить с сессией владельца. Cloudinary credentials и загрузка 45 исходных изображений реально проверены.
- Stripe, реальная нагрузка и фактический откат опубликованной версии не проверялись. HTTPS собственного домена проверен.

## Созданные файлы

- `DEPLOY_CLOUDFLARE.md`, `CLOUDFLARE_CHECKS.md`
- `wrangler.jsonc`, `open-next.config.ts`, `cloudflare/worker.mjs`
- `.env.cloudflare.example`, `.dev.vars.example`, `.env.migration.example`
- `src/lib/worker-context.ts`, `src/lib/worker-database.ts`
- `src/lib/cloudinary.ts`, `src/lib/upload.cloudflare.ts`
- `scripts/cloudflare/build.mjs`, `generate-client.mjs`, `deploy.mjs`
- `scripts/cloudflare/backup.mjs`, `common.mjs`, `target.mjs`
- `scripts/cloudflare/migrate.mjs`, `photos.mjs`, `data.mjs`, `transfer.mjs`, `verify.mjs`
- `scripts/cloudflare/test-safety.mjs`, `test-transfer.mjs`, `test-worker.mjs`, `test-backup.mjs`
- `scripts/cloudflare/connect-cloudinary.mjs`, `connect-database.mjs`, `bootstrap-postgres.mjs`, `prisma-command.mjs`
- `src/lib/postgres-tls.ts`

## Изменённые файлы

- `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` с командами и закреплёнными зависимостями.
- `.gitignore` с исключением secrets, снимков и файлов сборки.
- `next.config.ts` с отдельным режимом Workers и выбором облачных модулей.
- `src/lib/db.ts` с подключением PostgreSQL на каждый Workers-запрос и сохранением SQLite локально.
- `src/lib/upload.ts` с общим Cloudinary-клиентом, локальный Sharp сохранён.
- `src/app/images/catalog/[file]/route.ts` с облачным redirect для старых фото.
- `src/app/api/store/[...path]/route.ts` с Fetch HTTP client для Stripe.

PostgreSQL-схема и существующие миграции не изменены. Сгенерированные `.generated`, `.next`, `.open-next`, `.wrangler`, тестовые `.qa` и резервные `.data` не предназначены для Git. Список выше отражает изменения этой подготовки, а не полный состав ранее разработанного магазина.


## Домен gpmbags.online

Подключён 29 ноября 2026 года. Зона 055c203c5ceea3bc63862c8b49a7b9bc активна. Домен куплен в Spaceship, nameservers Cloudflare подтверждены. Custom Domain отклонён из-за существующей внешне управляемой DNS-записи; вместо удаления записи настроен Workers Route gpmbags.online/* на gpm-store. Маршрут сохранён в production-секции wrangler.jsonc. APP_URL в сборке и Worker обновлён на https://gpmbags.online. workers_dev явно включён в конфигурации. Резервная копия прежнего origin находится в .dev/domain-backup-*, указатель .dev/domain-origin.json. Для восстановления домена используйте эту конфигурацию, а не повторное создание Custom Domain.

В Supabase Authentication → URL Configuration необходимо задать Site URL https://gpmbags.online и разрешить https://gpmbags.online/auth/callback?next=/account, https://gpmbags.online/auth/callback?next=/reset-password, https://gpmbags.online/auth/callback и https://gpmbags.online/auth/confirm. Это не изменено автоматически: доступный connector не управляет Auth URL Configuration.

Публикация конфигурации домена завершена: версия Worker 6b3e1b7f-9fdb-43ac-9464-fc37343a9451. На gpmbags.online выполнены 12 браузерных проверок en/ru/ro; ошибок JavaScript/гидратации, битых загруженных фото и горизонтального переполнения не обнаружено.

## Подготовка Google Search Console

robots.txt разрешает публичный сайт и ссылается на https://gpmbags.online/sitemap.xml. Карта содержит 10 информационных страниц и 14 активных товаров. Добавлены canonical на основной домен и noindex страниц входа/регистрации/восстановления. Из sitemap убраны искусственные lastmod: модель товара пока не хранит время изменения, а дата каждого запроса не отражает изменение контента. Технический workers.dev-адрес перенаправляется на основной домен с сохранением пути и query (308). В generateMetadata подготовлен публичный GOOGLE_SITE_VERIFICATION; задайте content HTML-тега Search Console как runtime-переменную Workers. Публичный код владельца получен и установлен в GOOGLE_SITE_VERIFICATION Workers. Проверено наличие правильного тега в head ответа Google-Site-Verification. Подтверждение права собственности в интерфейсе Search Console и отправка sitemap ещё ожидают действия владельца. Не используйте Google Indexing API для обычных товарных страниц.

SEO опубликован: версия abf8e3c5-8b47-43d7-9d5b-ef378a3243a7 (после добавления runtime verification создана новая версия secrets). TypeScript, ESLint и Workers build прошли. Проверены все 24 URL sitemap: 200, правильный canonical, нет noindex. 14 товаров. Страницы login/register/forgot-password имеют noindex. Главная без X-Robots-Tag noindex. workers.dev возвращает 308 на gpmbags.online с сохранением пути и query. Отчёт .qa/google-indexing-report.json. Реальная индексация в Google пока не подтверждена.

Добавлен public/google3f4135d7822e2f1d.html. Версия Worker 5868f170-18d3-47c7-8c29-28de5574aac5. Публичный URL с .html проверен: HTTP 200 без редиректа, содержимое побайтно совпадает с файлом владельца. Главная HTTP 200, ранее установленный meta google-site-verification сохранён. Для точной выдачи HTML в wrangler.jsonc добавлено assets.html_handling: none. Отчёт .qa/google-html-verification-report.json.

## SEO GPM bags

Опубликована версия 6469b5b9-beb1-41e6-b3f3-c9ef57e65780: src/lib/seo.ts, layout/page metadata и catalog headings. 18 браузерных проверок (6 страниц × en/ru/ro) прошли: уникальный H1, title/description, canonical, WebSite/Organization JSON-LD и мобильная ширина 390 px, ошибок JavaScript/гидратации нет. Снимки .qa/brand-home-*.png, отчёт .qa/brand-seo-report.json. TypeScript, ESLint и Workers build прошли. Google HTML-файл и метатег проверены HTTP 200. По скриншоту пользователя Search Console обработал корень / как sitemap и выдал ожидаемую ошибку HTML; правильный /sitemap.xml повторно проверен: application/xml, 24 URL, HTTP 200. Успешная отправка именно sitemap.xml и фактическая индексация ещё не подтверждены.

## Читаемость названий и цен, 2026-11-30

Добавлен официальный Inter variable в public/fonts/inter-bold.ttf с использованием веса 700 и отдельной OFL-лицензией. Названия моделей в каталоге, заголовок карточки товара, цены, корзина и summary оформления используют настоящий Bold. Названия и цены каталога увеличены до 14/13 px на большом экране и 12 px на телефоне. Зачёркнутая старая цена остаётся вторичной. При проверке 320 px найдено переполнение русской buy-row; ограничена grid-колонка и разрешён перенос кнопки. Готовая сборка Workers и TypeScript проходят.

Опубликована версия dd750db8-1461-462c-8a48-ca929046531b. Исправлен прежний ошибочный диапазон Medium: 500, настоящий новый Bold обслуживает 600–900. На production прошли 24 проверки каталога, товара, корзины и checkout × en/ru/ro × 320/390 px, подтверждена загрузка inter-bold.ttf, переполнений и ошибок JavaScript нет. Отчёт .qa/bold-products-report.json.

## Проверенная резервная копия, 2026-11-30

Завершена зашифрованная копия ../backups/GPM-2026-11-29T19-37-31.546Z/GPM-full-backup.enc: 103299691 байт, SHA-256 c1bebff63df7f7bbe0947264f8a796ae2896fb306e6b8716277ae82da1f12c06. Сохранены код и готовый Worker после изменения Bold, 22 таблицы / 481 запись, 105 Cloudinary-изображений и локальные исходники, зашифрованные Auth (2 пользователя), профили и приватные настройки. Все строки базы проверены восстановлением в отдельную PostgreSQL 17; все 3988 файлов архива сверены после расшифровки/распаковки. Живое восстановление входа Auth не тестировалось; ограничения платформенных настроек и порядок восстановления описаны в RESTORE.md. Ключ GPM-recovery-key.txt хранить отдельно от архива; локальную копию нужно перенести на отдельный носитель. Даты снимков и проверки: BACKUP-REPORT.json.

## Удаление галереи с главной, 2026-11-30

По запросу владельца удалён journal-gallery: заголовок Life, well carried. / «Легко по жизни», подпись и четыре изображения. Версия Worker 37c417c2-a991-472d-9c83-6e2bf6991110. Сборка и TypeScript прошли; 6 production-проверок en/ru/ro × 390/1440 px подтвердили отсутствие галереи, наличие соседних разделов и отсутствие горизонтального переполнения. Отчёт .qa/removed-home-gallery.json.

## Кнопка главной, 2026-11-30

Увеличена кнопка Смотреть коллекцию: desktop min-height 60 px / 16 px Bold 700; mobile min-height 56 px / 15 px Bold 700, на всю доступную ширину. Стрелка 20 px, ссылка о бренде вынесена ниже. Версия Worker 29450bdc-684f-4fd1-b33e-36c743f2b95c. TypeScript и Workers build прошли. На production проверены 12 раскладок en/ru/ro × 320/390/768/1440 px и три перехода в каталог, переполнения нет. Отчёт .qa/home-cta-report.json. Для проверки переходов сначала закрывается баннер cookies штатной кнопкой: его focusin-обработчик при открытом баннере может сдвигать страницу между focus и click автоматизации.

## Прокрутка при пагинации каталога, 2026-12-01

В общем Shop отслеживается изменение параметра page: при новом номере вызывается scrollTo(top:0,left:0,behavior:instant), независимо от категории и ширины экрана; первоначальная загрузка и фильтры без смены страницы не прокручиваются принудительно. Версия Worker bbd7c014-0b4a-417c-a80e-fb49ea44cdcd. TypeScript и Workers build прошли. Production: 4 реальных перехода вперёд/назад (390/1440 px), scrollY=0 после загрузки; 36 переходов 1→2→3→2 через общий компонент всех 6 разделов (320/1440 px) с read-only browser fixtures для трёх страниц в малых категориях. Категория и сортировка сохранены, ошибок JavaScript нет. Отчёт .qa/catalog-pagination-scroll-report.json. Товары и база не изменялись.

## Видимые категории на телефоне и контраст меню, 2026-12-01

Окончательная версия по уточнению владельца: MobileCategoryNavigation на главной сразу после полной hero-презентации с фото, в /shop внутри Header перед товарами. Шесть ссылок в две колонки, touch min-height 48 px, Inter 14 px / 600, выбранный отдел бордовый / 700 / aria-current. При доступной ширине менее 250 px (увеличенный масштаб) одна колонка без разрыва слов. На остальных мобильных страницах панель не показывается. Desktop меню Inter 14 px / 600 / #222, активный пункт бордовый и подчёркнутый; на узком планшете 12 px. Существующие category labels/переводы и ссылки переиспользованы.

Версия Worker 90ee2240-d92f-4fab-8dad-29ec7bb39b38. Build, TypeScript и ESLint изменённых компонентов прошли. На production проверены 27 раскладок RU/EN/RO × 320/390/760 и desktop 768/1001/1440 px; 18 реальных переходов по всем отделам, сброс page/sort при выборе отдела, обновление активного пункта через фильтр без смены pathname, масштаб 200%, отсутствие переполнений и ошибок JS. Структурно подтверждено: на главной панель только после hero, в Header её нет; в каталоге одна панель в Header. Отчёт и снимки .qa/mobile-categories/. Самостоятельная визуальная проверка локального компонента; отдельный независимый обзор не выполнялся.

## Профиль в мобильной шапке и упрощение подвала, 2026-12-01

На телефоне показана существующая account-icon между языком и корзиной, href /account. Для размещения всех контролов логотип в мобильной flex-строке без абсолютного позиционирования; на экранах до 380 px уменьшен до 48 px с боковыми полями шапки 14 px. Из Footer удалён список storeNavigation и заголовок Explore; ссылка о бренде сохранена под логотипом. Contact, shipping, FAQ, account/orders, newsletter и legal-ссылки сохранены. Footer больше не принимает categories; сетка 3/2/1 колонки по ширине. Карта не добавлялась.

Версия Worker 86f3b824-ab63-4b99-87a6-89d30db539c8. Build, TypeScript, ESLint прошли. Production: 15 раскладок RU/EN/RO × 320/390/760/768/1440 px — профиль видим, нет наложений логотипа и контролов, footer не содержит /shop-ссылок, все четыре help-ссылки сохранены; 3 реальных перехода в аккаунт/вход, JS ошибок нет. В каталоге панель категорий сохранена. Самостоятельно просмотрены реальные снимки header/footer на 320 и 1440 px. Отчёт и изображения .qa/header-footer/.

## Карта магазина в подвале, 2026-12-01

Добавлен StoreLocation: официальный Google iframe из карточки владельца /g/11_1wnf0ww, place ID ChIJ12N19YN9yUARHqLKzEAM7ak. Подпись: GPM · ТРЦ «Союз» · бутик 221; Кишинёв, ул. Алеку Руссо, 1. Адрес подтверждён Google-карточкой с сайтом gpmbags.online, бутик предоставлен владельцем. Маршрут Google Maps URLs содержит api=1, destination и destination_place_id; открывается отдельной вкладкой. Footer help-ссылки и мобильный профиль сохранены. Карта загружается lazy; factual cookie disclosure и новые подписи переведены RU/EN/RO.

Версия Worker 97e161e6-d6e3-42ae-9794-b783cd3f8a9a. Build, TypeScript, ESLint изменённых компонентов прошли. 18 production-раскладок RU/EN/RO × 320/390/760/768/1001/1440 px без переполнений; 3 реальные загрузки Google iframe HTTP 200 и тайлов, верный place token/координаты, метка GPM визуально проверена. Реальный popup кнопки маршрута открыл /maps/dir/. Нет JS ошибок; contact/shipping/faq сохранены, footer /shop-ссылок нет. Отчёт и реальные снимки .qa/store-map/.

## Телефон после соцсетей на главной, 2026-12-01

Добавлен 076691179 сразу после SocialLinks и перед H1 в hero главной; tel:+37376691179, иконка Phone, Inter 18 px / 700, min-height 44 px. Accessibility label переведён RU/EN/RO. Версия Worker 7f59b477-520f-4c47-b097-0377f401aaf5. Build, TypeScript, ESLint прошли. Production: 9 раскладок en/ru/ro × 320/390/1440 px, номер/URI/порядок блоков/жирность/переполнение проверены, JS ошибок нет. Снимок телефона просмотрен, отчёт .qa/home-phone-report.json. Cloudflare завершил отправку Worker за 260 секунд; повторная отправка и остановка процессов не выполнялись, защитная проверка установила, что процесс уже завершился.

Уточнение владельца по карте: прежняя Google-точка была указана ошибочно, исправление в Google находится на рассмотрении. Владелец пришлёт новую карту; до этого текущую карту не менять. Добавление телефона координаты и ссылку карты не меняло.

## Отметки товаров и скидки в админке, 2026-12-01

Версия Worker 7d851a37-0309-48f6-a3e5-0a2ece0ee70f. С главной удалён блок новинок и запросы для него. В редактор товара добавлены ручные new/bestseller/top/sale (RU: Новинка / Хит продаж / Топ продаж / Скидка), пустой выбор и снятие отметки. При скидке обязательны старая/новая цены с old > new, проверка клиента и сервера; фактический price остаётся ценой продажи. Бейдж в правом верхнем углу карточки/галереи, избранное не перекрывается; старая цена зачёркнута. Переводы RU/EN/RO.

По прямому указанию владельца никаких отметок или цен реальным товарам не назначали. Миграция 202612010001_product_badges добавила только пустую nullable колонку с CHECK; без UPDATE/backfill. Все прежние данные 26 товаров совпали по хешу до/после миграции; badgesSet=0. Шифрованные копии .dev/product-badges/, ключ в прежнем recovery key file. Локальные E2E с фиктивной БД и Auth прошли для 4 отметок / 12 раскладок / сохранения / корзины / снятия отметки; unit 7/7; production только read-only — 6 раскладок, все badges null, guest admin 401. Build, tsc и ESLint прошли. Подробности и снимки .qa/product-badges/.

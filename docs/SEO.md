# SEO и представление для ИИ

Канонический адрес: **https://yvwvy.ru/costlens/**

## Что уже есть

- `index.html`: `title`, `description`, `robots`, `canonical`, Open Graph, Twitter Card, `application-name`, `theme-color`, `manifest`.
- JSON-LD (`@graph`): `WebSite`, `Person` (оператор), `WebApplication`, `FAQPage` с 8 вопросами из русской локали.
- `public/sitemap.xml`: главная и `privacy.html`, дата последнего изменения 26.12.2026.
- `public/robots.txt`: разрешение индексации и отдельные группы для `GPTBot`, `ClaudeBot`, `PerplexityBot`, `Google-Extended`; ссылка на sitemap.
- `public/site.webmanifest`: имя, описание, цвета, иконка, `start_url=/costlens/`.
- `public/llms.txt`: краткая карточка сайта для ИИ-агентов (что есть, что скрыто, как цитировать, ограничения).
- `public/llms-full.txt`: развёрнутый FAQ для ИИ-агентов.
- `public/privacy.html`: локальная политика обработки данных; ссылка на неё есть в интерфейсе и в `llms.txt`.

## Как поддерживать

1. Меняете FAQ или meta в `src/i18n/locales/ru.json` — обновите `FAQPage` в `index.html` (вручную или тем же скриптом, которым он собирался), `llms-full.txt` и `llms.txt`, если изменились факты.
2. После изменения данных обновите дату в `sitemap.xml`, `llms.txt` и `docs/DATA.md`.
3. После правки `docs/PRIVACY.md` выполните `npm run build` — `public/privacy.html` пересоберётся автоматически (`scripts/build-privacy-page.mjs`).
4. Проверка: `npm run build`, затем убедиться, что JSON-LD парсится, а `dist/llms.txt`, `dist/sitemap.xml`, `dist/robots.txt`, `dist/site.webmanifest` на месте.

## Что нужно сделать вне репозитория

- На основном домене `yvwvy.ru` файл `/robots.txt` должен содержать `Sitemap: https://yvwvy.ru/costlens/sitemap.xml` (файл внутри `/costlens/robots.txt` на project-pages читается не всегда).
- Добавить сайт в Яндекс.Вебмастер и Google Search Console, отправить sitemap и проверить отображение страницы.
- Для полноценного социального превью нужна PNG-обложка 1200×630 (`og:image`). Сейчас указаны title/description/url/type без картинки — чтобы не ставить случайное изображение.
- Языковые версии доступны через `?lang=ru|en|de|es|fr|zh`; отдельные URL с hreflang не заведены, канонический адрес один.

## Что не индексируется намеренно

- `src/`, `dist/`-исходники, `.env`, база и тестовые данные. Ссылок на репозиторий в интерфейсе нет.
- Скрытые разделы (аренда, продажа квартир, продукты) не выводятся в интерфейсе и не описываются как доступные данные.


## Обновление 29.12.2026

- Title/description и WebApplication обновлены: анализ квитанций ЖКХ по дому, объём × тариф, проживающие, цена бензина за литр. Open Graph и Twitter обновлены тем же текстом.
- JSON-LD дополнен WebPage (dateModified 2026-12-29) и HowTo «Как сравнить свою квитанцию ЖКХ с данными по дому»; FAQPage сохранён.
- robots.txt: добавлены группы Yandex, YandexBot, Googlebot, Googlebot-Image, OAI-SearchBot, ChatGPT-User, Claude-SearchBot, Claude-User; сохранены GPTBot, ClaudeBot, PerplexityBot, Google-Extended; карта сайта остаётся.
- sitemap.xml: lastmod 2026-12-29. site.webmanifest: описание обновлено.
- llms.txt и llms-full.txt описывают анализ по дому, порог трёх подтверждений, подписи на карте и правила сравнения.
- Вне репозитория: добавить домен в Яндекс.Вебмастер и Google Search Console, отправить sitemap и проверить robots на основном домене.

# API CostLens

Базовый URL в продакшене: `https://<домен>/api`. Все ответы — JSON, кроме тайлов. Ошибки: `{ "error": { "code": "CODE", "field": "..." } }`.

## Публичные маршруты

### `GET /api/health`

Возвращает `{ok, name, version, time, counts}`. `counts` содержит только числа.

### `GET /api/records`

Параметры (все необязательны): `city`, `category`, `subtype`, `q`.

Пример ответа:

```json
{
  "records": [
    {
      "id": "g_0123456789abcdef01234567",
      "cityId": "moscow",
      "address": "АЗС «Роснефть» №MC011 Кунцево, г. Москва, ш. Рублёвское, 4",
      "category": "fuel",
      "subtype": "ai95",
      "unit": "l",
      "lat": 55.808,
      "lng": 37.6703,
      "demo": true,
      "kind": "market",
      "source": {
        "name": "MultiGO",
        "url": "https://multigo.ru/autoTravel/poi/509e9ad5907850664d1ce715",
        "date": "2026-12-26",
        "scope": "station"
      },
      "confirmations": 1,
      "threshold": 1,
      "restricted": false,
      "needed": 0,
      "latestDate": "2026-12-26",
      "earliestDate": "2026-12-26",
      "price": 75.8,
      "range": [75.8, 75.8],
      "amount": 75.8,
      "quantity": 1
    }
  ],
  "meta": { "count": 1, "hasDemo": true, "generatedAt": "..." }
}
```

`price` — медиана цены за единицу в RUB; у пользовательских ЖКХ-записей при `confirmations < 3` поля цены `null`, `restricted: true`. У записей с `source` порог не применяется (`threshold: 1`) — это открытый городской ориентир, а не подтверждение чека.

`kind` бывает `receipts` (пользовательские чеки), `listing` (аренда), `market` (данные из `shared/market-prices.json`) и `demo` (старые примеры). У `market`-записей заполнен `source {name,url,date,scope}`, `scope` ∈ `city | region | country | cityCentre | station`; `confirmations` у них 1, а не число чеков, а порог ЖКХ не скрывает цену (`threshold: 1`). Для изоляции от пользовательских подтверждений и жалоб такие записи имеют `demo: true`, поэтому `meta.hasDemo` может быть `true` и при отсутствии вымышленных цен. Сейчас сид содержит только `market`-записи: ЖКХ в 35 городах всех 19 стран (на реальных домах) и 10 АЗС с АИ-95. Аренда, квартиры за м² и продукты временно скрыты интерфейсом, серверные категории сохранены.

### `POST /api/records`

Заголовки: `Content-Type: application/json`, `X-Contributor-Id: <24–128 символов [A-Za-z0-9_-]>`.

Тело — строго эти поля:

```json
{
  "category": "fuel",
  "subtype": "ai95",
  "cityId": "voronezh",
  "address": "улица Плехановская, 42",
  "lat": 51.6898,
  "lng": 39.1039,
  "amount": 2336,
  "quantity": 40,
  "date": "2026-12-20",
  "consent": true
}
```

Ответ `201`: `{ok: true, recordId, record}`. Ошибки: `400` — поля/дата/координаты, `422 PII_IN_ADDRESS`, `409 DUPLICATE`, `429 RATE_LIMITED`.

Сервер сам выводит `category`/`unit` из `subtype`, проверяет город и радиус, диапазоны суммы/количества/цены за единицу, дату (не в будущем, не старше 540 дней), отсутствие PII. Фото/PDF/сырой текст в API не предусмотрены. `amount` и все диапазоны-цены API — в базовых рублях; клиент переводит сумму чека из валюты страны в RUB по курсу ЦБ перед отправкой.

### `GET /api/rates`

`{base:"RUB", date:"2026-12-26", source:"ЦБ РФ", sourceUrl, fetchedAt, stale, live, rates:{RUB:1, USD:81.904, ...}}`. При недоступности ЦБ отдаётся `shared/rates-fallback.json` с `stale: true` (если снимку больше 48 часов).

В `rates` 16 валют: RUB, USD, EUR, GBP, CAD, AUD, CHF, CNY, JPY, KRW, INR, IDR, BRL, TRY, AED, SAR.

### `GET /api/locate?lat=...&lng=...`

Автоопределение города для кнопки «Определить моё местоположение». Сначала ищется ближайший поддерживаемый город из `shared/catalog.json`; если он не дальше 250 км — `{supported:true, exact:true, countryId, cityId, distanceKm}`. Иначе сервер делает reverse-запрос в Nominatim (кэш 24 ч, тот же лимит ~1 запрос / 1.1 с): для поддерживаемой страны возвращается ближайший город этой страны с `exact` и `detectedLocality`, для неподдерживаемой — `{supported:false, countryCode, nearest}`. Невалидные координаты → `400 INVALID_COORDS`; сбой геокодера — деградация к ближайшему городу или `supported:false`. Координаты не сохраняются в БД.

### `GET /api/geocode?q=...&city=...`

До 5 подсказок: `{label, fullLabel, lat, lng, kind}`. Запрос к Nominatim идёт с сервера; `PII_IN_QUERY` при телефоне/email/квартире; кэш 24 часа; глобальный интервал между запросами ~1.1 с; `502 GEOCODER_UNAVAILABLE` при сбое.

### `POST /api/reports`

Заголовок `X-Contributor-Id`; тело `{recordId, reason, comment?}`; `reason` ∈ `wrong_price | wrong_address | personal_data | spam | other`. Ответ `201`: `{ok:true, hidden, reports}`. Три разных автора скрывают запись; `personal_data` — с первой жалобы. Повторная жалоба того же автора не увеличивает счётчик.

### `GET /api/tiles/{z}/{x}/{y}.png`

Прокси тайлов OSM с резервом на `tile.openstreetmap.de` при ошибке основного сервера. LRU-кэш в памяти (до 1500 тайлов), User-Agent `CostLens/1.0`, `Cache-Control: public, max-age=604800, stale-while-revalidate=86400`. Доступно только для `3 ≤ z ≤ 19` и корректных x/y. В статическом превью без API браузер запрашивает `tile.openstreetmap.org` напрямую (при сбое — `tile.openstreetmap.de`); атрибуция «© OpenStreetMap contributors». 

## Админ-маршруты

Требуют `Authorization: Bearer <ADMIN_TOKEN>`; без `ADMIN_TOKEN` возвращают `503 ADMIN_DISABLED`.

- `GET /api/admin/reports` — последние 500 жалоб (без `reporter_hash`).
- `POST /api/admin/groups/{recordId}/hide` — скрыть вручную.
- `POST /api/admin/groups/{recordId}/restore` — вернуть и очистить жалобы группы.

## Лимиты по умолчанию (на IP)

`GET` — 240/мин, публикация — 12/час, жалобы — 20/час, геокодер — 30/мин, тайлы — 1200/мин. Лимиты в памяти; при нескольких инстансах нужен общий Redis/лимитер. IP не пишется в БД; в памяти хранится только SHA-256 хеш с солью.

# Деплой CostLens: GitHub + Beget

## Что уже сделано и что нужно от владельца

Уже есть:

- публичный репозиторий `osagovrn/costlens`;
- workflow `.github/workflows/deploy-pages.yml` — статическое демо на GitHub Pages;
- `Dockerfile`, `compose.yaml`, `deploy/Caddyfile` для полноценного приложения с API и HTTPS на Beget VPS;
- `.env.example`, healthcheck, инструкции ниже.

Для полноценного запуска нужны **ваши** доступы, которых у исполнителя нет:

1. имя домена (или право выбрать его в вашем кабинете Beget);
2. IP-адрес и SSH-доступ к VPS Beget (или доступ к панели, чтобы его создать);
3. при желании — доступ к кабинету Beget для DNS. Пароли и токены не пересылайте в чат: лучше внесите их сами по шагам ниже.

Пока этих данных нет, репозиторий и GitHub Pages работают как **демо-режим**: OCR в браузере доступен, общая публикация на карту отключена и подписана в интерфейсе.

## Вариант A (рекомендуется): весь сайт на Beget VPS

Схема: `домен → A-запись Beget → IP VPS → Caddy (443, HTTPS) → app:8787 (Node + SQLite + статика)`.

Плюсы: один origin, нет CORS, API и сайт на одном домене, нет ограничений GitHub Pages по API; тайлы OSM (резерв OSM Germany) идут через серверный прокси.

### 1. VPS

1. В кабинете Beget закажите VPS (KVM) с Ubuntu 24.04/26.04 и Docker (или установите Docker сами). Подойдёт минимальный тариф с 1–2 vCPU и 1–2 ГБ RAM: сервис лёгкий, тяжёлая OCR-нагрузка идёт на устройства пользователей.
2. Запишите публичный IPv4.
3. Подключитесь по SSH (ключ или пароль выдаёт панель Beget; не публикуйте его):

```bash
ssh root@ВАШ_IP
```

### 2. DNS в кабинете Beget

Откройте [раздел DNS в панели Beget](https://cp.beget.com/dns) (справка: [beget.com/ru/kb/manual/dns](https://beget.com/ru/kb/manual/dns)).

Создайте/измените записи:

| Имя | Тип | Значение | TTL |
|---|---|---|---|
| `@` (ваш домен) | A | `ВАШ_IP` | 300–3600 |
| `www` | A | `ВАШ_IP` | 300–3600 |

Если у домена стоят парковочные/старые A-записи — уберите их, иначе будет «прыгать» старый сайт. DNS может обновиться до 24 часов.

Проверка на компьютере:

```powershell
Resolve-DnsName ВАШ_ДОМЕН -Type A
```

### 3. Код и секреты на сервере

```bash
apt-get update
apt-get install -y git docker.io docker-compose-v2
git clone https://github.com/osagovrn/costlens.git /opt/costlens
cd /opt/costlens
cp .env.example .env
```

Сгенерируйте секреты (не копируйте их в репозиторий):

```bash
openssl rand -hex 32   # HMAC_SECRET
openssl rand -hex 24   # ADMIN_TOKEN
openssl rand -hex 24   # IP_SALT
```

Заполните `.env`:

```dotenv
NODE_ENV=production
DOMAIN=costlens.ru,www.costlens.ru
ALLOWED_ORIGINS=https://costlens.ru,https://www.costlens.ru
HMAC_SECRET=<результат openssl rand -hex 32>
ADMIN_TOKEN=<результат openssl rand -hex 24>
IP_SALT=<результат openssl rand -hex 24>
TRUST_PROXY=1
SEED_DEMO=1
```

`DOMAIN` — именно через запятую, без `https://`. Caddy получит сертификаты на оба имени автоматически. Для одного имени оставьте только его. `SEED_DEMO=0` — для чистого запуска без вымышленных примеров (рекомендуется после первых реальных данных).

### 4. Запуск

```bash
docker compose up -d --build
docker compose ps
curl -fsS http://127.0.0.1/api/health
curl -fsS http://127.0.0.1/
```

Первый запуск собирает фронтенд, копирует OCR-модели, поднимает API и Caddy. Caddy сам выпустит Let's Encrypt-сертификат после того, как DNS указывает на VPS.

Проверьте снаружи:

```bash
curl -I https://ВАШ_ДОМЕН/
curl -fsS https://ВАШ_ДОМЕН/api/health
```

Откройте сайт, нажмите «Попробовать пример» → пройдите проверку → укажите точку → опубликуйте. После этого `GET /api/records?q=<ваш адрес>` должен вернуть запись с `demo: false`.

### 5. Firewall

Наружу нужны только 22 (SSH), 80 и 443 (Caddy). Порт 8787 не публикуется в `compose.yaml` (только `expose` внутри сети Docker). Если включён ufw:

```bash
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw enable
```

### 6. Обновление

```bash
cd /opt/costlens
git pull --ff-only
docker compose up -d --build
curl -fsS https://ВАШ_ДОМЕН/api/health
```

Перед обновлением сделайте резервную копию данных (см. ниже).

### 7. Резервные копии

SQLite лежит в volume `costlens_costlens_data` (файл `/data/costlens.sqlite`). Простой способ — остановить приложение, скопировать volume и снова запустить:

```bash
docker compose stop app
docker run --rm \
  -v costlens_costlens_data:/data:ro \
  -v "$PWD/backups":/backup \
  alpine sh -c 'tar czf /backup/costlens-$(date +%F-%H%M).tgz -C /data .'
docker compose start app
```

Храните копии вне VPS. Раз в месяц проверяйте восстановление на тестовом контейнере.

### 8. Админ-модерация

Жалобы и ручное скрытие доступны только с токеном:

```bash
curl -H "Authorization: Bearer $ADMIN_TOKEN" https://ВАШ_ДОМЕН/api/admin/reports
curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" https://ВАШ_ДОМЕН/api/admin/groups/g_.../restore
```

Не отправляйте `ADMIN_TOKEN` в чат и не коммитьте `.env`.

## Вариант B: фронтенд на GitHub Pages, API на Beget

Этот вариант удобен, если сайт должен открываться с бесплатного `github.io`, а API — с поддомена.

1. На Beget VPS поднимите `compose.yaml`, но в `.env` укажите:

   ```dotenv
   DOMAIN=api.costlens.ru
   ALLOWED_ORIGINS=https://osagovrn.github.io,https://costlens.ru,https://www.costlens.ru
   ```

   DNS: `api` → A → IP VPS. Caddy выпустит сертификат для `api.costlens.ru`.

2. В GitHub: **Settings → Secrets and variables → Actions → Variables** создайте:

   - `VITE_API_URL=https://api.costlens.ru/api` (workflow сам выставит `VITE_DEMO_ONLY=0`)
   - `VITE_BASE=/costlens/` (или `/`, если добавлен custom domain)
   - `VITE_REPO_URL=https://github.com/osagovrn/costlens`

3. Перезапустите сборку Pages обычным push в `main` (не `workflow_dispatch`). В интерфейсе исчезнет плашка демо-режима, публикация заработает.

Пока `VITE_API_URL` не задан, workflow собирает статическое превью (`VITE_DEMO_ONLY=1`): карта загружает тайлы OSM напрямую (при трёх ошибках без единого загруженного тайла автоматически переключается на OSM Germany). Это работает для всех городов и позволяет увеличивать и двигать карту без пустых областей; интернет для тайлов всё же нужен, зато браузер кэширует загруженные тайлы. Автоопределение города в статическом превью работает по приближению к поддерживаемому городу; полноценный reverse-геокодер `/api/locate` доступен только с API. Текущее превью: <https://yvwvy.ru/costlens/>; `osagovrn.github.io/costlens/` перенаправляет на него, потому что у аккаунта настроен общий custom domain.

Для собственного домена на GitHub Pages:

1. **Сначала** добавьте домен в GitHub: Settings → Pages → Custom domain → Save.
2. В DNS Beget для apex-домена добавьте A-записи `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`; для `www` — CNAME на `osagovrn.github.io`. Не используйте wildcard.
3. Дождитесь проверки DNS и включите **Enforce HTTPS**. Официальная инструкция: [Managing a custom domain for your GitHub Pages site](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site).
4. Установите `VITE_BASE=/` в переменных Actions.

## Проверка после деплоя

- [ ] `https://домен/` → HTTP 200, заголовок содержит `CostLens`;
- [ ] `https://домен/api/health` → `{"ok":true,...}`;
- [ ] HTTPS-сертификат валиден, HTTP перенаправляется на HTTPS;
- [ ] в браузере нет ошибок CSP/консоли; тайлы карты загружаются (через `/api/tiles/...` в полном режиме);
- [ ] «Попробовать пример» → распознан АИ-95, сумма 2336, объём 40; PII показаны как скрытые;
- [ ] публикация с точкой на карте → запись `demo:false` на карте и в сравнении;
- [ ] ЖКХ-запись с одним чеком → `restricted`, цена скрыта; после трёх разных авторов цена появляется;
- [ ] смена языка меняет валюту по умолчанию; ручной выбор валюты пересчитывает цены; дата курса совпадает с ЦБ;
- [ ] `curl -I` показывает CSP, `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`;
- [ ] `.env` не попал в git (`git status` чистый, `.env` в `.gitignore`);
- [ ] есть свежая резервная копия `/data/costlens.sqlite`.

## Если что-то не работает

| Симптом | Что проверить |
|---|---|
| Caddy не выдаёт сертификат | DNS A уже указывает на IP? Порты 80/443 открыты? `docker compose logs caddy` |
| `502` от Caddy | `docker compose ps`, `docker compose logs app`; приложение слушает 8787 внутри сети? |
| Карта пустая/серая | `/api/tiles/12/...png` отвечает? Сервер имеет доступ к `tile.openstreetmap.org` и `tile.openstreetmap.de`? Проверьте `docker compose logs app` |
| OCR не стартует | Открыт ли `/ocr/worker.min.js`, `/ocr/rus.traineddata.gz`, `/ocr/core/...`? Это статика в `dist/ocr`; в Docker она собирается на этапе build |
| Публикация «демо-режим» | `VITE_API_URL` пуст в сборке Pages; задайте переменную и пересоберите |
| 429 | Сработал лимит; подождите или измените `RATE_*` в `.env` осознанно |
| «Такой чек уже учтён» | fingerprint совпал: тот же автор, адрес, subtype, сумма, объём и дата уже есть |

## Безопасность поведения в РФ и VPN

Панель Beget и российские банки могут быть недоступны при включённом VPN — это нормально для вашей сети, не «выключайте VPN навсегда». Для платежей и кабинета используйте тот канал, где они у вас работают. TLS-сертификат Caddy выпускает с сервера, VPN пользователя на это не влияет.

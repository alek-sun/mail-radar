# Фабрика Mail Radar

Агенты Claude Code предлагают, проверяют, делают и описывают улучшения; владелец только принимает решения.

## Роли

| Роль | Где | Когда | Права |
|---|---|---|---|
| PM (`.claude/agents/pm.md`) | GitHub Actions, `pm-daily.yml` | каждый день около 10:00 по Амстердаму | только чтение репозитория |
| QA (`.claude/agents/qa.md`) | GitHub Actions, `pm-daily.yml` и `qa-weekly.yml` | оценка предложений PM; аудит по воскресеньям в 10:00 | чтение и `git diff/log/show` |
| Тесты | GitHub Actions, `qa-push.yml` | каждый push в `master`, который меняет приложение | `node --test`, без модели |
| Developer (`.claude/agents/developer.md`) | локальный Claude Code или GitHub Actions, `factory-implement.yml` | «возьми #N» локально или кнопка «Сделать» в Telegram | правит код; в облаке — только файлы, коммит и PR делает workflow |
| Слияние (`factory-merge.yml`) | GitHub Actions | кнопки «Влить» и «Разрешить» | обновляет ветку с `master`, проверяет, вливает; конфликт разбирает Developer |
| Кнопки Telegram | GitHub Actions, `telegram-poll.yml` | каждые 5 минут | метки и закрытие issues, запуск реализации, слияние и закрытие PR фабрики |
| Tech Writer (`.claude/agents/tech-writer.md`) | локальный Claude Code | после Developer | правит документы |

Общие правила — `docs/factory/RULES.md` (локальный `CLAUDE.md` в Git не хранится и в облаке недоступен).

## Цикл

1. PM читает код, документы, прошлые предложения фабрики и коммиты за 30 дней и предлагает два улучшения.
2. QA проверяет их по коду: реализуемость, объём, риски, чем проверить.
3. Отдельный шаг без модели создаёт две issues с меткой `feature-proposal` и шлёт в Telegram заголовки и ссылки. Issues и отчёты QA — по-английски (репозиторий публичный), сообщение в Telegram — по-русски.
4. Владелец ставит `accepted` или закрывает issue с меткой `rejected` — это и есть журнал решений: PM не повторяет ни открытое, ни принятое, ни отклонённое.
5. Кнопка «Сделать» в Telegram: метка `accepted`, Developer в облаке делает правку и документы, workflow проверяет `node --test` и `i18n-check` и открывает PR из ветки `factory/issue-N`. Затем `factory-qa.yml`: QA-агент поднимает сервер ветки на выдуманных письмах (`tools/demo-mail.mjs`) и проходит изменённое в Chromium через Playwright: основной сценарий, крайние случаи, 390 px, тёмная тема, «Классический», другой язык. Его вывод и скриншоты (до 6) — комментарием в PR (картинки лежат в ветке `factory-shots`) и альбомом в Telegram; бот присылает итог с кнопками «Влить в master» (только если проверки прошли) и «Отклонить». «Влить» (`factory-merge.yml`) сначала сливает ветку со свежим `master` и заново гоняет проверки: вливается, только если всё прошло. При конфликте или упавших проверках бот присылает кнопку «Разрешить» — Developer в облаке разбирает конфликт по смыслу обеих правок, проверки идут заново, и приходит новая кнопка «Влить». Нажатие обрабатывается за 5–30 минут. На реальной почте облачная правка не проверена — это сказано в PR. «Отклонить» под предложением закрывает issue с меткой `rejected`.
6. Локально: «возьми #N» — Developer делает правку в `master`, последний коммит с `Closes #N` закрывает issue; Tech Writer обновляет документы и `ROADMAP.md`.
7. По воскресеньям QA разбирает изменения за неделю и результат тестов; если нашёл проблемы — одна issue `qa-report`.

## Безопасность

- Репозиторий публичный, поэтому агенты не реагируют на `@claude`, чужие issues и комментарии: запуск только по расписанию или вручную. Прошлые предложения читаются только те, что создал сам `github-actions`.
- PM и QA в облаке только читают: issues и сообщение в Telegram создаёт отдельный job по готовому JSON. Developer в облаке правит файлы, но без `git push`, `gh` и сети; коммит, push и PR делает workflow, а скрипты отчёта берутся из `master`, а не из правленой ветки.
- Кнопки выполняются, только если их нажал владелец (`TELEGRAM_CHAT_ID`); реализация берёт только открытые issues фабрики с метками `feature-proposal` и `accepted`, слияние — только PR фабрики из веток `factory/`.
- В облаке нет почты, токенов Gmail, `.env` и `.data/` — личных данных агенты не видят. Issues публичны.

## Время

Cron в GitHub задаётся в UTC, поэтому запусков два — 08:00 и 09:00 UTC; первый шаг пропускает тот, где в Амстердаме не 10 часов (для PM — и если за последние 20 часов предложения уже были). GitHub обычно запускает расписание с задержкой до получаса и отключает его в публичном репозитории после 60 дней без коммитов.

## Установка

Шаги владельца (в них токены и вход в аккаунты):

1. Токен подписки Claude: `claude setup-token` в терминале.
2. Бот Telegram: в @BotFather — `/newbot`, получить токен; написать боту любое сообщение; chat id — поле `chat.id` в ответе `https://api.telegram.org/bot<токен>/getUpdates`.
3. Секреты (значение вводится в скрытом поле, в чат его не вставлять):
   - `gh secret set CLAUDE_CODE_OAUTH_TOKEN -R alek-sun/mail-radar`
   - `gh secret set TELEGRAM_BOT_TOKEN -R alek-sun/mail-radar`
   - `gh secret set TELEGRAM_CHAT_ID -R alek-sun/mail-radar`

Проверка:

1. `gh workflow run pm-daily.yml -R alek-sun/mail-radar` — через несколько минут две issues `feature-proposal` и сообщение в Telegram.
2. `gh workflow run qa-weekly.yml -R alek-sun/mail-radar` — отчёт в журнале запуска; issue `qa-report`, только если найдены проблемы.
3. Любой push в `outputs/mail-dashboard` — зелёный запуск «QA tests».

Проверить открытый PR фабрики в браузере ещё раз (QA пришлёт итог и кнопки заново): `gh workflow run factory-qa.yml -R alek-sun/mail-radar -f pr=<N>`.

Разослать кнопки для уже созданных предложений: `gh workflow run telegram-poll.yml -R alek-sun/mail-radar -f resend="2 3"`.

GitHub Actions должно быть разрешено создавать PR: Settings → Actions → General → «Allow GitHub Actions to create and approve pull requests».

Без секретов Telegram предложения всё равно создаются, в журнале запуска будет предупреждение.

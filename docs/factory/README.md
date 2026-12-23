# Фабрика Mail Radar

Агенты Claude Code предлагают, проверяют, делают и описывают улучшения; владелец только принимает решения.

## Роли

| Роль | Где | Когда | Права |
|---|---|---|---|
| PM (`.claude/agents/pm.md`) | GitHub Actions, `pm-daily.yml` | каждый день около 10:00 по Амстердаму | только чтение репозитория |
| QA (`.claude/agents/qa.md`) | GitHub Actions, `pm-daily.yml` и `qa-weekly.yml` | оценка предложений PM; аудит по воскресеньям в 10:00 | чтение и `git diff/log/show` |
| Тесты | GitHub Actions, `qa-push.yml` | каждый push в `master`, который меняет приложение | `node --test`, без модели |
| Developer (`.claude/agents/developer.md`) | локальный Claude Code | когда владелец говорит «возьми #N» | правит код по `CLAUDE.md` |
| Tech Writer (`.claude/agents/tech-writer.md`) | локальный Claude Code | после Developer | правит документы |

Общие правила — `docs/factory/RULES.md` (локальный `CLAUDE.md` в Git не хранится и в облаке недоступен).

## Цикл

1. PM читает код, документы, прошлые предложения фабрики и коммиты за 30 дней и предлагает два улучшения.
2. QA проверяет их по коду: реализуемость, объём, риски, чем проверить.
3. Отдельный шаг без модели создаёт две issues с меткой `feature-proposal` и шлёт в Telegram заголовки и ссылки. Issues и отчёты QA — по-английски (репозиторий публичный), сообщение в Telegram — по-русски.
4. Владелец ставит `accepted` или закрывает issue с меткой `rejected` — это и есть журнал решений: PM не повторяет ни открытое, ни принятое, ни отклонённое.
5. Локально: «возьми #N» — Developer делает правку в `master`, последний коммит с `Closes #N` закрывает issue; Tech Writer обновляет документы и `ROADMAP.md`.
6. По воскресеньям QA разбирает изменения за неделю и результат тестов; если нашёл проблемы — одна issue `qa-report`.

## Безопасность

- Репозиторий публичный, поэтому агенты не реагируют на `@claude`, чужие issues и комментарии: запуск только по расписанию или вручную. Прошлые предложения читаются только те, что создал сам `github-actions`.
- Модель в облаке только читает: issues и сообщение в Telegram создаёт отдельный job по готовому JSON.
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

Без секретов Telegram предложения всё равно создаются, в журнале запуска будет предупреждение.

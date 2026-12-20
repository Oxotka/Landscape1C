# Задачи

- [x] T001 Добавить режим CI, порог и LCOV в `scripts/coverage.js`.
- [x] T002 Подключить режим CI и сканер в GitHub Actions, описать запуск в `CONTRIBUTING.md`.
- [x] T003 Привязать проект SonarQube Cloud и подтвердить импорт покрытия и вердикт в GitHub Actions. На PR №38 SonarQube принял LCOV и измерил 87% покрытия нового кода при пороге 80%. [Прогон](https://github.com/Oxotka/Landscape1C/actions/runs/49119573923)

## Разбор замечаний после подключения

После разбора всех пяти замечаний API SonarQube подтвердил, что в проекте нет открытых замечаний.

- [`S2189` в `bot/bot.js`](https://sonarcloud.io/project/issues?id=Oxotka_Landscape1C&open=AaJvtGm7Q14f6yqgq0zz) — ложное срабатывание. Long polling работает весь срок жизни процесса. При SIGINT или SIGTERM `bot/lib/store.js` завершает процесс, а обработчик `exit` сохраняет несброшенное состояние.
- [`S8707` в `bot/aggregate.js`](https://sonarcloud.io/project/issues?id=Oxotka_Landscape1C&open=AaJvtGmzQ14f6yqgq0zt) и [`bot/funnel.js`](https://sonarcloud.io/project/issues?id=Oxotka_Landscape1C&open=AaJvtGm0Q14f6yqgq0zw) — ложные срабатывания для текущих точек входа. Путь к журналу задаёт оператор при локальном запуске. `survey-live.command` передаёт агрегатору журнал через stdin. В репозитории нет вызова этих команд из обработчиков сообщений, веб-запросов или LLM-интеграции.
- [`S4036` в `scripts/changes.js`](https://sonarcloud.io/project/issues?id=Oxotka_Landscape1C&open=AaJvtGnIQ14f6yqgq0z9) и [`scripts/repostats.js`](https://sonarcloud.io/project/issues?id=Oxotka_Landscape1C&open=AaJvtGnFQ14f6yqgq0z6) — риск зависит от окружения запуска. `git` и `gh` вызываются с фиксированными именами через `execFileSync`. Каталог, параметры Git и данные карточек не задают `PATH`. Для поддерживаемых запусков его задаёт оператор или GitHub Actions. При переносе команд в сервис, принимающий внешние запросы, границу доверия нужно проверить заново.

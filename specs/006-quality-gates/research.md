# Исследование гейтов качества

## Статус и форки

**Решение** — один job с явным именем `Quality gate` в `validate.yml`. Для PR в main использовать событие `pull_request` и стандартный checkout проверяемого merge-коммита. Выдать только `contents: read`, не передавать секреты и задать `persist-credentials: false`. Учитывать штатное одобрение запуска из форка.

**Основание** — GitHub требует уникального имени задания для однозначного выбора обязательной проверки. Фильтр путей может оставить требуемую проверку в ожидании. [Защита веток](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches), [обязательные проверки](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks), [события Actions](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows).

**Рассмотренные варианты** — отдельные jobs для линтера, тестов и сборки требуют дополнительного агрегатора. Использование `pull_request_target` с кодом PR пересекает границу доверия между форком и базовым репозиторием.

## Проверки и публикация

**Решение** — общая составная action со стандартными шагами, отдельное задание публикации с зависимостью от задания, собравшего и загрузившего `dist/`. Сохранить триггеры и очередь публикаций.

**Основание** — проверки выполняются для той же версии, из которой формируется артефакт. Права записи Pages и OIDC нужны только заданию публикации. [Документация GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

**Рассмотренные варианты** — повторение команд в двух workflow создаёт риск расхождения. Связь между отдельными запусками через `workflow_run` усложняет выбор проверенной версии и артефакта.

## Базовое покрытие

**Решение** — разовый замер встроенным отчётом Node.js, без порогов и изменений CI. Абсолютные шаблоны ограничивают отчёт исходниками текущей копии. Данные и генерируемые файлы приложения исключены.

```bash
node --experimental-test-coverage \
  --test-coverage-include="$PWD/app/*.js" \
  --test-coverage-include="$PWD/bot/*.js" \
  --test-coverage-include="$PWD/bot/lib/**/*.js" \
  --test-coverage-include="$PWD/scripts/**/*.js" \
  --test-coverage-exclude="$PWD/app/{data,changes,repostats,survey2026,survey2026-live}.js" \
  --test bot/test/*.test.js tests/*.test.js
```

- Среда — Node.js v24.15.0, macOS x64.
- Исходники — HEAD `30b6381331a5e74b00b0172156ce8adddc01f0a5` и рабочие изменения этапа 005, включая `scripts/repostats.js` и `tests/survey-cards.test.js`.
- Результат — 49 из 49 тестов прошли. В отдельной копии по 10 файлам отчёта покрытие строк составило **79,10 %**, ветвей **75,21 %**, функций **74,87 %**. В рабочей копии те же 49 тестов дали 78,97 %, 74,89 % и 74,36 % соответственно. В отчётах различалось только покрытие `bot/lib/store.js`, в блоке ожидания занятой блокировки журнала ответов.
- В отчёт вошли `app/shared.js`, `bot/{bot,funnel}.js`, `bot/lib/{logos,quiz,store,texts}.js`, `scripts/{changes,sitegen}.js` и `scripts/lib/survey-merge.js`. Файлы, которые средство покрытия не увидело, выпадают из расчёта. Это касается и незагруженных исходников, и части сценариев, где тесты выполняют код в VM под синтетическим именем или запускают внешние процессы. Проценты относятся к перечисленным файлам. [Документация Node.js v24.15.0](https://nodejs.org/download/release/v24.15.0/docs/api/test.html#collecting-code-coverage).

**Рассмотренные варианты** — отчёт без фильтров включает временные копии и большие файлы данных. Сторонний сборщик увеличивает число зависимостей.

## SonarQube

**Решение** — возможный следующий этап начинается с информационного пилота по New Code на небольшом PR. Для анализа PR сравнивать изменения с целевой веткой и оценить применимость результатов к сопровождению JavaScript. Для обычного анализа main согласовать отдельную точку отсчёта New Code. До пилота уточнить редакцию сервера, область исходников, передачу отчёта покрытия при необходимости и способ анализа форков без выдачи секретов их коду.

**Основание** — анализ PR в SonarQube Server доступен начиная с Developer Edition, а правила гейта PR применяются к новому коду. Подключение сервиса, внешнего аккаунта и настройка удаленных правил находятся за пределами этапа 006. [Анализ PR](https://docs.sonarsource.com/sonarqube-server/2025.4/analyzing-source-code/pull-request-analysis/introduction), [New Code](https://docs.sonarsource.com/sonarqube-server/user-guide/about-new-code).

**Рассмотренные варианты** — обязательный SonarQube сейчас добавил бы внешний сервис на критический путь. Гейт по всему историческому коду потребовал бы отдельного решения по накопленным замечаниям.

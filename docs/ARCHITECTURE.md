# Архитектура ландшафта

Модель каталога описана в [модели данных](../specs/001-landscape-baseline/data-model.md). Команды разработки и публикации собраны в [AGENTS.md](../AGENTS.md).

## Архитектурное решение

**Делаем свой статический фронтенд.** Две оси фильтров (роль + контекст) + зрелость/происхождение/лицензия/доступность, полностью русский UI, связи и граф. HTML/CSS/JS без сборки и зависимостей, данные — `window.LANDSCAPE` в `app/data.js`. Деплой статикой на GitHub Pages.

## Автоматические проверки и публикация

Версия Node.js задана в `.node-version` (24). Оба workflow на Ubuntu 24.04
вызывают [общую action](../.github/actions/quality-gate/action.yml) после checkout
с полной историей. Она выполняет `npm ci`, `npm run lint` и оба валидатора.

`validate.yml` запускает `Project checks` (линтер, валидаторы и пробная сборка),
`Node.js tests` (модульные и интеграционные тесты с порогом покрытия) и
`Browser regressions` параллельно на PR в main, push в main и при ручном запуске.
SonarQube Cloud читает LCOV двух тестовых заданий. `Quality gate` требует успеха
этих заданий, `Built site · WebKit` и успешного анализа SonarQube, если он
применим к запуску. WebKit работает с артефактом `public-site` из пробной сборки.
Из того же артефакта `Lighthouse CI report` аудирует главную, схему и страницу
инструмента. Отчёт `lighthouse-reports` доступен в GitHub Actions отдельно от
обязательного гейта.
Общий результат публикует задание `Quality report`. [Где читать сводку и JSON](QUALITY.md).
Workflow получает только `contents: read`.

`deploy.yml` запускается при push в main и вручную. Задание сборки с
`contents: read` повторяет линтер, валидаторы, тесты Node.js и сборку, затем
проверяет готовый `dist/` в WebKit до загрузки. Отдельное
задание с `pages: write` и `id-token: write` ожидает успешной сборки и
публикует артефакт этого запуска в окружении `github-pages`.

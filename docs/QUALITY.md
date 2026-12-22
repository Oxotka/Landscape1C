# Отчёт о качестве

Откройте **Summary → Отчёт о качестве** в прогоне [«Проверки PR»](https://github.com/Oxotka/Landscape1C/actions/workflows/validate.yml). Для состояния проекта выбирайте прогон ветки `main`, для проверки изменений — прогон нужного PR. Отчёт привязан к коммиту и попытке запуска.

В сводке видны итог `Quality gate`, статусы всех заданий, покрытие строк Node.js и Chromium, баллы Lighthouse по страницам, LCP и замечания по доступности. Проценты рассчитаны по всему содержимому каждого LCOV. В Chromium туда входят загруженные файлы данных, а порог Node.js применяется к своему списку файлов. Покрытие продукта смотрите в SonarQube. Lighthouse служит для наблюдения, условия слияния определяет `Quality gate`.

## Как агенту получить результат

```bash
gh run list --workflow validate.yml --branch main --status completed --limit 5
gh run download RUN_ID -n quality-report -D /tmp/landscape-quality-RUN_ID
```

Подставьте номер нужного прогона и прочитайте `quality-report.json`. `checks` содержит статусы заданий, `lineCoverage` — числа покрытых и учтённых строк, `lighthouse` — показатели и найденные проблемы по адресам страниц. `null` для покрытия и пустой список Lighthouse означают отсутствие данных в прогоне. `runUrl`, `runAttempt` и `sha` помогают проверить источник перед сравнением.

Для деталей скачайте `lighthouse-reports` из того же прогона. Поле `report` указывает на JSON нужной страницы с конкретными элементами, а рядом лежит HTML-версия. Исходный замер для сравнения зафиксирован в [Spec Kit](../specs/011-public-build-quality/research.md#исходный-замер-lighthouse-в-github-actions).

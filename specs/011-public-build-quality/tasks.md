# Задачи — проверки собранного сайта

- [x] T001 [US1] Проверить карту, статическую страницу карточки и экспорт схемы в WebKit через `playwright.dist.config.js` и `tests/browser/dist.spec.js`. Два сценария прошли по два раза на `dist/`.
- [x] T002 [US1] Добавить проверку WebKit собранного артефакта в `.github/workflows/validate.yml` и `.github/workflows/deploy.yml`.
- [x] T003 [US2] Настроить мобильные замеры и отчёт Lighthouse CI в `lighthouserc.json` и `.github/workflows/validate.yml`.
- [x] T004 Подтвердить гейт и отчёт GitHub Actions по `specs/011-public-build-quality/quickstart.md`. [Проверки PR №55 прошли](https://github.com/Oxotka/Landscape1C/actions/runs/50978360484/attempts/2).
- [x] T005 Проверить общую сводку и JSON для агентов на полном наборе артефактов и при частичном сбое. [Публикация JSON в GitHub Actions](https://github.com/Oxotka/Landscape1C/actions/runs/50980226409) подтверждена скачиванием артефакта при красном гейте. Генератор покрыт тестами Node.js.
- [x] T006 Исправить контраст, доступное имя кнопки скачивания и основной ориентир схемы. Старые отчёты провалили три аудита, неполный манифест был отклонён, все девять замеров исправленной сборки прошли.

На PR T002 и T003 используют результат сборки Project checks. T004 проверяет все сценарии.

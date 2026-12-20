# Воспроизведение

1. Установить зависимости на Node.js 24 командой `npm ci`, браузер — `npx playwright install chromium`.
2. Выполнить `npm run lint`, `node scripts/validate.js`, `node bot/validate.js`, `npm run test:coverage -- --ci`, `npm run test:browser:coverage` и `node scripts/build.js`.
3. Убедиться, что новые файлы есть в соответствующем LCOV и сценарии проходят. После слияния дождаться качества и публикации на `main`.
4. Сверить облачное покрытие строк и записать результат в `tasks.md` с указанием коммита.

# Проверка

На Node.js 24 установите зависимости через `npm ci`, затем выполните:

```bash
node scripts/build.js
npx playwright install webkit
npm run test:dist
npm exec --yes --package=@lhci/cli@0.18.0 -- lhci autorun --failOnUploadFailure
```

Для Lighthouse нужен установленный Chrome или Chromium. HTML-отчёты и
`manifest.json` появятся в `test-results/lighthouse/`. В GitHub Actions
скачайте артефакт `lighthouse-reports` из прогона «Проверки PR».

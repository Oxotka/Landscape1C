// Сборка папки dist/ для ручной выгрузки на хостинг.
// Берёт публичную статику из app/ и выкидывает инструменты разработки.
// Запуск: node scripts/build.js
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

// Не нужно на публичном хостинге (только локальная разработка / артефакты).
const EXCLUDE = new Set([
  "editor.html", "editor.js", "editor.css",   // редактор разметки — пишет в data.js, только локально
  "survey2026-live.js", "survey2026-live.js.tmp", // локальные агрегаты боевой волны
  ".DS_Store",
]);
function build(root) {
  const APP = path.join(root, "app");
  const DIST = path.join(root, "dist");
  const run = (script, ...args) =>
    execFileSync(process.execPath, [path.join(root, "scripts", script), ...args], { stdio: "inherit" });

  // Итоговый набор опроса всегда собирается из архивных источников.
  run("survey-publish.js");

  // В репозитории история пересобирается из полной Git-истории и текущих данных.
  // В копии без Git используется сохраненный app/changes.js.
  run("changes.js", "--if-available");

  // 1. Целостность данных — мусор на хостинг не выкладываем.
  run("validate.js");

  // 2. Освежаем sitemap.xml и llms.txt из данных — в dist уходят актуальные.
  run("sitegen.js");

  // 2б. Версии ?v= по содержимому ассетов — забытый вручную cachebust не должен
  //     уезжать в деплой устаревшими хешами (браузеры отдадут старый кеш).
  run("cachebust.js");

  // 3. Чистим и копируем app/ → dist/ с фильтром.
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.cpSync(APP, DIST, { recursive: true, filter: (src) => !EXCLUDE.has(path.basename(src)) });

  // 4. Сводка.
  const files = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p); else files.push(path.relative(DIST, p));
    }
  })(DIST);
  console.log(`✓ dist/ собран: ${files.length} файлов → ${DIST}`);
}

if (require.main === module) build(path.join(__dirname, ".."));
module.exports = { build };

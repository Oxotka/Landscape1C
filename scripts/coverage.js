const { spawnSync } = require("node:child_process");
const {
    copyFileSync,
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
} = require("node:fs");
const { tmpdir } = require("node:os");
const { join, relative, resolve, sep } = require("node:path");

const root = resolve(__dirname, "..");
const baselineFiles = [
    "app/shared.js",
    "bot/bot.js",
    "bot/funnel.js",
    "bot/lib/logos.js",
    "bot/lib/quiz.js",
    "bot/lib/store.js",
    "bot/lib/texts.js",
    "scripts/changes.js",
    "scripts/lib/survey-merge.js",
    "scripts/sitegen.js",
];
const files = [
    "app/app.js",
    "app/detail.js",
    "app/nav.js",
    "app/analytics.js",
    "app/onboarding.js",
    "scripts/validate.js",
    "bot/lib/max.js",
    "bot/lib/telegram.js",
    ...baselineFiles,
];
const vmFiles = new Set(["app/analytics.js", "app/onboarding.js"]);
const metrics = [
    ["Строки", "LH", "LF"],
    ["Ветви", "BRH", "BRF"],
    ["Функции", "FNH", "FNF"],
];
const ci = process.argv.includes("--ci");
const minimumLineCoverage = 78;

function readCoverage(lcov) {
    const records = new Map();
    for (const record of lcov.split("end_of_record")) {
        const fields = Object.fromEntries(
            [...record.matchAll(/^(SF|LH|LF|BRH|BRF|FNH|FNF):(.+)$/gm)].map(
                ([, key, value]) => [key, value],
            ),
        );
        if (!fields.SF) continue;
        const path = relative(root, resolve(root, fields.SF))
            .split(sep)
            .join("/");
        records.set(path, fields);
    }
    return records;
}

function format(hits, total) {
    return total
        ? `${hits}/${total} (${((hits * 100) / total).toFixed(2)}%)`
        : "—";
}

function saveCoverageForCI(records, lcov, directory) {
    const missing = baselineFiles.filter((file) => !records.has(file));
    if (missing.length) {
        throw new Error("В LCOV нет базовых файлов: " + missing.join(", "));
    }
    const baseline = baselineFiles.map((file) => records.get(file));
    const hits = baseline.reduce((sum, record) => sum + Number(record.LH), 0);
    const total = baseline.reduce((sum, record) => sum + Number(record.LF), 0);
    if (!(total > 0 && hits * 100 >= total * minimumLineCoverage)) {
        throw new Error(
            `Покрытие строк базовых файлов — ${format(hits, total)}, минимум — ${minimumLineCoverage}%`,
        );
    }
    mkdirSync(directory, { recursive: true });
    copyFileSync(lcov, join(directory, "lcov.info"));
}

function printCoverage(records) {
    const rows = [];
    const measured = [];
    const totals = metrics.map(() => [0, 0]);
    for (const file of files) {
        const fields = records.get(file);
        const row = { Путь: file, Статус: "измерен" };
        if (fields) {
            measured.push(file);
            metrics.forEach(([label, hit, found], index) => {
                const hits = Number(fields[hit] ?? 0);
                const total = Number(fields[found] ?? 0);
                totals[index][0] += hits;
                totals[index][1] += total;
                row[label] = format(hits, total);
            });
        } else {
            row.Статус = vmFiles.has(file)
                ? "нет атрибуции VM в LCOV"
                : "LCOV не зафиксировал выполнение";
            for (const [label] of metrics) row[label] = "—";
        }
        rows.push(row);
    }
    console.table(rows);
    console.log(`Измерено ${measured.length} из ${files.length} путей.`);
    if (measured.length === 0) {
        console.log("Нет измеренного итога Node.js.");
        return;
    }
    console.log("В итог Node.js входят " + measured.join(", "));
    totals.forEach(([hits, total], index) => {
        console.log(`${metrics[index][0]} — ${format(hits, total)}`);
    });
}

module.exports = { baselineFiles, readCoverage, saveCoverageForCI };
if (require.main !== module) return;

const temp = mkdtempSync(join(tmpdir(), "landscape-coverage-"));
try {
    const lcov = join(temp, "coverage.lcov");
    const result = spawnSync(
        process.execPath,
        [
            "--experimental-test-coverage",
            ...files.map(
                (file) => "--test-coverage-include=" + join(root, file),
            ),
            "--test-coverage-include=" + __filename,
            "--test-coverage-include=" + join(root, "bot/notify.js"),
            "--test-coverage-include=" + join(root, "scripts/build.js"),
            "--test-coverage-include=" + join(root, "scripts/cachebust.js"),
            "--test-coverage-include=" + join(root, "bot/remind.js"),
            "--test-coverage-include=" + join(root, "bot/render-logos.js"),
            "--test-coverage-include=" + join(root, "scripts/repostats.js"),
            "--test-coverage-include=" + join(root, "scripts/linkcheck.js"),
            "--test-coverage-include=" + join(root, "scripts/quality-report.js"),
            "--test-reporter=dot",
            "--test-reporter-destination=stdout",
            "--test-reporter=lcov",
            "--test-reporter-destination=" + lcov,
            "--test",
            "bot/test/*.test.js",
            "tests/*.test.js",
        ],
        { cwd: root, stdio: "inherit" },
    );
    if (result.error) console.error(result.error.message);
    process.exitCode = result.status ?? 1;
    const records = readCoverage(
        existsSync(lcov) ? readFileSync(lcov, "utf8") : "",
    );
    printCoverage(records);
    if (ci && result.status === 0) {
        saveCoverageForCI(records, lcov, join(root, "coverage"));
    }
    console.log(
        `Итог Node-тестов — код выхода ${process.exitCode}${result.signal ? " (" + result.signal + ")" : ""}.`,
    );
} finally {
    rmSync(temp, { recursive: true, force: true });
}

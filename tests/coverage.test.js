const assert = require("node:assert/strict");
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { test } = require("node:test");
const { baselineFiles, readCoverage, saveCoverageForCI } = require("../scripts/coverage.js");

function report(hits, files = baselineFiles) {
    return files.map((file) => `SF:${file}\nLH:${hits}\nLF:100\nend_of_record\n`).join("");
}

test("Режим CI сохраняет LCOV при покрытии ровно 78%", (t) => {
    const temp = mkdtempSync(join(tmpdir(), "landscape-coverage-test-"));
    t.after(() => rmSync(temp, { recursive: true, force: true }));
    const lcov = join(temp, "report.lcov");
    const directory = join(temp, "coverage");
    const content = report(78);
    writeFileSync(lcov, content);
    saveCoverageForCI(readCoverage(content), lcov, directory);
    assert.equal(readFileSync(join(directory, "lcov.info"), "utf8"), content);
});

test("Режим CI отклоняет покрытие ниже порога даже при высоком покрытии других файлов", () => {
    const content = report(77) + report(100, ["scripts/coverage.js"]);
    assert.throws(() => saveCoverageForCI(readCoverage(content)), /минимум — 78%/);
});

test("Режим CI отклоняет отчёт без базового файла", () => {
    const content = report(100, baselineFiles.slice(1));
    assert.throws(() => saveCoverageForCI(readCoverage(content)), /В LCOV нет базовых файлов: app\/shared\.js/);
});

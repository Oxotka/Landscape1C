const { test } = require("node:test");
const assert = require("node:assert/strict");
const { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { dirname, join } = require("node:path");
const { writeReport } = require("../scripts/quality-report.js");

function fixture(t, status) {
    const directory = mkdtempSync(join(tmpdir(), "landscape-quality-"));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const keys = ["gate", "validate", "node_tests", "browser", "dist_smoke", "sonar", "lighthouse"];
    const env = {
        GITHUB_SERVER_URL: "https://github.com",
        GITHUB_REPOSITORY: "example/project",
        GITHUB_RUN_ID: "23",
        GITHUB_RUN_ATTEMPT: "2",
        GITHUB_SHA: "revision",
        GITHUB_STEP_SUMMARY: join(directory, "summary.md"),
        QUALITY_NEEDS: JSON.stringify(Object.fromEntries(
            keys.map((key) => [key, { result: status[key] ?? "success" }]),
        )),
    };
    return {
        save(name, value) {
            const file = join(directory, "quality-inputs", name);
            mkdirSync(dirname(file), { recursive: true });
            writeFileSync(file, typeof value === "string" ? value : JSON.stringify(value));
        },
        publish() {
            writeReport(directory, env);
            return {
                json: JSON.parse(readFileSync(join(directory, "quality-report.json"), "utf8")),
                summary: readFileSync(env.GITHUB_STEP_SUMMARY, "utf8"),
            };
        },
    };
}

test("Отчёт объединяет покрытие и представительный замер Lighthouse", (t) => {
    const { save, publish } = fixture(t, {});
    save("node-coverage/lcov.info", "SF:tools.js\nLF:5\nLH:4\nLF:10\nLH:8\n");
    save("browser-coverage/lcov.info", "LF:2\nLH:1\n");
    save("lighthouse-reports/manifest.json", [
        { isRepresentativeRun: false, jsonPath: "unused.json" },
        {
            isRepresentativeRun: true,
            jsonPath: "/ci/lighthouse/scheme.json",
            url: "http://localhost:8123/scheme.html",
            summary: { performance: 0.81, accessibility: 0.84, "best-practices": 1, seo: 1 },
        },
        {
            isRepresentativeRun: true,
            jsonPath: "/ci/lighthouse/home.json",
            url: "http://localhost:8123/",
            summary: { performance: 0.92, accessibility: 1, "best-practices": 1, seo: 1 },
        },
    ]);
    save("lighthouse-reports/scheme.json", {
        audits: {
            "largest-contentful-paint": { numericValue: 2000 },
            "button-name": { id: "button-name", score: 0, title: "Имя кнопки" },
            "document-title": { id: "document-title", score: 1, title: "Заголовок" },
        },
        categories: { accessibility: { auditRefs: [{ id: "button-name" }, { id: "document-title" }] } },
    });
    save("lighthouse-reports/home.json", {
        audits: { "largest-contentful-paint": {} },
        categories: { accessibility: { auditRefs: [] } },
    });
    save("lighthouse-reports/assertion-results.json", [
        { passed: false, level: "error", url: "http://localhost:8123/", auditId: "http-status-code", operator: ">=", expected: 1, values: [1, 0, 1] },
        { passed: false, level: "error", url: "http://localhost:8123/", auditId: "largest-contentful-paint", operator: "<=", expected: 3000, values: [2800, 3300, 3400] },
        { passed: false, level: "warn", url: "http://localhost:8123/", auditId: "unused", values: [0] },
    ]);
    const { json, summary } = publish();
    assert.equal(json.sha, "revision");
    assert.equal(json.runAttempt, 2);
    assert.deepEqual(json.lineCoverage.node_tests, { covered: 12, total: 15, percent: 80 });
    assert.equal(json.lineCoverage.browser.percent, 50);
    assert.equal(json.lighthouse.length, 2);
    assert.equal(json.lighthouse[0].report, "scheme.json");
    assert.deepEqual(json.lighthouse[0].accessibilityFindings, [{ id: "button-name", title: "Имя кнопки" }]);
    assert.match(summary, /scheme.html.*81.*84.*100.*100.*2\.00 с/);
    assert.match(summary, /button-name/);
    assert.equal(json.lighthouse[1].lcpMs, null);
    assert.deepEqual(json.lighthouseFailures, [
        { path: "/", auditId: "http-status-code", failedRuns: 1 },
        { path: "/", auditId: "largest-contentful-paint", failedRuns: 2 },
    ]);
    assert.match(summary, /http-status-code.*замеров: 1/);
});

test("Отчёт показывает сбой гейта даже без результатов измерений", (t) => {
    const { save, publish } = fixture(t, { gate: "failure", browser: "failure", sonar: "skipped", lighthouse: "failure" });
    save("node-coverage/lcov.info", "LF:0\nLH:0\n");
    const { json, summary } = publish();
    assert.equal(json.checks.gate, "failure");
    assert.equal(json.checks.sonar, "skipped");
    assert.deepEqual(json.lineCoverage, { node_tests: null, browser: null });
    assert.deepEqual(json.lighthouse, []);
    assert.deepEqual(json.lighthouseFailures, []);
    assert.match(summary, /Quality gate \| failure/);
    assert.doesNotMatch(summary, /### Lighthouse/);
});

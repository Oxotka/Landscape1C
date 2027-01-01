const { appendFileSync, existsSync, readFileSync, writeFileSync } = require("node:fs");
const { basename, join } = require("node:path");

const labels = {
    gate: "Quality gate",
    validate: "Project checks",
    node_tests: "Node.js tests",
    browser: "Browser regressions · Chromium",
    dist_smoke: "Built site · WebKit",
    sonar: "SonarQube Cloud",
    lighthouse: "Lighthouse CI",
};
const artifacts = {
    node_tests: "node-coverage",
    browser: "browser-coverage",
    lighthouse: "lighthouse-reports",
    report: "quality-report",
};

function lineCoverage(file) {
    if (!existsSync(file)) return null;
    const totals = { LF: 0, LH: 0 };
    for (const [, key, value] of readFileSync(file, "utf8").matchAll(/^(LF|LH):(\d+)$/gm)) {
        totals[key] += Number(value);
    }
    const { LF: total, LH: covered } = totals;
    return total ? { covered, total, percent: Number((100 * covered / total).toFixed(2)) } : null;
}

function lighthousePages(directory) {
    const manifest = join(directory, "manifest.json");
    if (!existsSync(manifest)) return [];
    return JSON.parse(readFileSync(manifest, "utf8"))
        .filter((entry) => entry.isRepresentativeRun)
        .map((entry) => {
            const report = basename(entry.jsonPath);
            const { audits, categories } = JSON.parse(readFileSync(join(directory, report), "utf8"));
            return {
                path: new URL(entry.url).pathname,
                scores: Object.fromEntries(
                    Object.entries(entry.summary).map(([name, value]) => [name, Math.round(100 * value)]),
                ),
                lcpMs: audits["largest-contentful-paint"].numericValue ?? null,
                accessibilityFindings: categories.accessibility.auditRefs
                    .map(({ id }) => audits[id])
                    .filter(({ score }) => score === 0)
                    .map(({ id, title }) => ({ id, title })),
                report,
            };
        });
}

function lighthouseFailures(directory) {
    const file = join(directory, "assertion-results.json");
    if (!existsSync(file)) return [];
    return JSON.parse(readFileSync(file, "utf8"))
        .filter(({ passed, level }) => !passed && level === "error")
        .map(({ url, auditId, values, operator, expected }) => ({
            path: new URL(url).pathname,
            auditId,
            failedRuns: values.filter((value) =>
                value === null || (operator === "<=" ? value > expected : value < expected),
            ).length,
        }));
}

function writeReport(directory, env) {
    const needs = JSON.parse(env.QUALITY_NEEDS);
    const input = join(directory, "quality-inputs");
    const report = {
        schemaVersion: 1,
        runUrl: `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`,
        runAttempt: Number(env.GITHUB_RUN_ATTEMPT),
        sha: env.GITHUB_SHA,
        checks: Object.fromEntries(Object.keys(labels).map((key) => [key, needs[key].result])),
        lineCoverage: {
            node_tests: lineCoverage(join(input, artifacts.node_tests, "lcov.info")),
            browser: lineCoverage(join(input, artifacts.browser, "lcov.info")),
        },
        lighthouse: lighthousePages(join(input, artifacts.lighthouse)),
        lighthouseFailures: lighthouseFailures(join(input, artifacts.lighthouse)),
        artifacts,
    };
    writeFileSync(join(directory, "quality-report.json"), JSON.stringify(report, null, 2) + "\n");

    const summary = [
        "## Отчёт о качестве", "",
        `Коммит \`${report.sha}\`, попытка ${report.runAttempt}.`, "",
        "| Проверка | Статус | Покрытие строк по LCOV |", "| --- | --- | ---: |",
    ];
    for (const [key, label] of Object.entries(labels)) {
        const coverage = report.lineCoverage[key];
        const lines = coverage ? `${coverage.percent}% (${coverage.covered}/${coverage.total})` : "—";
        summary.push(`| ${label} | ${report.checks[key]} | ${lines} |`);
    }
    if (report.lighthouse.length) {
        summary.push(
            "", "### Lighthouse · мобильный профиль", "",
            "| Страница | Скорость | Доступность | Лучшие практики | SEO | LCP |",
            "| --- | ---: | ---: | ---: | ---: | ---: |",
        );
        for (const { path, scores, lcpMs } of report.lighthouse) {
            const lcp = lcpMs === null ? "—" : `${(lcpMs / 1000).toFixed(2)} с`;
            summary.push(
                `| \`${path}\` | ${scores.performance} | ${scores.accessibility} | ${scores["best-practices"]} | ${scores.seo} | ${lcp} |`,
            );
        }
        summary.push("");
        for (const { path, accessibilityFindings } of report.lighthouse) {
            if (!accessibilityFindings.length) continue;
            const findings = accessibilityFindings.map(({ id }) => `\`${id}\``).join(", ");
            summary.push(`- \`${path}\` — ${findings}`);
        }
    }
    if (report.lighthouseFailures.length) {
        summary.push("", "### Проваленные обязательные аудиты", "");
        for (const { path, auditId, failedRuns } of report.lighthouseFailures) {
            summary.push(`- \`${path}\` — \`${auditId}\`, не прошли замеров: ${failedRuns}`);
        }
    }
    summary.push("", `[Артефакты прогона](${report.runUrl}#artifacts) · JSON для агентов — \`quality-report\`.`, "");
    appendFileSync(env.GITHUB_STEP_SUMMARY, summary.join("\n"));
}

module.exports = { writeReport };
if (require.main === module) writeReport(process.cwd(), process.env);

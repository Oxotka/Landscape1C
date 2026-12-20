const { mkdir, writeFile } = require("node:fs/promises");
const { resolve, sep } = require("node:path");
const { fileURLToPath, pathToFileURL } = require("node:url");
const { test: base, expect } = require("@playwright/test");

const app = resolve(__dirname, "../../app");
const rawCoverage = resolve(__dirname, "../../coverage/browser-raw");

const test = base.extend({
    browserCoverage: [
        async ({ page }, use, testInfo) => {
            if (!process.env.BROWSER_COVERAGE) {
                await use();
                return;
            }
            await page.coverage.startJSCoverage({ resetOnNavigation: false });
            await use();
            await saveCoverage(page, testInfo);
        },
        { auto: true },
    ],
});

async function saveCoverage(page, testInfo) {
    const entries = await page.coverage.stopJSCoverage();
    const result = [];
    for (const { url, scriptId, functions } of entries) {
        const source = new URL(url);
        // Встроенные скрипты Chromium связывает с URL документа, в том числе 404.
        if (!source.pathname.endsWith(".js")) continue;
        let path;
        if (source.protocol === "file:") {
            path = fileURLToPath(source);
        } else if (
            source.protocol === "http:" &&
            source.hostname === "127.0.0.1"
        ) {
            path = resolve(app, "." + decodeURIComponent(source.pathname));
        } else {
            continue;
        }
        if (!path.startsWith(app + sep)) continue;
        result.push({ url: pathToFileURL(path).href, scriptId, functions });
    }
    await mkdir(rawCoverage, { recursive: true });
    await writeFile(
        resolve(
            rawCoverage,
            `coverage-${process.pid}-${testInfo.testId}-${testInfo.retry}.json`,
        ),
        JSON.stringify({ result }),
    );
}

module.exports = { test, expect };

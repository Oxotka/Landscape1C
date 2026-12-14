const { readdir, readFile } = require("node:fs/promises");
const { resolve } = require("node:path");
const { fileURLToPath } = require("node:url");
const v8ToIstanbul = require("v8-to-istanbul");
const { createCoverageMap } = require("istanbul-lib-coverage");
const { createContext } = require("istanbul-lib-report");
const reports = require("istanbul-reports");

async function main() {
    const raw = resolve(__dirname, "../../coverage/browser-raw");
    const coverageMap = createCoverageMap({});
    for (const name of await readdir(raw)) {
        const { result } = JSON.parse(
            await readFile(resolve(raw, name), "utf8"),
        );
        for (const { url, functions } of result) {
            const converter = v8ToIstanbul(fileURLToPath(url));
            await converter.load();
            converter.applyCoverage(functions);
            coverageMap.merge(converter.toIstanbul());
        }
    }
    if (coverageMap.files().length === 0) {
        throw new Error("Пустой отчёт покрытия Chromium");
    }
    reports.create("lcovonly").execute(
        createContext({
            dir: resolve(__dirname, "../../coverage/browser"),
            coverageMap,
        }),
    );
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});

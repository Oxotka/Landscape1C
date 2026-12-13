const { defineConfig, devices } = require("@playwright/test");

module.exports = defineConfig({
    testDir: "./tests/browser",
    reporter: "list",
    outputDir: "test-results",
    projects: [
        {
            name: "http",
            testMatch: "home.spec.js",
            use: devices["Desktop Chrome"],
        },
        {
            name: "file",
            testMatch: "file.spec.js",
            use: devices["Desktop Chrome"],
        },
    ],
});

const { defineConfig, devices } = require("@playwright/test");

const origin = "http://127.0.0.1:8125";

module.exports = defineConfig({
    testDir: "./tests/browser",
    testMatch: "dist.spec.js",
    reporter: "list",
    outputDir: "test-results/dist",
    use: { ...devices["Desktop Safari"], baseURL: origin },
    webServer: {
        command: "python3 -m http.server 8125 --bind 127.0.0.1 --directory dist --protocol HTTP/1.1",
        url: origin,
        reuseExistingServer: false,
        stderr: "ignore",
    },
});

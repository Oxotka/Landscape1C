import globals from "globals";

export default [
    {
        ignores: [
            "app/changes.js",
            "app/repostats.js",
            "app/survey2026.js",
            "app/survey2026-live.js",
            "app/tools/",
            "bot/test/tmp/",
            "dist/",
            "tmp/",
            ".worktrees/",
        ],
    },
    {
        files: ["app/**/*.js"],
        languageOptions: {
            sourceType: "script",
            globals: globals.browser,
        },
        rules: { "no-undef": ["error", { typeof: true }] },
    },
    {
        files: ["app/app.js", "app/graph.js", "app/scheme.js"],
        languageOptions: { globals: { NAV: "readonly" } },
    },
    {
        files: ["bot/**/*.js", "scripts/**/*.js", "tests/**/*.js", "promo/genqr.js"],
        languageOptions: {
            sourceType: "commonjs",
            globals: globals.node,
        },
        rules: { "no-undef": ["error", { typeof: true }] },
    },
];

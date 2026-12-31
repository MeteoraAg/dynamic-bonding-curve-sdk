import js from "@eslint/js";
import eslintConfigPrettier from "eslint-config-prettier";
import onlyWarn from "eslint-plugin-only-warn";
import tseslint from "typescript-eslint";

/** @type {import("eslint").Linter.Config[]} */
export default [
    js.configs.recommended,
    eslintConfigPrettier,
    ...tseslint.configs.recommended,
    {
        plugins: {
            onlyWarn,
        },
    },
    {
        ignores: ["dist/**", "examples/**", "scripts/**", "src/generated/**"],
    },
    {
        rules: {
            "no-console": ["error", { allow: ["warn", "error"] }],
        }
    },
    {
        files: ["tests/**/*.ts", "**/*.test.ts"],
        rules: {
            "no-console": "off"
        }
    }
];

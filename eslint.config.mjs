import js from "@eslint/js";
import eslintConfigPrettier from "eslint-config-prettier";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/dist-seed/**",
      "**/.next/**",
      "**/.turbo/**",
      "**/coverage/**",
      "**/playwright-report/**",
      "**/test-results/**",
      "**/next-env.d.ts",
      "scripts/load-test.k6.js",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/ban-ts-comment": [
        "error",
        {
          "ts-ignore": true,
          "ts-nocheck": true,
          "ts-expect-error": "allow-with-description",
        },
      ],
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
        },
      ],
      "no-restricted-imports": [
        "error",
        {
          paths: [
            { name: "axios", message: "Cấm dùng axios (AGENTS.md §2)." },
            { name: "antd", message: "Cấm dùng Ant Design (AGENTS.md §2)." },
            { name: "@mui/material", message: "Cấm dùng MUI (AGENTS.md §2)." },
            { name: "styled-components", message: "Cấm dùng styled-components (AGENTS.md §2)." },
          ],
        },
      ],
    },
  },
  {
    files: ["packages/core/src/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@lass/db",
                "@lass/db/*",
                "drizzle-orm",
                "drizzle-orm/*",
                "pg",
                "fastify",
                "react",
                "next",
                "next/*",
              ],
              message: "packages/core là domain thuần TS, cấm import DB/HTTP/React (AGENTS.md §2).",
            },
          ],
        },
      ],
    },
  },
  eslintConfigPrettier,
);

import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/", "examples/", "node_modules/"] },
  js.configs.recommended,
  { languageOptions: { globals: globals.node } },
  {
    // Code that runs in the page.
    files: ["src/**/client/**/*.{ts,tsx}", "src/**/client.ts"],
    languageOptions: { globals: globals.browser },
  },
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.{ts,tsx}", "e2e/**/*.ts"],
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },
  {
    // Shared platform code never imports from modules.
    files: ["src/core/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [{ group: ["**/modules/**"], message: "src/core never imports from modules." }] }],
    },
  },
  {
    // A module reaches another module only through its public index.
    files: ["src/modules/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "^\\.\\./(?!\\.\\.)[^/]+/(?!(index|client)\\.ts$)",
              message: "Import another module only from its index.ts, or client.ts in the browser.",
            },
          ],
        },
      ],
    },
  },
  {
    // Browser code one folder down in a module, such as overlay/client/, reaches other modules the same way.
    files: ["src/modules/*/client/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "^\\.\\./(?!\\.\\.)[^/]+/(?!(index|client)\\.ts$)",
              message: "Import another module only from its index.ts, or client.ts in the browser.",
            },
            {
              regex: "^\\.\\./\\.\\./(?!\\.\\.)[^/]+/(?!(index|client)\\.ts$)",
              message: "Import another module only from its index.ts, or client.ts in the browser.",
            },
          ],
        },
      ],
    },
  },
  {
    // Entry points and full-flow tests too.
    files: ["src/app/**/*.ts", "e2e/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [{ regex: "/modules/[^/]+/(?!index\\.ts$)", message: "Import a module only from its index.ts." }] },
      ],
    },
  },
);

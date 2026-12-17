import ts from "typescript-eslint";
import js from "@eslint/js";
import globals from "globals";
import react from "@eslint-react/eslint-plugin";
import reactHooks from "eslint-plugin-react-hooks";

const reactRecommended = react.configs.recommended;

export default [
  {
    ignores: ["dist/**", "coverage/**"],
  },
  {
    files: ["**/*.{js,jsx,ts,tsx}"],
    languageOptions: {
      ...reactRecommended.languageOptions,
      ecmaVersion: "latest",
      sourceType: "module",
      globals: {
        ...globals.browser,
        ...globals.node,
      },
      parserOptions: {
        ...reactRecommended.languageOptions.parserOptions,
        ecmaFeatures: {
          jsx: true,
        },
      },
    },
    plugins: {
      ...reactRecommended.plugins,
      "react-hooks": reactHooks,
    },
    settings: reactRecommended.settings,
    rules: {
      ...js.configs.recommended.rules,
      ...reactRecommended.rules,
      ...reactHooks.configs.recommended.rules,
    },
  },
  ...ts.configs.recommended.map(config => ({ ...config, files: ["**/*.{ts,tsx}"] })),
];

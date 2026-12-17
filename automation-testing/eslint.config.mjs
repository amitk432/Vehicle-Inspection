import tseslint from "typescript-eslint";

export default tseslint.config(
  ...tseslint.configs.recommended,
  {
    ignores: ["node_modules/**", "reports/**", "test-results/**", "playwright-report/**", "allure-results/**", "allure-report/**"],
  },
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "warn",
    },
  },
);

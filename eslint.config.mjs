import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const DEEP_MODULE_IMPORT = {
  group: ["@/modules/*/*", "@/modules/*/*/**"],
  message: "Import a business module through its entry point (@/modules/<name>), not its internals.",
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // The technical core knows nothing about business modules or routes.
    files: ["src/core/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/modules", "@/modules/**", "@/app", "@/app/**", "**/modules/**", "**/app/**"],
              message: "src/core must not depend on business modules or routes.",
            },
          ],
        },
      ],
    },
  },
  {
    // Business rules stay testable without the interface; modules talk through entry points.
    files: ["src/modules/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            DEEP_MODULE_IMPORT,
            {
              group: ["@/app", "@/app/**", "next", "next/**", "react", "react-dom", "react-dom/**"],
              message: "Business modules must not depend on routes, Next.js or React.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/app/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [DEEP_MODULE_IMPORT] }],
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "src/generated/**"]),
]);

export default eslintConfig;

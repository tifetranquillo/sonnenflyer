import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({
  baseDirectory: dirname(fileURLToPath(import.meta.url)),
});

const config = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    // next-env.d.ts wird von Next generiert und verstößt gegen eigene Regeln.
    ignores: [
      // Deckt auch die Build-Verzeichnisse weiterer Instanzen ab, siehe
      // FLYER_DIST_DIR — etwa .next-test und .next-build.
      ".next*/**",
      "node_modules/**",
      "data/**",
      "next-env.d.ts",
    ],
  },
];

export default config;

import { config } from "@remotion/eslint-config-flat";

export default [
  ...config,
  {
    files: ["tools/website-recording*.mjs", "tools/recording*.mjs"],
    languageOptions: {
      globals: Object.fromEntries(
        [
          "process",
          "Buffer",
          "URL",
          "setTimeout",
          "clearTimeout",
          "setInterval",
          "clearInterval",
          "fetch",
          "AbortSignal",
          "AbortController",
          "TextDecoder",
          "Response",
          "crypto",
          "console",
        ].map((name) => [name, "readonly"]),
      ),
    },
  },
  {
    // These globals are used inside browser page.evaluate callbacks only.
    files: ["tools/website-recording-capture.mjs"],
    languageOptions: {
      globals: {
        document: "readonly",
        window: "readonly",
        getComputedStyle: "readonly",
      },
    },
  },
];

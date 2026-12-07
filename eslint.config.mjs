import { config } from "@remotion/eslint-config-flat";

export default [
  ...config,
  {
    files: [
      "tools/website-recording*.mjs",
      "tools/recording*.mjs",
      "tools/workbench-local*.mjs",
    ],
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
    files: [
      "tools/website-recording-capture.mjs",
      "tools/website-recording-overlays.mjs",
      "tools/website-recording-overlays.test.mjs",
    ],
    languageOptions: {
      globals: {
        document: "readonly",
        innerWidth: "readonly",
        innerHeight: "readonly",
        window: "readonly",
        getComputedStyle: "readonly",
      },
    },
  },
];

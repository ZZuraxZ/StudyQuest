const config = {
  serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas"],
  outputFileTracingIncludes: {
    "/api/personal-courses/**": [
      "./node_modules/.pnpm/pdfjs-dist@*/node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs",
      "./node_modules/.pnpm/pdfjs-dist@*/node_modules/@napi-rs/canvas/**/*",
      "./node_modules/.pnpm/@napi-rs+canvas@*/node_modules/@napi-rs/canvas/**/*",
      "./node_modules/.pnpm/@napi-rs+canvas@*/node_modules/@napi-rs/canvas-*/**/*",
      "./node_modules/.pnpm/@napi-rs+canvas-*@*/node_modules/@napi-rs/canvas-*/**/*",
    ],
  },
  logging: {
    // Authentication actions receive credentials. Never print their arguments.
    serverFunctions: false,
    incomingRequests: { ignore: [/\/auth\//] },
  },
};

export default config;

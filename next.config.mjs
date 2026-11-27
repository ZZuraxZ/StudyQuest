const config = {
  serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas"],
  logging: {
    // Authentication actions receive credentials. Never print their arguments.
    serverFunctions: false,
    incomingRequests: { ignore: [/\/auth\//] },
  },
};

export default config;

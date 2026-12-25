// eas-cli has no way to say, without a person at a terminal, "sign the new app inside the app with the
// certificate the app has". It registers and signs everything else by itself. Preloaded, this says it.
const Module = require("node:module");
const load = Module._load;
Module._load = function (request, ...rest) {
  const exported = load.call(this, request, ...rest);
  const Context = exported?.CredentialsContext;
  if (Context && !Context.answers) {
    exported.CredentialsContext = class extends Context {
      static answers = true;
      constructor(options) {
        super({ ...options, nonInteractive: true });
      }
    };
  }
  const setUp = exported?.SetUpDistributionCertificate;
  if (setUp && !setUp.answers) {
    setUp.answers = true;
    let certificate;
    const run = setUp.prototype.runNonInteractiveAsync;
    setUp.prototype.runNonInteractiveAsync = function (ctx, current) {
      certificate ??= current;
      return run.call(this, ctx, current ?? certificate);
    };
  }
  return exported;
};

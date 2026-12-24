// The browser has no such native module: calls answer null, listeners can be removed, the rest is this same stand-in.
const nothing = () => null;
const answer = () => Object.assign(Promise.resolve(null), { remove: nothing });
const native = new Proxy(function standIn() {}, {
  get: (target, key) => {
    if (key === "__esModule") return true;
    if (key === "then" || key === "$$typeof") return undefined;
    if (key === "prototype") return target.prototype;
    if (key === Symbol.toPrimitive) return () => "";
    return native;
  },
  apply: answer,
  construct: () => ({}),
});
module.exports = native;

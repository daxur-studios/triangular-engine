// Replay the same inputs through the installed package in Node and the actual
// Angular page in Chrome. Two browser worlds alone miss host math differences.
module.exports = async function loadFlight() {
  const { build } = require("esbuild");
  const path = require("node:path");
  const { readFileSync } = require("node:fs");
  const { outputFiles } = await build({
    stdin: {
      contents: `export { Flight } from "./flight";
                 export { ring } from "./route";
                 export { Core } from "@daxur-studios/ribcage";`,
      resolveDir: path.resolve(__dirname, "../projects/demo-app/src/app/pages/cylinder-coast"),
    },
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
  });
  const url = Buffer.from(outputFiles[0].contents).toString("base64");
  const { Core, Flight, ring } = await import("data:text/javascript;base64," + url);
  const core = await Core.load(
    readFileSync(require.resolve("@daxur-studios/ribcage/beam_core.wasm")),
  );
  return { core, Flight, ring };
};

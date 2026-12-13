import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const here = fileURLToPath(new URL(".", import.meta.url));
const out = resolve("artifacts/capsule-human");
await mkdir(out, { recursive: true });
const source = JSON.parse(
  await readFile(resolve("artifacts/capsule-kitty/parts.json"), "utf8"),
);
const kitty = Object.fromEntries(
  ["body10", "ear", "visor", "tank", "paw"].map((k) => [k, source[k]]),
);
const human = JSON.parse(await readFile(resolve(out, "parts.json"), "utf8"));
const bundle = await build({
  entryPoints: [resolve(here, "companions.ts")],
  bundle: true,
  write: false,
  minify: true,
});
const html = await readFile(resolve(here, "companions.html"), "utf8");
await writeFile(
  resolve(out, "companions.html"),
  html
    .replace("<!-- parts -->", () => JSON.stringify({ human, kitty }))
    .replace("<!-- bundle -->", () =>
      bundle.outputFiles[0].text.replaceAll("</script", "<\\/script"),
    ),
);

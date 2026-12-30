// Compile le CSS Tailwind utilisé par prototype.html et l'intègre au fichier, qui s'ouvre ainsi sans réseau.
// À relancer après avoir ajouté ou retiré des classes : node docs/prototype/build-css.mjs
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const page = join(here, "prototype.html");
const block = /<style id="tailwind">[\s\S]*?<\/style>/;

const html = readFileSync(page, "utf8");
if (!block.test(html)) throw new Error('Bloc <style id="tailwind"> introuvable dans prototype.html');

const tmp = mkdtempSync(join(tmpdir(), "byte-prototype-"));
try {
  // Le bloc généré est retiré du contenu analysé pour ne pas s'auto-alimenter.
  writeFileSync(join(tmp, "content.html"), html.replace(block, ""));
  writeFileSync(join(tmp, "input.css"), "@tailwind base;\n@tailwind components;\n@tailwind utilities;\n");
  const css = execFileSync(
    "npx",
    ["--yes", "tailwindcss@3.4.17", "--config", join(here, "tailwind.config.cjs"),
      "--input", join(tmp, "input.css"), "--content", join(tmp, "content.html"), "--minify"],
    { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
  );
  writeFileSync(page, html.replace(block, () => `<style id="tailwind">${css.trim()}</style>`));
  console.log(`prototype.html mis à jour (${Math.round(css.length / 1024)} Ko de CSS).`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

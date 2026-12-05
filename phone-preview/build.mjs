import { writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const previewDir = fileURLToPath(new URL(".", import.meta.url));
const require = createRequire(import.meta.url);
const esbuild = require("esbuild");
const result = await esbuild.build({
  absWorkingDir: previewDir,
  entryPoints: ["main.tsx", "style.css"],
  bundle: true,
  write: false,
  jsx: "automatic",
  minify: true,
  format: "iife",
  nodePaths: (process.env.NODE_PATH ?? "").split(":").filter(Boolean),
  define: { "process.env.NODE_ENV": '"production"' },
  loader: { ".woff2": "dataurl" },
  outdir: "bundle",
  legalComments: "inline",
});
const js = result.outputFiles.find((file) => file.path.endsWith(".js")).text.replaceAll("</script", "<\\/script");
const css = result.outputFiles.find((file) => file.path.endsWith(".css")).text;
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#FFBAFF">
<title>In Sync · Phone preview</title>
<style>${css}</style>
</head>
<body><div id="root"></div><script>${js}</script></body>
</html>
`;
await writeFile(join(previewDir, "index.html"), html);

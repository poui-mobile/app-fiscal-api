import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

import { openApiSpec } from "../src/openapi.js";

const outputDir = path.resolve("docs");
mkdirSync(outputDir, { recursive: true });
writeFileSync(
  path.join(outputDir, "openapi.json"),
  `${JSON.stringify(openApiSpec, null, 2)}\n`,
);
console.log(`OpenAPI exportado em ${path.join(outputDir, "openapi.json")}`);

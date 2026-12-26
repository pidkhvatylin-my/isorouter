import { readFileSync, globSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (pattern: string) =>
  globSync(pattern, { cwd: root })
    .map((file) => readFileSync(`${root}/${file}`, "utf8"))
    .join("\n");
const ids = (text: string, pattern: RegExp) =>
  [...new Set([...text.matchAll(pattern)].map((match) => match[1]!))].sort();

test("every requirement has a test, and every test ID a requirement", () => {
  const required = ids(read("specs/*.md"), /\*\*([A-Z]{3}-\d+)\*\*/g);
  const tested = ids(
    read("test/**/*.{test,test-d}.ts") + read("test/scenarios/*.ts"),
    /\b((?:GRD|INT|LIF|MAT|SCR|TYP)-\d+)\b/g,
  );
  expect(required.length).toBeGreaterThan(50);
  expect(tested).toEqual(required);
});

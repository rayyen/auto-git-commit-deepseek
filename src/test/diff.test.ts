import * as assert from "assert";
import { DiffProcessor } from "../libs/diff";

const file = (path: string, content: string, quote = "") =>
  [
    `diff --git ${quote}a/${path}${quote} ${quote}b/${path}${quote}`,
    "index 1111111..2222222 100644",
    `--- ${quote}a/${path}${quote}`,
    `+++ ${quote}b/${path}${quote}`,
    "@@ -1 +1 @@",
    ` context ${content}`,
    `-old ${content}`,
    `+new ${content}`,
  ].join("\n");

const run = (diff: string, excludeFiles: string[], excludePatterns: RegExp[] = []) =>
  DiffProcessor.process(diff, { excludeFiles, excludePatterns, forceTruncat: true });

suite("DiffProcessor", () => {
  test("drops the whole excluded file and keeps the files around it", () => {
    const diff = [file("a.ts", "AAA"), file("img/b.svg", "BBB"), file("c.ts", "CCC")].join("\n");
    const result = run(diff, [".svg"]);
    assert.ok(!result.includes("BBB") && !result.includes("b.svg"));
    assert.ok(result.includes("+new AAA") && result.includes("-old CCC"));
    assert.ok(!result.includes("context"));
  });

  test("handles spaces, quoted paths and upper-case extensions", () => {
    assert.strictEqual(run(file("my icon.svg", "X"), [".svg"]), "");
    assert.strictEqual(run(file("\\345\\234\\226.svg", "X", '"'), [".svg"]), "");
    assert.strictEqual(run(file("Capture.SVG", "X"), [".svg"]), "");
  });

  test("supports file names and wildcards", () => {
    assert.strictEqual(run(file("package-lock.json", "X"), ["package-lock.json"]), "");
    assert.strictEqual(run(file("js/app.min.js", "X"), ["*.min.js"]), "");
    assert.strictEqual(run(file("dist/js/app.js", "X"), ["dist/*"]), "");
  });

  test("does not exclude partial matches or match on an empty pattern", () => {
    assert.ok(run(file("a.svg.ts", "X"), [".svg"]).includes("+new X"));
    assert.ok(run(file("asvg", "X"), [".svg"]).includes("+new X"));
    assert.ok(run(file("a.ts", "X"), ["", " "]).includes("+new X"));
  });

  test("uses the new path for renamed files", () => {
    const diff = "diff --git a/old.svg b/new.ts\n--- a/old.svg\n+++ b/new.ts\n@@ -1 +1 @@\n+KEEP";
    assert.ok(run(diff, [".svg"]).includes("+KEEP"));
  });

  test("still applies excludePatterns to each line", () => {
    const result = run(file("a.ts", "X"), [], [/old/]);
    assert.ok(!result.includes("-old X") && result.includes("+new X"));
  });
});

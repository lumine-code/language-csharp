const { describe, beforeEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("C# grammar selection", () => {
  beforeEach(async () => {
    await lumine.packages.activatePackage("language-csharp");
  });

  for (const fileName of ["Program.cs", "build.cake", "script.csx"]) {
    it(`uses the C# Tree-sitter grammar for ${fileName}`, () => {
      const grammar = lumine.grammars.selectGrammar(fileName, "");
      assert.equal(grammar.scopeName, "source.cs");
      assert.equal(grammar.type, "tree-sitter");
    });
  }
});

const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("C# upstream parser regressions", () => {
  let editor;

  beforeEach(async () => {
    await lumine.packages.activatePackage("language-csharp");
    editor = await lumine.workspace.open();
    editor.setGrammar(lumine.grammars.grammarForScopeName("source.cs"));
  });

  afterEach(() => editor?.destroy());

  it("parses a parenthesized identifier followed by logical AND without a cast", async () => {
    editor.setText("class C { void M(bool a, bool b) { var c = (a) && b; } }\n");
    assert.equal(await editor.whenGrammarSettled(), true);
    const root = editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent);
    assert.equal(root.hasError, false);
    assert.equal(root.descendantsOfType("cast_expression").length, 0);
    assert.equal(root.descendantsOfType("binary_expression").length, 1);
  });

  it("parses C# 14 extension declarations", async () => {
    editor.setText(
      "public static class E { extension(string text) { public int Count => text.Length; } }\n",
    );
    assert.equal(await editor.whenGrammarSettled(), true);
    const root = editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent);
    assert.equal(root.hasError, false);
    assert.equal(root.descendantsOfType("extension_declaration").length, 1);
  });

  it("parses a generic name before equality as the left operand", async () => {
    editor.setText("class C { void M() { var result = F<int> == null; } }\n");
    assert.equal(await editor.whenGrammarSettled(), true);
    const root = editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent);
    assert.equal(root.hasError, false);
    const [comparison] = root.descendantsOfType("binary_expression");
    assert.equal(comparison.childForFieldName("left").type, "generic_name");
    assert.equal(comparison.childForFieldName("right").type, "null_literal");
  });
});

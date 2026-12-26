const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("C# Tree-sitter annotation injections", () => {
  let editor;

  beforeEach(async () => {
    await lumine.packages.activatePackage("language-hyperlink");
    await lumine.packages.activatePackage("language-todo");
    await lumine.packages.activatePackage("language-csharp");
  });

  afterEach(async () => {
    editor?.destroy();
    editor = null;
    await lumine.packages.activatePackage("language-hyperlink");
    await lumine.packages.activatePackage("language-todo");
    await lumine.packages.activatePackage("language-csharp");
  });

  async function setUp(text) {
    editor = await lumine.workspace.open();
    editor.setText(text);
    assert.equal(lumine.grammars.assignLanguageMode(editor.getBuffer(), "source.cs"), true);
    assert.equal(await editor.whenGrammarSettled(), true);
  }

  function scopesAt(needle, occurrence = 0) {
    const text = editor.getText();
    let index = -1;
    for (let count = 0; count <= occurrence; count++) index = text.indexOf(needle, index + 1);
    assert.ok(index >= 0);
    return editor
      .scopeDescriptorForBufferPosition(editor.getBuffer().positionForCharacterIndex(index))
      .getScopesArray();
  }

  async function annotationGroups() {
    const groups = await editor.getGrammarQueryCaptureGroups("highlightsQuery");
    return groups.filter(({ grammar }) =>
      ["text.hyperlink", "text.todo"].includes(grammar.scopeName),
    );
  }

  async function expectAnnotations(scopeNames) {
    const groups = await annotationGroups();
    assert.deepEqual(groups.map(({ grammar }) => grammar.scopeName).sort(), [...scopeNames].sort());
    for (const { grammar, captures } of groups) {
      assert.equal(grammar, lumine.grammars.grammarForScopeName(grammar.scopeName));
      assert.ok(captures.length > 0);
    }
  }

  it("highlights annotations in line and block comments and links in ordinary strings", async () => {
    await setUp(
      [
        "// TODO https://example.com/line",
        "/* TODO finish this block",
        "   https://example.com/block */",
        'var url = "TODO https://example.com/string";',
      ].join("\n"),
    );

    await expectAnnotations([
      "text.hyperlink",
      "text.hyperlink",
      "text.hyperlink",
      "text.todo",
      "text.todo",
    ]);
    for (const occurrence of [0, 1]) {
      assert.ok(scopesAt("TODO", occurrence).includes("storage.type.class.todo"));
    }
    assert.ok(scopesAt("TODO", 0).includes("comment.line.cs"));
    assert.ok(scopesAt("TODO", 1).includes("comment.block.cs"));
    assert.ok(!scopesAt("TODO", 2).includes("storage.type.class.todo"));
    for (const url of [
      "https://example.com/line",
      "https://example.com/block",
      "https://example.com/string",
    ]) {
      assert.ok(scopesAt(url).includes("markup.underline.link.hyperlink"));
    }
    assert.ok(scopesAt("https://example.com/string").includes("string.quoted.double.cs"));
  });

  it("does not create annotation layers for content rejected by the target grammars", async () => {
    await setUp(
      [
        "// ordinary comment",
        "/* todo: lowercase; TODOS are ordinary prose */",
        "// nothttps://example.com and ftp://example.com",
        'var plain = "ordinary string";',
        'var todo = "TODO only in a string";',
      ].join("\n"),
    );

    await expectAnnotations([]);
    assert.ok(scopesAt("ordinary comment").includes("comment.line.cs"));
    assert.ok(scopesAt("ordinary string").includes("string.quoted.double.cs"));
    assert.ok(!scopesAt("TODO").includes("storage.type.class.todo"));
  });

  for (const [packageName, scopeName, token, tokenScope, remainingScope] of [
    ["language-todo", "text.todo", "TODO", "storage.type.class.todo", "text.hyperlink"],
    [
      "language-hyperlink",
      "text.hyperlink",
      "https://example.com/lifecycle",
      "markup.underline.link.hyperlink",
      "text.todo",
    ],
  ]) {
    it(`removes and restores annotations when ${packageName} is reactivated`, async () => {
      await setUp("// TODO https://example.com/lifecycle");
      await expectAnnotations(["text.todo", "text.hyperlink"]);

      await lumine.packages.deactivatePackage(packageName);
      assert.equal(lumine.grammars.grammarForScopeName(scopeName), undefined);
      assert.equal(await editor.whenGrammarSettled(), true);
      await expectAnnotations([remainingScope]);
      assert.ok(!scopesAt(token).includes(tokenScope));

      await lumine.packages.activatePackage(packageName);
      assert.equal(await editor.whenGrammarSettled(), true);
      await expectAnnotations(["text.todo", "text.hyperlink"]);
      assert.ok(scopesAt(token).includes(tokenScope));
    });
  }

  it("restores annotations without duplicates when C# is reactivated", async () => {
    await setUp("// TODO https://example.com/lifecycle");
    await expectAnnotations(["text.todo", "text.hyperlink"]);

    await lumine.packages.deactivatePackage("language-csharp");
    assert.equal(lumine.grammars.grammarForScopeName("source.cs"), undefined);
    assert.notEqual(editor.getGrammar().scopeName, "source.cs");
    await expectAnnotations([]);

    await lumine.packages.activatePackage("language-csharp");
    assert.equal(await editor.whenGrammarSettled(), true);
    assert.equal(editor.getGrammar(), lumine.grammars.grammarForScopeName("source.cs"));
    await expectAnnotations(["text.todo", "text.hyperlink"]);
    assert.ok(scopesAt("TODO").includes("storage.type.class.todo"));
    assert.ok(
      scopesAt("https://example.com/lifecycle").includes("markup.underline.link.hyperlink"),
    );
  });
});

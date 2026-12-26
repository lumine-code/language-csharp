const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

describe("WASM Tree-sitter C# grammar", () => {
  let editor;

  beforeEach(async () => {
    await lumine.packages.activatePackage("language-csharp");
  });

  afterEach(() => editor?.destroy());

  it("passes grammar tests", async () => {
    await runGrammarTests(path.join(__dirname, "../../spec/fixtures", "sample.cs"), /\/\//);
  });

  it("scopes raw interpolation delimiters from leaf nodes", async () => {
    editor = await lumine.workspace.open("interpolation.cs");
    const text = 'var value = $$"""before {{name}} after""";';
    editor.setText(text);
    await editor.languageMode.ready;

    const scopesAt = (needle, occurrence = 0) => {
      let index = -1;
      for (let count = 0; count <= occurrence; count++) index = text.indexOf(needle, index + 1);
      return editor
        .scopeDescriptorForBufferPosition(editor.getBuffer().positionForCharacterIndex(index))
        .getScopesArray();
    };

    assert.ok(scopesAt('"""', 0).includes("punctuation.definition.string.begin.cs"));
    assert.ok(scopesAt('"""', 1).includes("punctuation.definition.string.end.cs"));
    assert.ok(scopesAt("before").includes("string.quoted.triple.interpolated.cs"));
    assert.ok(scopesAt("name").includes("meta.embedded.line.cs"));
    assert.ok(scopesAt("{{").includes("punctuation.section.embedded.begin.cs"));
    assert.ok(scopesAt("}}").includes("punctuation.section.embedded.end.cs"));
  });

  it("preserves type and return-field scopes with field-rooted captures", async () => {
    editor = await lumine.workspace.open("types.cs");
    editor.setText("class Example { Generic<Type> Build() => value; }");
    await editor.languageMode.ready;

    assert.ok(
      editor
        .scopeDescriptorForBufferPosition([0, 16])
        .getScopesArray()
        .includes("support.storage.type.cs"),
    );
    assert.ok(
      editor
        .scopeDescriptorForBufferPosition([0, 24])
        .getScopesArray()
        .includes("support.storage.type.cs"),
    );
  });
});

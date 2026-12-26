const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("C# Tree-sitter preprocessor directives", () => {
  let editor;

  beforeEach(async () => {
    await lumine.packages.activatePackage("language-csharp");
  });

  afterEach(() => editor?.destroy());

  async function setUp(lines) {
    editor = await lumine.workspace.open("preprocessor.cs");
    editor.setText(`${lines.join("\n")}\n`);
    assert.equal(await editor.whenGrammarSettled(), true);
    assert.equal(editor.getGrammar().scopeName, "source.cs");
    const root = editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent);
    assert.equal(root?.hasError, false);
  }

  function scopesAt(row, text, offset = 0) {
    const column = editor.lineTextForBufferRow(row).indexOf(text);
    assert.notEqual(column, -1);
    return editor.scopeDescriptorForBufferPosition([row, column + offset]).getScopesArray();
  }

  function expectFold(row, endRow) {
    const range = editor.getFoldableRangeAtBufferRow(row);
    assert.notEqual(range, null);
    assert.deepEqual(range && [range.start.row, range.end.row], [row, endRow]);
  }

  it("scopes the complete shebang without treating the following code as a comment", async () => {
    await setUp(["#!/usr/bin/env dotnet", "Console.WriteLine(1);"]);

    assert.ok(scopesAt(0, "#!").includes("comment.line.shebang.cs"));
    assert.ok(scopesAt(0, "dotnet").includes("comment.line.shebang.cs"));
    assert.ok(!scopesAt(1, "Console").includes("comment.line.shebang.cs"));
  });

  it("scopes file-based app directive markers, names, separators and values", async () => {
    await setUp([
      "#:package Widget.Core@1.2.3",
      "#:property PublishAot=true",
      "Console.WriteLine(1);",
    ]);

    for (const [row, kind, name, separator, value] of [
      [0, "package", "Widget.Core", "@", "1.2.3"],
      [1, "property", "PublishAot", "=", "true"],
    ]) {
      assert.ok(scopesAt(row, "#:").includes("keyword.control.directive.file-based.cs"));
      assert.ok(scopesAt(row, kind).includes("keyword.control.directive.file-based.cs"));
      assert.ok(scopesAt(row, name).includes("variable.other.directive.cs"));
      assert.ok(scopesAt(row, separator).includes("punctuation.separator.directive.cs"));
      assert.ok(scopesAt(row, value).includes("string.unquoted.directive.cs"));
    }
    assert.ok(!scopesAt(2, "Console").includes("keyword.control.directive.file-based.cs"));
  });

  it("scopes every supported directive keyword without extending into its argument", async () => {
    const directives = [
      ["#define FEATURE", "#define", "definition"],
      ["#undef OLD_FEATURE", "#undef", "definition"],
      ['#line 42 "generated.cs"', "#line", "line"],
      ["#pragma warning disable 0168", "#pragma", "pragma"],
      ["#nullable enable", "#nullable", "nullable"],
      ["#region Features", "#region", "region"],
      ["#if FEATURE", "#if", "conditional"],
      ["class First {}"],
      ["#elif ALTERNATIVE", "#elif", "conditional"],
      ["class Second {}"],
      ["#else", "#else", "conditional"],
      ["class Other {}"],
      ["#endif", "#endif", "conditional"],
      ["#endregion", "#endregion", "region"],
      ["class After {}"],
    ];
    await setUp(directives.map(([line]) => line));

    for (const [row, [line, keyword, kind]] of directives.entries()) {
      if (!keyword) continue;
      const scope = `keyword.control.directive.${kind}.cs`;
      assert.ok(scopesAt(row, keyword).includes(scope));
      assert.ok(scopesAt(row, keyword, keyword.length - 1).includes(scope));
      if (line.length > keyword.length) {
        assert.ok(!scopesAt(row, keyword, keyword.length + 1).includes(scope));
      }
    }
  });

  it("accepts literal backslashes in a line directive file name", async () => {
    await setUp([String.raw`#line 42 "generated\folder\model.cs"`, "class Example {}"]);

    assert.ok(scopesAt(0, "#line").includes("keyword.control.directive.line.cs"));
    assert.ok(scopesAt(1, "Example").includes("entity.name.type.class.cs"));
  });

  it("keeps directive-like text in strings and comments out of directive scopes", async () => {
    await setUp([
      'var text = "#if #define #region #pragma #nullable";',
      "// #if #define #region #pragma #nullable",
    ]);

    for (const row of [0, 1]) {
      for (const [keyword, kind] of [
        ["#if", "conditional"],
        ["#define", "definition"],
        ["#region", "region"],
        ["#pragma", "pragma"],
        ["#nullable", "nullable"],
      ]) {
        assert.ok(!scopesAt(row, keyword).includes(`keyword.control.directive.${kind}.cs`));
      }
    }
  });

  it("matches nested regions and leaves their closing directives visible", async () => {
    await setUp([
      "#region Outer",
      "class Example {",
      "  #region Inner",
      "  int value;",
      "  #endregion",
      "}",
      "#endregion",
      "class Outside {}",
    ]);

    expectFold(0, 5);
    expectFold(2, 3);
    assert.equal(editor.getFoldableRangeAtBufferRow(4), null);
    assert.equal(editor.getFoldableRangeAtBufferRow(6), null);

    editor.foldBufferRow(2);
    assert.equal(editor.isFoldedAtBufferRow(2), true);
    assert.equal(editor.isFoldedAtBufferRow(4), false);
    editor.foldBufferRow(0);
    assert.equal(editor.lineTextForScreenRow(1), "#endregion");
  });

  it("folds each nested conditional branch up to the next directive at the same level", async () => {
    await setUp([
      "#if OUTER",
      "#if INNER",
      "class Inner {}",
      "#elif SECOND",
      "class Second {}",
      "#else",
      "class Fallback {}",
      "#endif",
      "#elif OUTER_SECOND",
      "class Other {}",
      "#else",
      "class Last {}",
      "#endif",
      "class Outside {}",
    ]);

    for (const [row, endRow] of [
      [0, 7],
      [1, 2],
      [3, 4],
      [5, 6],
      [8, 9],
      [10, 11],
    ]) {
      expectFold(row, endRow);
    }
    assert.equal(editor.getFoldableRangeAtBufferRow(7), null);
    assert.equal(editor.getFoldableRangeAtBufferRow(12), null);

    editor.foldBufferRow(1);
    assert.equal(editor.isFoldedAtBufferRow(1), true);
    assert.equal(editor.isFoldedAtBufferRow(3), false);
    editor.foldBufferRow(0);
    assert.equal(editor.lineTextForScreenRow(1), "#elif OUTER_SECOND");
  });

  it("keeps region and conditional boundaries paired when they are nested together", async () => {
    await setUp([
      "#region Outer",
      "#if FEATURE",
      "#region Inner",
      "class Example {}",
      "#endregion",
      "#else",
      "class Alternative {}",
      "#endif",
      "#endregion",
      "class Outside {}",
    ]);

    expectFold(0, 7);
    expectFold(1, 4);
    expectFold(2, 3);
    expectFold(5, 6);

    editor.foldBufferRow(1);
    assert.equal(editor.lineTextForScreenRow(2), "#else");
  });

  it("preserves folding of declaration lists, accessor lists, and nested blocks", async () => {
    await setUp([
      "class Example {",
      "  int Value {",
      "    get {",
      "      return 1;",
      "    }",
      "    set {",
      "      Consume(value);",
      "    }",
      "  }",
      "  void Consume(int value) {",
      "    if (value > 0) {",
      "      value--;",
      "    }",
      "  }",
      "}",
    ]);

    for (const [row, endRow] of [
      [0, 14],
      [1, 8],
      [2, 4],
      [5, 7],
      [9, 13],
      [10, 12],
    ]) {
      expectFold(row, endRow);
    }
  });
});

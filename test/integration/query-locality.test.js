const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { Point } = require("lumine");

describe("C# highlight query locality", () => {
  let editor;

  beforeEach(async () => {
    await lumine.packages.activatePackage("language-csharp");
    editor = await lumine.workspace.open();
    editor.setGrammar(lumine.grammars.grammarForScopeName("source.cs"));
  });

  afterEach(() => editor?.destroy());

  async function setUp(text) {
    editor.setText(text);
    assert.equal(await editor.whenGrammarSettled(), true);
  }

  function rootNode() {
    return editor.getSyntaxNodeAtBufferPosition([0, 0], (node) => !node.parent);
  }

  async function capturesForRows(startRow, endRow) {
    const query = await editor.getGrammar().getQuery("highlightsQuery");
    return query.captures(rootNode(), {
      startPosition: new Point(startRow, 0),
      endPosition: new Point(endRow, 0),
    });
  }

  it("keeps generic delimiters local inside 6000 type arguments", async () => {
    const query = fs.readFileSync(
      path.join(__dirname, "../..", "grammars", "csharp-highlights.scm"),
      "utf8",
    );
    assert.ok(!query.includes("((type_argument_list\n"));
    assert.ok(!query.includes("((type_parameter_list\n"));
    assert.doesNotMatch(query, /^\(type_parameter_list\b/m);
    assert.doesNotMatch(query, /^\(bracketed_parameter_list\b/m);
    assert.doesNotMatch(query, /\(_\s+type:\s*\(_\)/);
    assert.doesNotMatch(query, /\(_\s+returns:\s*\(_\)/);
    assert.ok(query.includes("(#is? test.field type)"));
    assert.ok(query.includes("(#is? test.field returns)"));

    await setUp("class Example { Generic<Type> field; }");
    assert.ok(
      editor
        .scopeDescriptorForBufferPosition([0, 23])
        .getScopesArray()
        .includes("punctuation.definition.parameters.begin.bracket.angle.cs"),
    );
    assert.ok(
      editor
        .scopeDescriptorForBufferPosition([0, 28])
        .getScopesArray()
        .includes("punctuation.definition.parameters.end.bracket.angle.cs"),
    );

    const lines = ["class Example {", "  Generic<"];
    for (let i = 0; i < 6000; i++) lines.push(`    Type${i}${i === 5999 ? "" : ","}`);
    lines.push("  > field;", "}");
    await setUp(lines.join("\r\n"));
    assert.equal(rootNode()?.hasError, false);
    assert.ok((await capturesForRows(2999, 3005)).length <= 96);

    const parameterLines = ["class Example<"];
    for (let i = 0; i < 6000; i++) {
      parameterLines.push(`  Type${i}${i === 5999 ? "" : ","}`);
    }
    parameterLines.push("> {}");
    await setUp(parameterLines.join("\r\n"));
    assert.equal(rootNode()?.hasError, false);
    assert.ok((await capturesForRows(2998, 3004)).length <= 96);
    assert.equal(
      (await capturesForRows(2998, 3004))
        .filter((capture) => capture.name === "support.storage.type.parameter.cs")
        .every(
          (capture) =>
            capture.node.startPosition.row >= 2998 && capture.node.startPosition.row < 3004,
        ),
      true,
    );

    const indexerLines = ["class Example {", "  int this["];
    for (let i = 0; i < 6000; i++) {
      indexerLines.push(`    int value${i}${i === 5999 ? "" : ","}`);
    }
    indexerLines.push("  ] => 0;", "}");
    await setUp(indexerLines.join("\r\n"));
    assert.equal(rootNode()?.hasError, false);
    assert.ok((await capturesForRows(2999, 3005)).length <= 112);
  });

  it("keeps interpolation captures local inside a 6000-row interpolated string", async () => {
    const query = fs.readFileSync(
      path.join(__dirname, "../..", "grammars", "csharp-highlights.scm"),
      "utf8",
    );
    assert.ok(!query.includes("(interpolated_string_expression (interpolation_quote)"));
    assert.doesNotMatch(query, /\(interpolated_string_expression\s+\(interpolation\)/);
    assert.ok(
      query.includes('(#is? test.typeAt "firstNamedChild.nextNamedSibling interpolation_quote")'),
    );

    const lines = ['var value = $$"""'];
    for (let i = 0; i < 6000; i++) lines.push(`line {{value_${i}}}`);
    lines.push('""";');
    await setUp(lines.join("\r\n"));

    assert.equal(rootNode()?.hasError, false);
    const captures = await capturesForRows(2998, 3004);
    assert.ok(captures.length <= 160);
    assert.equal(
      captures
        .filter((capture) => capture.name.startsWith("meta.embedded."))
        .every(
          (capture) =>
            capture.node.startPosition.row >= 2998 && capture.node.startPosition.row < 3004,
        ),
      true,
    );
  });
});

const { describe, beforeEach, afterEach, it } = require("node:test");
const assert = require("node:assert/strict");
describe("csharp conservative indentation", () => {
  let editor;
  beforeEach(async () => {
    editor = null;

    await lumine.packages.activatePackage("language-csharp");
  });
  afterEach(() => editor?.destroy());
  async function start(file, text) {
    if (!editor || !editor.getPath()?.endsWith(file)) {
      editor?.destroy();
      editor = await lumine.workspace.open(file);
    }
    editor.update({ autoIndent: true, tabLength: 2, softTabs: true });
    editor.setText(text);
    assert.equal(await editor.whenGrammarSettled(), true);
  }
  describe("cs", () => {
    it("indents Enter inside a block", async () => {
      await start("indentation.cs", "class Test {\n}");
      editor.setCursorBufferPosition([0, Infinity]);
      await editor.insertNewline();
      assert.equal(editor.lineTextForBufferRow(1), "  ");
    });
    it("dedents a typed closing brace", async () => {
      await start("indentation.cs", "class Test {\n  int value;\n  ");
      editor.setCursorBufferPosition([2, Infinity]);
      await editor.insertText("}", { autoIndent: true, autoDecreaseIndent: true });
      await editor.whenGrammarSettled();
      assert.equal(editor.lineTextForBufferRow(2), "}");
    });
    it("reindents a body and its closing delimiter once", async () => {
      await start("indentation.cs", "class Test {\nint value;\n}");
      await editor.autoIndentBufferRows(0, 2);
      assert.equal(editor.getText(), "class Test {\n  int value;\n}");
    });
    it("does not add indent after a complete one-line block or delimiters in a comment", async () => {
      for (const text of ["class Test { int value; }", "// { [ ("]) {
        await start("indentation.cs", text);
        editor.moveToEndOfLine();
        await editor.insertNewline();
        assert.equal(editor.lineTextForBufferRow(1), "");
      }
    });
    it("preserves multiline literal whitespace during reindent", async () => {
      const source = 'var value = @"first\n      { [ (\n  last";';
      await start("indentation.cs", source);
      await editor.autoIndentBufferRows(0, editor.getLastBufferRow());
      assert.equal(editor.getText(), source);
    });
    it("preserves multiline comment interiors during reindent", async () => {
      const source = "/* first\n      { [ (\n  last */";
      await start("indentation.cs", source);
      await editor.autoIndentBufferRows(0, editor.getLastBufferRow());
      assert.equal(editor.getText(), source);
    });
  });
});

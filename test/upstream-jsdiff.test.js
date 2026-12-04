// jsdiff's own test suite, ported to node:test for every function rapid-diff exports.
//
// Source: https://github.com/kpdecker/jsdiff tag v9.0.0 — test/diff/line.js and test/patch/create.js.
// jsdiff is BSD-3-Clause, Copyright (c) 2009-2015, Kevin Decker <kpdecker@gmail.com>
// (see THIRD-PARTY-NOTICES.md). Changes: chai `expect` -> node:assert (equal -> strictEqual,
// eql/deep.equal -> deepStrictEqual, to.throw(msg) -> assert.throws + message includes msg),
// mocha `done` -> node:test `(t, done)`, two describe-level assertion blocks in line.js wrapped in `it`.
//
// Ported: 76 cases (line.js 24/24, create.js 52/55).
// Skipped: 3 in create.js — 'should diff large content blocks' (only calls diffWords),
//   'should roughly be the inverse of parsePatch' and 'should round-trip a Git rename patch
//   through formatPatch and parsePatch' (need parsePatch). Not ported from other files, because
//   every case there needs an unexported function: test/patch/reverse.js (reversePatch),
//   apply.js (applyPatch), parse.js (parsePatch), line-endings.js (parsePatch, winToUnix),
//   test/index.js (checks exports rapid-diff does not have).
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { diffLines, diffTrimmedLines, createPatch, createTwoFilesPatch, FILE_HEADERS_ONLY, formatPatch, INCLUDE_HEADERS, OMIT_HEADERS, structuredPatch } from 'rapid-diff';

// jsdiff src/convert/xml.ts, used by the line tests to check output.
function convertChangesToXML(changes) {
  const ret = [];
  for (let i = 0; i < changes.length; i++) {
    const change = changes[i];
    if (change.added) {
      ret.push('<ins>');
    } else if (change.removed) {
      ret.push('<del>');
    }

    ret.push(escapeHTML(change.value));

    if (change.added) {
      ret.push('</ins>');
    } else if (change.removed) {
      ret.push('</del>');
    }
  }
  return ret.join('');
}

function escapeHTML(s) {
  let n = s;
  n = n.replace(/&/g, '&amp;');
  n = n.replace(/</g, '&lt;');
  n = n.replace(/>/g, '&gt;');
  n = n.replace(/"/g, '&quot;');

  return n;
}

describe('diff/line', function() {
  // Line Diff
  describe('#diffLines', function() {
    it('should diff lines', function() {
      const diffResult = diffLines(
        'line\nold value\nline',
        'line\nnew value\nline');
      assert.strictEqual(convertChangesToXML(diffResult), 'line\n<del>old value\n</del><ins>new value\n</ins>line');
    });
    it('should treat identical lines as equal', function() {
      const diffResult = diffLines(
        'line\nvalue\nline',
        'line\nvalue\nline');
      assert.strictEqual(convertChangesToXML(diffResult), 'line\nvalue\nline');
    });

    it('should handle leading and trailing whitespace', function() {
      const diffResult = diffLines(
        'line\nvalue \nline',
        'line\nvalue\nline');
      assert.strictEqual(convertChangesToXML(diffResult), 'line\n<del>value \n</del><ins>value\n</ins>line');
    });

    it('should handle windows line endings', function() {
      const diffResult = diffLines(
        'line\r\nold value \r\nline',
        'line\r\nnew value\r\nline');
      assert.strictEqual(convertChangesToXML(diffResult), 'line\r\n<del>old value \r\n</del><ins>new value\r\n</ins>line');
    });

    it('should handle empty lines', function() {
      const diffResult = diffLines(
        'line\n\nold value \n\nline',
        'line\n\nnew value\n\nline');
      assert.strictEqual(convertChangesToXML(diffResult), 'line\n\n<del>old value \n</del><ins>new value\n</ins>\nline');
    });

    it('should handle empty input', function() {
      const diffResult = diffLines(
        'line\n\nold value \n\nline',
        '');
      assert.strictEqual(convertChangesToXML(diffResult), '<del>line\n\nold value \n\nline</del>');
    });

    it('Should prefer to do deletions before insertions, like Unix diff does', function() {
      const diffResult = diffLines('a\nb\nc\nd\n', 'a\nc\nb\nd\n');

      // There are two possible diffs with equal edit distance here; either we
      // can delete the "b" and insert it again later, or we can insert a "c"
      // before the "b" and then delete the original "c" later.
      // For consistency with the convention of other diff tools, we want to
      // prefer the diff where we delete and then later insert over the one
      // where we insert and then later delete.
      assert.strictEqual(convertChangesToXML(diffResult), 'a\n<del>b\n</del>c\n<ins>b\n</ins>d\n');

      const diffResult2 = diffLines('a\nc\nb\nd\n', 'a\nb\nc\nd\n');
      assert.strictEqual(convertChangesToXML(diffResult2), 'a\n<del>c\n</del>b\n<ins>c\n</ins>d\n');
    });

    describe('given options.maxEditLength', function() {
      it('terminates early', function() {
        const diffResult = diffLines(
          'line\nold value\nline',
          'line\nnew value\nline', { maxEditLength: 1 });
        assert.strictEqual(diffResult, undefined);
      });
      it('terminates early - async', function(t, done) {
        function callback(diffResult) {
          assert.strictEqual(diffResult, undefined);
          done();
        }
        diffLines(
          'line\nold value\nline',
          'line\nnew value\nline', { callback, maxEditLength: 1 });
      });
    });

    describe('given options.maxEditLength === 0', function() {
      it('returns normally if the strings are identical', function() {
        const diffResult = diffLines(
          'foo\nbar\nbaz\nqux\n',
          'foo\nbar\nbaz\nqux\n',
          { maxEditLength: 0 }
        );
        assert.strictEqual(convertChangesToXML(diffResult), 'foo\nbar\nbaz\nqux\n');
      });

      it('terminates early if there is even a single change', function() {
        const diffResult = diffLines(
          'foo\nbar\nbaz\nqux\n',
          'fox\nbar\nbaz\nqux\n',
          { maxEditLength: 0 }
        );
        assert.strictEqual(diffResult, undefined);
      });
    });
  });

  describe('oneChangePerToken option', function() {
    it('emits one change per line', function() {
      const diffResult = diffLines(
        'foo\nbar\nbaz\nqux\n',
        'fox\nbar\nbaz\nqux\n',
        { oneChangePerToken: true }
      );
      assert.deepStrictEqual(diffResult, [
          {value: 'foo\n', count: 1, added: false, removed: true},
          {value: 'fox\n', count: 1, added: true, removed: false},
          {value: 'bar\n', count: 1, added: false, removed: false},
          {value: 'baz\n', count: 1, added: false, removed: false},
          {value: 'qux\n', count: 1, added: false, removed: false}
        ]);
    });
  });

  // Trimmed Line Diff
  describe('#TrimmedLineDiff', function() {
    it('should diff lines', function() {
      const diffResult = diffTrimmedLines(
        'line\nold value\nline',
        'line\nnew value\nline');
      assert.strictEqual(convertChangesToXML(diffResult), 'line\n<del>old value\n</del><ins>new value\n</ins>line');
    });
    it('should treat identical lines as equal', function() {
      const diffResult = diffTrimmedLines(
        'line\nvalue\nline',
        'line\nvalue\nline');
      assert.strictEqual(convertChangesToXML(diffResult), 'line\nvalue\nline');
    });

    it('should ignore leading and trailing whitespace', function() {
      const diffResult1 = diffTrimmedLines(
        'line\nvalue \nline',
        'line\nvalue\nline');
      assert.strictEqual(convertChangesToXML(diffResult1), 'line\nvalue\nline');

      const diffResult2 = diffTrimmedLines(
        'line\nvalue\nline',
        'line\nvalue \nline');
      assert.strictEqual(convertChangesToXML(diffResult2), 'line\nvalue \nline');

      const diffResult3 = diffTrimmedLines(
        'line\n value\nline',
        'line\nvalue\nline');
      assert.strictEqual(convertChangesToXML(diffResult3), 'line\nvalue\nline');

      const diffResult4 = diffTrimmedLines(
        'line\nvalue\nline',
        'line\n value\nline');
      assert.strictEqual(convertChangesToXML(diffResult4), 'line\n value\nline');
    });

    it('should not ignore the insertion or deletion of lines of whitespace at the end', function() {
      const finalChange = diffLines('foo\nbar\n', 'foo\nbar\n  \n  \n  \n', {ignoreWhitespace: true}).pop();
      assert.strictEqual(finalChange.count, 3);
      assert.strictEqual(finalChange.added, true);

      const finalChange2 = diffLines('foo\nbar\n\n', 'foo\nbar\n', {ignoreWhitespace: true}).pop();
      assert.strictEqual(finalChange2.removed, true);
    });

    it('should keep leading and trailing whitespace in the output', function() {
      function stringify(value) {
        return JSON.stringify(value, null, 2);
      }
      const diffResult = diffTrimmedLines(
      stringify([10, 20, 30]),
      stringify({ data: [10, 42, 30] }));
      assert.strictEqual(diffResult.filter(change => !change.removed).map(change => change.value).join(''), `{
  "data": [
    10,
    42,
    30
  ]
}`);
      assert.strictEqual(convertChangesToXML(diffResult), [
          '<del>[\n</del>',
          '<ins>{\n',
          '  "data": [\n</ins>',
          '    10,\n',
          '<del>  20,\n</del>',
          '<ins>    42,\n</ins>',
          '    30\n',
          '  ]\n',
          '<ins>}</ins>'
      ].join('').replace(/"/g, '&quot;'));
    });

    it('should not consider adding whitespace to an empty line an insertion', function() {
      const diffResult = diffTrimmedLines('foo\n\nbar', 'foo\n \nbar');
      assert.strictEqual(convertChangesToXML(diffResult), 'foo\n \nbar');
    });

    it('should handle windows line endings', function() {
      const diffResult = diffTrimmedLines(
        'line\r\nold value \r\nline',
        'line\r\nnew value\r\nline');
      assert.strictEqual(convertChangesToXML(diffResult), 'line\r\n<del>old value \r\n</del><ins>new value\r\n</ins>line');
    });

    it('should be compatible with newlineIsToken', function() {
      const diffResult = diffTrimmedLines(
        'line1\nline2\n   \nline4\n \n',
        'line1\nline2\n\n\nline4\n   \n',
        {newlineIsToken: true}
      );
      assert.strictEqual(convertChangesToXML(diffResult), 'line1\nline2\n<del>   </del>\n<ins>\n</ins>line4\n   \n');
    });

    it('supports async mode by passing a function as the options argument', function(t, done) {
      diffTrimmedLines(
        'line\r\nold value \r\nline',
        'line \r\nnew value\r\nline',
        function(diffResult) {
          assert.strictEqual(convertChangesToXML(diffResult), 'line \r\n<del>old value \r\n</del><ins>new value\r\n</ins>line');
          done();
        }
      );
    });
  });

  describe('#diffLinesNL', function() {
    it('#diffLinesNL', function() {
      assert.deepStrictEqual(diffLines('restaurant', 'restaurant\n', {newlineIsToken: true}), [
        {value: 'restaurant', count: 1, added: false, removed: false},
        {value: '\n', count: 1, added: true, removed: false}
      ]);
      assert.deepStrictEqual(diffLines('restaurant', 'restaurant\nhello', {newlineIsToken: true}), [
        {value: 'restaurant', count: 1, added: false, removed: false},
        {value: '\nhello', count: 2, added: true, removed: false}
      ]);
    });
  });

  describe('Strip trailing CR', function() {
    it('Strip trailing CR', function() {
      assert.deepStrictEqual(diffLines('line\nline', 'line\r\nline', {stripTrailingCr: true}), [
        {value: 'line\nline', count: 2, added: false, removed: false}
      ]);
    });
  });

  it('ignores absence of newline on the last line of file wrt equality when ignoreNewlineAtEof', function() {
    // Example taken directly from https://github.com/kpdecker/jsdiff/issues/324
    assert.deepStrictEqual(diffLines('a\nb\nc', 'a\nb'), [
        { count: 1, added: false, removed: false, value: 'a\n' },
        { count: 2, added: false, removed: true, value: 'b\nc' },
        { count: 1, added: true, removed: false, value: 'b' }
      ]);
    assert.deepStrictEqual(diffLines('a\nb\nc', 'a\nb', { ignoreNewlineAtEof: true }), [
        { count: 2, added: false, removed: false, value: 'a\nb' },
        { count: 1, added: false, removed: true, value: 'c' }
      ]);
    assert.deepStrictEqual(diffLines('a\nb', 'a\nb\nc', { ignoreNewlineAtEof: true }), [
        { count: 2, added: false, removed: false, value: 'a\nb\n' },
        { count: 1, added: true, removed: false, value: 'c' }
      ]);
  });
});

describe('patch/create', function() {
  describe('#createPatch', function() {
    it('should handle files with the last line changed', function() {
      assert.strictEqual(createPatch('test', 'line2\nline3\nline5\n', 'line2\nline3\nline4\nline5\n', 'header1', 'header2'), 'Index: test\n'
        + '===================================================================\n'
        + '--- test\theader1\n'
        + '+++ test\theader2\n'
        + '@@ -1,3 +1,4 @@\n'
        + ' line2\n'
        + ' line3\n'
        + '+line4\n'
        + ' line5\n');

      assert.strictEqual(createPatch('test', 'line2\nline3\nline4\n', 'line2\nline3\nline4\nline5\n', 'header1', 'header2'), 'Index: test\n'
        + '===================================================================\n'
        + '--- test\theader1\n'
        + '+++ test\theader2\n'
        + '@@ -1,3 +1,4 @@\n'
        + ' line2\n'
        + ' line3\n'
        + ' line4\n'
        + '+line5\n');

      assert.strictEqual(createPatch('test', 'line1\nline2\nline3\nline4\n', 'line1\nline2\nline3\nline44\n', 'header1', 'header2'), 'Index: test\n'
        + '===================================================================\n'
        + '--- test\theader1\n'
        + '+++ test\theader2\n'
        + '@@ -1,4 +1,4 @@\n'
        + ' line1\n'
        + ' line2\n'
        + ' line3\n'
        + '-line4\n'
        + '+line44\n');

      assert.strictEqual(createPatch('test', 'line1\nline2\nline3\nline4\n', 'line1\nline2\nline3\nline44\nline5\n', 'header1', 'header2'), 'Index: test\n'
        + '===================================================================\n'
        + '--- test\theader1\n'
        + '+++ test\theader2\n'
        + '@@ -1,4 +1,5 @@\n'
        + ' line1\n'
        + ' line2\n'
        + ' line3\n'
        + '-line4\n'
        + '+line44\n'
        + '+line5\n');
    });

    it('should output "no newline" at end of file message on new missing nl', function() {
      assert.strictEqual(createPatch('test', 'line1\nline2\nline3\nline4\n', 'line1\nline2\nline3\nline4', 'header1', 'header2'), 'Index: test\n'
        + '===================================================================\n'
        + '--- test\theader1\n'
        + '+++ test\theader2\n'
        + '@@ -1,4 +1,4 @@\n'
        + ' line1\n'
        + ' line2\n'
        + ' line3\n'
        + '-line4\n'
        + '+line4\n'
        + '\\ No newline at end of file\n');
    });

    it('should output "no newline" at end of file message on old missing nl', function() {
      assert.strictEqual(createPatch('test', 'line1\nline2\nline3\nline4', 'line1\nline2\nline3\nline4\n', 'header1', 'header2'), 'Index: test\n'
        + '===================================================================\n'
        + '--- test\theader1\n'
        + '+++ test\theader2\n'
        + '@@ -1,4 +1,4 @@\n'
        + ' line1\n'
        + ' line2\n'
        + ' line3\n'
        + '-line4\n'
        + '\\ No newline at end of file\n'
        + '+line4\n');
    });

    it('should output "no newline" at end of file message on both missing nl', function() {
      assert.strictEqual(createPatch('test', 'line1\nline2\nline3\nline4', 'line1\nline2\nline3\nline44', 'header1', 'header2'), 'Index: test\n'
        + '===================================================================\n'
        + '--- test\theader1\n'
        + '+++ test\theader2\n'
        + '@@ -1,4 +1,4 @@\n'
        + ' line1\n'
        + ' line2\n'
        + ' line3\n'
        + '-line4\n'
        + '\\ No newline at end of file\n'
        + '+line44\n'
        + '\\ No newline at end of file\n');
    });

    it('should get the "No newline" position right in the case from https://github.com/kpdecker/jsdiff/issues/531', function() {
      const oldContent = '1st line.\n2nd line.\n3rd line.';
      const newContent = 'Z11 thing.\nA New thing.\n2nd line.\nNEW LINE.\n3rd line.\n\nSOMETHING ELSE.';

      const diff = createPatch(
        'a.txt',
        oldContent,
        newContent,
        undefined,
        undefined,
        { context: 3 }
      );

      assert.strictEqual(diff, 'Index: a.txt\n'
        + '===================================================================\n'
        + '--- a.txt\n'
        + '+++ a.txt\n'
        + '@@ -1,3 +1,7 @@\n'
        + '-1st line.\n'
        + '+Z11 thing.\n'
        + '+A New thing.\n'
        + ' 2nd line.\n'
        + '-3rd line.\n'
        + '\\ No newline at end of file\n'
        + '+NEW LINE.\n'
        + '+3rd line.\n'
        + '+\n'
        + '+SOMETHING ELSE.\n'
        + '\\ No newline at end of file\n');
    });

    it('should output "no newline" at end of file message on context missing nl', function() {
      assert.strictEqual(createPatch('test', 'line11\nline2\nline3\nline4', 'line1\nline2\nline3\nline4', 'header1', 'header2'), 'Index: test\n'
        + '===================================================================\n'
        + '--- test\theader1\n'
        + '+++ test\theader2\n'
        + '@@ -1,4 +1,4 @@\n'
        + '-line11\n'
        + '+line1\n'
        + ' line2\n'
        + ' line3\n'
        + ' line4\n'
        + '\\ No newline at end of file\n');
    });

    it('should output no "no newline" at end of file message on empty file', function() {
      assert.strictEqual(createPatch('test', '', 'line1\nline2\nline3\nline4', 'header1', 'header2'), 'Index: test\n'
        + '===================================================================\n'
        + '--- test\theader1\n'
        + '+++ test\theader2\n'
        + '@@ -0,0 +1,4 @@\n'
        + '+line1\n'
        + '+line2\n'
        + '+line3\n'
        + '+line4\n'
        + '\\ No newline at end of file\n');

      assert.strictEqual(createPatch('test', 'line1\nline2\nline3\nline4', '', 'header1', 'header2'), 'Index: test\n'
        + '===================================================================\n'
        + '--- test\theader1\n'
        + '+++ test\theader2\n'
        + '@@ -1,4 +0,0 @@\n'
        + '-line1\n'
        + '-line2\n'
        + '-line3\n'
        + '-line4\n'
        + '\\ No newline at end of file\n');
    });

    it('should not output no newline at end of file message when eof outside hunk', function() {
      assert.strictEqual(createPatch('test', 'line11\nline2\nline3\nline4\nline4\nline4\nline4', 'line1\nline2\nline3\nline4\nline4\nline4\nline4', 'header1', 'header2'), 'Index: test\n'
        + '===================================================================\n'
        + '--- test\theader1\n'
        + '+++ test\theader2\n'
        + '@@ -1,5 +1,5 @@\n'
        + '-line11\n'
        + '+line1\n'
        + ' line2\n'
        + ' line3\n'
        + ' line4\n'
        + ' line4\n');
    });

    // Create patch
    const oldFile =
      'value\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'remove value\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'remove value\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'value\n'
      + 'context\n'
      + 'context';
    const newFile =
      'new value\n'
      + 'new value 2\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'add value\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'context\n'
      + 'new value\n'
      + 'new value 2\n'
      + 'context\n'
      + 'context';

    it('should generate a patch with default context size', function() {
      const expectedResult =
        'Index: testFileName\n'
        + '===================================================================\n'
        + '--- testFileName\tOld Header\n'
        + '+++ testFileName\tNew Header\n'
        + '@@ -1,5 +1,6 @@\n'
        + '-value\n'
        + '+new value\n'
        + '+new value 2\n'
        + ' context\n'
        + ' context\n'
        + ' context\n'
        + ' context\n'
        + '@@ -7,9 +8,8 @@\n'
        + ' context\n'
        + ' context\n'
        + ' context\n'
        + ' context\n'
        + '-remove value\n'
        + ' context\n'
        + ' context\n'
        + ' context\n'
        + ' context\n'
        + '@@ -17,20 +17,21 @@\n'
        + ' context\n'
        + ' context\n'
        + ' context\n'
        + ' context\n'
        + '-remove value\n'
        + ' context\n'
        + ' context\n'
        + ' context\n'
        + ' context\n'
        + ' context\n'
        + ' context\n'
        + ' context\n'
        + ' context\n'
        + '+add value\n'
        + ' context\n'
        + ' context\n'
        + ' context\n'
        + ' context\n'
        + '-value\n'
        + '+new value\n'
        + '+new value 2\n'
        + ' context\n'
        + ' context\n'
        + '\\ No newline at end of file\n';

      const diffResult = createPatch('testFileName', oldFile, newFile, 'Old Header', 'New Header');
      assert.strictEqual(diffResult, expectedResult);
    });

    it('should generate a patch with context size 0', function() {
      const expectedResult =
        'Index: testFileName\n'
        + '===================================================================\n'
        + '--- testFileName\tOld Header\n'
        + '+++ testFileName\tNew Header\n'
        + '@@ -1,1 +1,2 @@\n'
        + '-value\n'
        + '+new value\n'
        + '+new value 2\n'
        + '@@ -11,1 +11,0 @@\n'
        + '-remove value\n'
        + '@@ -21,1 +20,0 @@\n'
        + '-remove value\n'
        + '@@ -29,0 +29,1 @@\n'
        + '+add value\n'
        + '@@ -34,1 +34,2 @@\n'
        + '-value\n'
        + '+new value\n'
        + '+new value 2\n';
        const diffResult = createPatch('testFileName', oldFile, newFile, 'Old Header', 'New Header', { context: 0 });
        assert.strictEqual(diffResult, expectedResult);
    });

    it('should generate a patch with context size 2', function() {
      const expectedResult =
        'Index: testFileName\n'
        + '===================================================================\n'
        + '--- testFileName\tOld Header\n'
        + '+++ testFileName\tNew Header\n'
        + '@@ -1,3 +1,4 @@\n'
        + '-value\n'
        + '+new value\n'
        + '+new value 2\n'
        + ' context\n'
        + ' context\n'
        + '@@ -9,5 +10,4 @@\n'
        + ' context\n'
        + ' context\n'
        + '-remove value\n'
        + ' context\n'
        + ' context\n'
        + '@@ -19,5 +19,4 @@\n'
        + ' context\n'
        + ' context\n'
        + '-remove value\n'
        + ' context\n'
        + ' context\n'
        + '@@ -28,9 +27,11 @@\n'
        + ' context\n'
        + ' context\n'
        + '+add value\n'
        + ' context\n'
        + ' context\n'
        + ' context\n'
        + ' context\n'
        + '-value\n'
        + '+new value\n'
        + '+new value 2\n'
        + ' context\n'
        + ' context\n'
        + '\\ No newline at end of file\n';
      const diffResult = createPatch('testFileName', oldFile, newFile, 'Old Header', 'New Header', { context: 2 });
      assert.strictEqual(diffResult, expectedResult);
    });

    describe('headers handling', function() {
      it('should output headers only for identical files', function() {
        const expectedResult =
          'Index: testFileName\n'
          + '===================================================================\n'
          + '--- testFileName\tOld Header\n'
          + '+++ testFileName\tNew Header\n';
        const diffResult = createPatch('testFileName', oldFile, oldFile, 'Old Header', 'New Header');
        assert.strictEqual(diffResult, expectedResult);
      });

      it('should omit headers if undefined', function() {
        const expectedResult =
          'Index: testFileName\n'
          + '===================================================================\n'
          + '--- testFileName\n'
          + '+++ testFileName\n';
        const diffResult = createPatch('testFileName', oldFile, oldFile);
        assert.strictEqual(diffResult, expectedResult);
      });

      it('should safely handle empty inputs', function() {
        const expectedResult =
          'Index: testFileName\n'
          + '===================================================================\n'
          + '--- testFileName\n'
          + '+++ testFileName\n';
        const diffResult = createPatch('testFileName', '', '');
        assert.strictEqual(diffResult, expectedResult);
      });

      it('should omit index with multiple file names', function() {
        const expectedResult =
          '===================================================================\n'
          + '--- foo\n'
          + '+++ bar\n';
        const diffResult = createTwoFilesPatch('foo', 'bar', '', '');
        assert.strictEqual(diffResult, expectedResult);
      });

      it('should handle INCLUDE_HEADERS the same as not specifying options regarding headers', function() {
        const expectedResult =
          'Index: testFileName\n'
          + '===================================================================\n'
          + '--- testFileName\n'
          + '+++ testFileName\n'
          + '@@ -1,1 +1,1 @@\n'
          + '-foo\n'
          + '+bar\n';
        const diffResult1 = createTwoFilesPatch('testFileName', 'testFileName', 'foo\n', 'bar\n');
        const diffResult2 = createTwoFilesPatch('testFileName', 'testFileName', 'foo\n', 'bar\n', undefined, undefined, {});
        const diffResult3 = createTwoFilesPatch('testFileName', 'testFileName', 'foo\n', 'bar\n', undefined, undefined, { headerOptions: INCLUDE_HEADERS });
        assert.strictEqual(diffResult1, expectedResult);
        assert.strictEqual(diffResult2, expectedResult);
        assert.strictEqual(diffResult3, expectedResult);
      });

      it('should respect FILE_HEADERS_ONLY', function() {
        const expectedResult =
          '--- testFileName\n'
            + '+++ testFileName\n'
            + '@@ -1,1 +1,1 @@\n'
            + '-foo\n'
            + '+bar\n';
        const diffResult = createTwoFilesPatch('testFileName', 'testFileName', 'foo\n', 'bar\n', undefined, undefined, {headerOptions: FILE_HEADERS_ONLY});
        assert.strictEqual(diffResult, expectedResult);
      });

      it('should respect OMIT_HEADERS', function() {
        const expectedResult =
          '@@ -1,1 +1,1 @@\n'
            + '-foo\n'
            + '+bar\n';
        const diffResult = createTwoFilesPatch('testFileName', 'testFileName', 'foo\n', 'bar\n', undefined, undefined, {headerOptions: OMIT_HEADERS});
        assert.strictEqual(diffResult, expectedResult);
      });
    });

    it('should respect maxEditLength', function() {
      assert.strictEqual(createPatch('test', 'line1\nline2\nline3\n', 'lineX\nlineY\nlineZ\nline42\n', 'header1', 'header2', {maxEditLength: 1}), undefined);
    });

    it('should not crash when encountering an enormous hunk', function() {
      // Regression test; we used to crash here due to lines like
      //   ret.push.apply(ret, hunk.lines);
      // and
      //   curRange.push(... contextLines(lines.slice(0, contextSize)));
      // in the patch creation code that fail in practice due to JS implementations having a
      // maximum argument count.
      assert.strictEqual(createTwoFilesPatch('foo', 'bar', '', 'foo\n'.repeat(1000000)), '===================================================================\n'
        + '--- foo\n'
        + '+++ bar\n'
        + '@@ -0,0 +1,1000000 @@\n'
        + '+foo\n'.repeat(1000000));
    });

    describe('ignoreWhitespace', function() {
      it('ignoreWhitespace: false', function() {
        const expectedResult =
          'Index: testFileName\n'
          + '===================================================================\n'
          + '--- testFileName\n'
          + '+++ testFileName\n'
          + '@@ -1,2 +1,2 @@\n'
          + '-line   \n'
          + '- line\n'
          + '\\ No newline at end of file\n'
          + '+line\n'
          + '+line\n'
          + '\\ No newline at end of file\n';

        const diffResult = createPatch('testFileName', 'line   \n line', 'line\nline', undefined, undefined, {ignoreWhitespace: false});
        assert.strictEqual(diffResult, expectedResult);
      });

      it('ignoreWhitespace: true', function() {
        const expectedResult =
          'Index: testFileName\n'
          + '===================================================================\n'
          + '--- testFileName\n'
          + '+++ testFileName\n';

        const diffResult = createPatch('testFileName', 'line   \n line', 'line\nline', undefined, undefined, {ignoreWhitespace: true});
        assert.strictEqual(diffResult, expectedResult);
      });
    });

    describe('newlineIsToken', function() {
      // See https://github.com/kpdecker/jsdiff/pull/345#issuecomment-2255886105
      it("isn't allowed any more, since the patches produced were nonsense", function() {
        assert.throws(() => {
          createPatch('testFileName', 'line\nline', 'line\r\nline', undefined, undefined, {newlineIsToken: true});
        }, (err) => err.message.includes('newlineIsToken may not be used with patch-generation functions, only with diffing functions'));
      });
    });

    it('takes an optional callback option', function(t, done) {
      createPatch(
        'test',
        'foo\nbar\nbaz\n', 'foo\nbarcelona\nbaz\n',
        'header1', 'header2',
        {callback: (res) => {
          assert.deepStrictEqual(res, 'Index: test\n'
            + '===================================================================\n'
            + '--- test\theader1\n'
            + '+++ test\theader2\n'
            + '@@ -1,3 +1,3 @@\n'
            + ' foo\n'
            + '-bar\n'
            + '+barcelona\n'
            + ' baz\n');
          done();
        }}
      );
    });

    it('lets you provide a callback by passing a function as the `options` parameter', function(t, done) {
      createPatch(
        'test',
        'foo\nbar\nbaz\n', 'foo\nbarcelona\nbaz\n',
        'header1', 'header2',
        res => {
          assert.deepStrictEqual(res, 'Index: test\n'
            + '===================================================================\n'
            + '--- test\theader1\n'
            + '+++ test\theader2\n'
            + '@@ -1,3 +1,3 @@\n'
            + ' foo\n'
            + '-bar\n'
            + '+barcelona\n'
            + ' baz\n');
          done();
        }
      );
    });

    it('still supports early termination when in async mode', function(t, done) {
      createPatch(
        'test',
        'foo\nbar\nbaz\n', 'food\nbarcelona\nbaz\n',
        'header1', 'header2',
        {
          maxEditLength: 1,
          callback: (res) => {
            assert.deepStrictEqual(res, undefined);
            done();
          }
        }
      );
    });
  });

  describe('stripTrailingCr', function() {
    it('stripTrailingCr: false', function() {
      const expectedResult =
      '===================================================================\n'
      + '--- foo\n'
      + '+++ bar\n'
      + '@@ -1,2 +1,2 @@\n'
      + '-line\n'
      + '+line\r\n'
      + ' line\n'
      + '\\ No newline at end of file\n';
      assert.strictEqual(createTwoFilesPatch(
        'foo',
        'bar',
        'line\nline',
        'line\r\nline',
        undefined,
        undefined,
        {stripTrailingCr: false}
      ), expectedResult);
    });

    it('stripTrailingCr: true', function() {
      const expectedResult =
        '===================================================================\n'
        + '--- foo\n'
        + '+++ bar\n';
      assert.strictEqual(createTwoFilesPatch(
        'foo',
        'bar',
        'line\nline',
        'line\r\nline',
        undefined,
        undefined,
        {stripTrailingCr: true}
      ), expectedResult);
    });
  });

  describe('#structuredPatch', function() {
    it('should handle files with the last line changed', function() {
      const res = structuredPatch(
        'oldfile', 'newfile',
        'line2\nline3\nline4\n', 'line2\nline3\nline5',
        'header1', 'header2'
      );
      assert.deepStrictEqual(res, {
        oldFileName: 'oldfile', newFileName: 'newfile',
        oldHeader: 'header1', newHeader: 'header2',
        hunks: [{
          oldStart: 1, oldLines: 3, newStart: 1, newLines: 3,
          lines: [' line2', ' line3', '-line4', '+line5', '\\ No newline at end of file']
        }]
      });
    });

    it('takes an optional callback option', function(t, done) {
      structuredPatch(
        'oldfile', 'newfile',
        'foo\nbar\nbaz\n', 'foo\nbarcelona\nbaz\n',
        'header1', 'header2',
        {callback: (res) => {
          assert.deepStrictEqual(res, {
            oldFileName: 'oldfile', newFileName: 'newfile',
            oldHeader: 'header1', newHeader: 'header2',
            hunks: [{
              oldStart: 1, oldLines: 3, newStart: 1, newLines: 3,
              lines: [' foo', '-bar', '+barcelona', ' baz']
            }]
          });
          done();
        }}
      );
    });

    it('lets you provide a callback by passing a function as the `options` parameter', function(t, done) {
      structuredPatch(
        'oldfile', 'newfile',
        'foo\nbar\nbaz\n', 'foo\nbarcelona\nbaz\n',
        'header1', 'header2',
        res => {
          assert.deepStrictEqual(res, {
            oldFileName: 'oldfile', newFileName: 'newfile',
            oldHeader: 'header1', newHeader: 'header2',
            hunks: [{
              oldStart: 1, oldLines: 3, newStart: 1, newLines: 3,
              lines: [' foo', '-bar', '+barcelona', ' baz']
            }]
          });
          done();
        }
      );
    });

    it('sets oldHeader and newHeader to undefined if they are not provided', function() {
      const res = structuredPatch(
        'oldfile', 'newfile',
        'line2\nline3\nline4\n', 'line2\nline3\nline5'
      );
      assert.deepStrictEqual(res, {
        oldFileName: 'oldfile', newFileName: 'newfile',
        oldHeader: undefined, newHeader: undefined,
        hunks: [{
          oldStart: 1, oldLines: 3, newStart: 1, newLines: 3,
          lines: [' line2', ' line3', '-line4', '+line5', '\\ No newline at end of file']
        }]
      });
    });

    describe('given options.maxEditLength', function() {
      const options = { maxEditLength: 1 };

      it('terminates early', function() {
        const res = structuredPatch(
          'oldfile', 'newfile',
          'line2\nline3\nline4\n', 'line2\nline3\nline5',
          'header1', 'header2', options
        );
        assert.strictEqual(res, undefined);
      });
    });
  });

  describe('#formatPatch', function() {
    it('should generate a patch string from an input diff', function() {
      const res = formatPatch(structuredPatch(
        'oldfile', 'newfile',
        'line2\nline3\nline4\n', 'line2\nline3\nline5',
        'header1', 'header2'
      ));
      assert.strictEqual(res, createTwoFilesPatch(
        'oldfile', 'newfile',
        'line2\nline3\nline4\n', 'line2\nline3\nline5',
        'header1', 'header2'
      ));
    });
    it('supports serializing an array of structured patch objects into a single patch file in unified diff format', function() {
      const patch = [
        {
          oldFileName: 'foo',
          oldHeader: '2023-12-29 15:48:17.976616966 +0000',
          newFileName: 'bar',
          newHeader: '2023-12-29 15:48:21.400516845 +0000',
          hunks: [
            {
              oldStart: 1,
              oldLines: 1,
              newStart: 1,
              newLines: 1,
              lines: [
                '-xxx',
                '+yyy'
              ]
            }
          ]
        },
        {
          oldFileName: 'baz',
          oldHeader: '2023-12-29 15:48:29.376283616 +0000',
          newFileName: 'qux',
          newHeader: '2023-12-29 15:48:32.908180343 +0000',
          hunks: [
            {
              oldStart: 1,
              oldLines: 1,
              newStart: 1,
              newLines: 1,
              lines: [
                '-aaa',
                '+bbb'
              ]
            }
          ]
        }
      ];
      assert.strictEqual(formatPatch(patch), '===================================================================\n' +
        '--- foo\t2023-12-29 15:48:17.976616966 +0000\n' +
        '+++ bar\t2023-12-29 15:48:21.400516845 +0000\n' +
        '@@ -1,1 +1,1 @@\n' +
        '-xxx\n' +
        '+yyy\n' +
        '\n' +
        '===================================================================\n' +
        '--- baz\t2023-12-29 15:48:29.376283616 +0000\n' +
        '+++ qux\t2023-12-29 15:48:32.908180343 +0000\n' +
        '@@ -1,1 +1,1 @@\n' +
        '-aaa\n' +
        '+bbb\n');
    });

    describe('with headerOptions parameter', function() {
      const patch = {
        oldFileName: 'oldfile',
        oldHeader: 'old-timestamp',
        newFileName: 'newfile',
        newHeader: 'new-timestamp',
        hunks: [
          {
            oldStart: 1,
            oldLines: 1,
            newStart: 1,
            newLines: 1,
            lines: [
              '-old line',
              '+new line'
            ]
          }
        ]
      };

      const patchArray = [
        {
          oldFileName: 'file1',
          oldHeader: 'timestamp1',
          newFileName: 'file1',
          newHeader: 'timestamp2',
          hunks: [
            {
              oldStart: 1,
              oldLines: 1,
              newStart: 1,
              newLines: 1,
              lines: ['-a', '+b']
            }
          ]
        },
        {
          oldFileName: 'file2',
          oldHeader: 'timestamp3',
          newFileName: 'file2',
          newHeader: 'timestamp4',
          hunks: [
            {
              oldStart: 1,
              oldLines: 1,
              newStart: 1,
              newLines: 1,
              lines: ['-x', '+y']
            }
          ]
        }
      ];

      it('should include all headers with INCLUDE_HEADERS', function() {
        const result = formatPatch(patch, INCLUDE_HEADERS);
        const expected =
          '===================================================================\n' +
          '--- oldfile\told-timestamp\n' +
          '+++ newfile\tnew-timestamp\n' +
          '@@ -1,1 +1,1 @@\n' +
          '-old line\n' +
          '+new line\n';
        assert.strictEqual(result, expected);
      });

      it('should include only file headers with FILE_HEADERS_ONLY', function() {
        const result = formatPatch(patch, FILE_HEADERS_ONLY);
        const expected =
          '--- oldfile\told-timestamp\n' +
          '+++ newfile\tnew-timestamp\n' +
          '@@ -1,1 +1,1 @@\n' +
          '-old line\n' +
          '+new line\n';
        assert.strictEqual(result, expected);
      });

      it('should omit all headers with OMIT_HEADERS', function() {
        const result = formatPatch(patch, OMIT_HEADERS);
        const expected =
          '@@ -1,1 +1,1 @@\n' +
          '-old line\n' +
          '+new line\n';
        assert.strictEqual(result, expected);
      });

      it('should work with array of patches and INCLUDE_HEADERS', function() {
        const result = formatPatch(patchArray, INCLUDE_HEADERS);
        const expected =
          'Index: file1\n' +
          '===================================================================\n' +
          '--- file1\ttimestamp1\n' +
          '+++ file1\ttimestamp2\n' +
          '@@ -1,1 +1,1 @@\n' +
          '-a\n' +
          '+b\n' +
          '\n' +
          'Index: file2\n' +
          '===================================================================\n' +
          '--- file2\ttimestamp3\n' +
          '+++ file2\ttimestamp4\n' +
          '@@ -1,1 +1,1 @@\n' +
          '-x\n' +
          '+y\n';
        assert.strictEqual(result, expected);
      });

      it('should work with array of patches and FILE_HEADERS_ONLY', function() {
        const result = formatPatch(patchArray, FILE_HEADERS_ONLY);
        const expected =
          '--- file1\ttimestamp1\n' +
          '+++ file1\ttimestamp2\n' +
          '@@ -1,1 +1,1 @@\n' +
          '-a\n' +
          '+b\n' +
          '\n' +
          '--- file2\ttimestamp3\n' +
          '+++ file2\ttimestamp4\n' +
          '@@ -1,1 +1,1 @@\n' +
          '-x\n' +
          '+y\n';
        assert.strictEqual(result, expected);
      });

      it('should throw an error when given an array of patches and OMIT_HEADERS', function() {
        // eslint-disable-next-line dot-notation
        assert.throws(() => formatPatch(patchArray, OMIT_HEADERS));
      });

      it('should silently skip headers when filenames are undefined', function() {
        const patchWithNoFilenames = {
          oldFileName: undefined,
          newFileName: undefined,
          oldHeader: undefined,
          newHeader: undefined,
          hunks: [{
            oldStart: 1, oldLines: 1,
            newStart: 1, newLines: 1,
            lines: ['-old', '+new']
          }]
        };
        // All header options should silently skip headers when filenames
        // are undefined, rather than emitting "--- undefined" etc.
        const expectedOutput =
          '@@ -1,1 +1,1 @@\n' +
          '-old\n' +
          '+new\n';
        const expectedWithUnderline =
          '===================================================================\n' +
          '@@ -1,1 +1,1 @@\n' +
          '-old\n' +
          '+new\n';
        assert.strictEqual(formatPatch(patchWithNoFilenames, OMIT_HEADERS), expectedOutput);
        assert.strictEqual(formatPatch(patchWithNoFilenames, FILE_HEADERS_ONLY), expectedOutput);
        assert.strictEqual(formatPatch(patchWithNoFilenames, INCLUDE_HEADERS), expectedWithUnderline);
        assert.strictEqual(formatPatch(patchWithNoFilenames), expectedWithUnderline);
      });

      it('should emit diff --git header for patches with isGit flag', function() {
        const patch = {
          oldFileName: 'a/file.txt',
          newFileName: 'b/file.txt',
          oldHeader: '',
          newHeader: '',
          isGit: true,
          hunks: [{
            oldStart: 1, oldLines: 1,
            newStart: 1, newLines: 1,
            lines: ['-old', '+new']
          }]
        };
        assert.strictEqual(formatPatch(patch), 'diff --git a/file.txt b/file.txt\n' +
          '--- a/file.txt\n' +
          '+++ b/file.txt\n' +
          '@@ -1,1 +1,1 @@\n' +
          '-old\n' +
          '+new\n');
      });

      it('should throw if oldFileName is missing or empty for a Git patch', function() {
        const patch = {
          newFileName: 'b/file.txt',
          oldHeader: '',
          newHeader: '',
          isGit: true,
          hunks: [{
            oldStart: 1, oldLines: 1,
            newStart: 1, newLines: 1,
            lines: ['-old', '+new']
          }]
        };
        // eslint-disable-next-line dot-notation
        assert.throws(() => formatPatch(patch), (err) => err.message.includes('oldFileName must be specified for Git patches'));
      });

      it('should throw if newFileName is missing or empty for a Git patch', function() {
        const patch = {
          oldFileName: 'a/file.txt',
          oldHeader: '',
          newFileName: '',
          newHeader: '',
          isGit: true,
          hunks: [{
            oldStart: 1, oldLines: 1,
            newStart: 1, newLines: 1,
            lines: ['-old', '+new']
          }]
        };
        // eslint-disable-next-line dot-notation
        assert.throws(() => formatPatch(patch), (err) => err.message.includes('newFileName must be specified for Git patches'));
      });

      it('should not mutate hunk objects', function() {
        const patch = {
          oldFileName: 'a/file.txt',
          newFileName: 'b/file.txt',
          oldHeader: '',
          newHeader: '',
          hunks: [{
            oldStart: 1, oldLines: 0,
            newStart: 1, newLines: 0,
            lines: []
          }]
        };
        formatPatch(patch);
        assert.strictEqual(patch.hunks[0].oldStart, 1);
        assert.strictEqual(patch.hunks[0].newStart, 1);
      });

      it('should ignore headerOptions for multi-file patches with isGit flag', function() {
        const patches = [
          {
            oldFileName: 'a/one.txt',
            newFileName: 'b/one.txt',
            oldHeader: '',
            newHeader: '',
            isGit: true,
            hunks: [{
              oldStart: 1, oldLines: 1,
              newStart: 1, newLines: 1,
              lines: ['-a', '+b']
            }]
          },
          {
            oldFileName: 'a/two.txt',
            newFileName: 'b/two.txt',
            oldHeader: '',
            newHeader: '',
            isGit: true,
            hunks: [{
              oldStart: 1, oldLines: 1,
              newStart: 1, newLines: 1,
              lines: ['-c', '+d']
            }]
          }
        ];
        const expected =
          'diff --git a/one.txt b/one.txt\n' +
          '--- a/one.txt\n' +
          '+++ b/one.txt\n' +
          '@@ -1,1 +1,1 @@\n' +
          '-a\n' +
          '+b\n' +
          '\n' +
          'diff --git a/two.txt b/two.txt\n' +
          '--- a/two.txt\n' +
          '+++ b/two.txt\n' +
          '@@ -1,1 +1,1 @@\n' +
          '-c\n' +
          '+d\n';
        // All three headerOptions values should produce identical output;
        // Git patches are self-delimiting via diff --git headers, so
        // OMIT_HEADERS should also not throw for multi-file patches:
        assert.strictEqual(formatPatch(patches, INCLUDE_HEADERS), expected);
        assert.strictEqual(formatPatch(patches, FILE_HEADERS_ONLY), expected);
        assert.strictEqual(formatPatch(patches, OMIT_HEADERS), expected);
      });

      it('should emit rename headers for patches with isGit and isRename', function() {
        const patch = {
          oldFileName: 'a/old.txt',
          newFileName: 'b/new.txt',
          oldHeader: undefined,
          newHeader: undefined,
          isGit: true,
          isRename: true,
          hunks: []
        };
        assert.strictEqual(formatPatch(patch), 'diff --git a/old.txt b/new.txt\n' +
          'rename from old.txt\n' +
          'rename to new.txt\n');
      });

      it('should emit copy headers for patches with isGit and isCopy', function() {
        const patch = {
          oldFileName: 'a/original.txt',
          newFileName: 'b/copy.txt',
          oldHeader: undefined,
          newHeader: undefined,
          isGit: true,
          isCopy: true,
          hunks: []
        };
        assert.strictEqual(formatPatch(patch), 'diff --git a/original.txt b/copy.txt\n' +
          'copy from original.txt\n' +
          'copy to copy.txt\n');
      });

      it('should emit new file mode header for patches with isGit and isCreate', function() {
        const patch = {
          oldFileName: '/dev/null',
          newFileName: 'b/newfile.txt',
          oldHeader: '',
          newHeader: '',
          isGit: true,
          isCreate: true,
          hunks: [{
            oldStart: 1, oldLines: 0,
            newStart: 1, newLines: 1,
            lines: ['+hello']
          }]
        };
        assert.strictEqual(formatPatch(patch), 'diff --git a/newfile.txt b/newfile.txt\n' +
          'new file mode 100644\n' +
          '--- /dev/null\n' +
          '+++ b/newfile.txt\n' +
          '@@ -0,0 +1,1 @@\n' +
          '+hello\n');
      });

      it('should emit deleted file mode header for patches with isGit and isDelete', function() {
        const patch = {
          oldFileName: 'a/doomed.txt',
          newFileName: '/dev/null',
          oldHeader: '',
          newHeader: '',
          isGit: true,
          isDelete: true,
          hunks: [{
            oldStart: 1, oldLines: 1,
            newStart: 1, newLines: 0,
            lines: ['-goodbye']
          }]
        };
        assert.strictEqual(formatPatch(patch), 'diff --git a/doomed.txt b/doomed.txt\n' +
          'deleted file mode 100644\n' +
          '--- a/doomed.txt\n' +
          '+++ /dev/null\n' +
          '@@ -1,1 +0,0 @@\n' +
          '-goodbye\n');
      });

      it('should still emit rename headers with file headers if hunks are present', function() {
        const patch = {
          oldFileName: 'a/old.txt',
          newFileName: 'b/new.txt',
          oldHeader: '',
          newHeader: '',
          isGit: true,
          isRename: true,
          hunks: [{
            oldStart: 1, oldLines: 1,
            newStart: 1, newLines: 1,
            lines: ['-aaa', '+bbb']
          }]
        };
        assert.strictEqual(formatPatch(patch), 'diff --git a/old.txt b/new.txt\n' +
          'rename from old.txt\n' +
          'rename to new.txt\n' +
          '--- a/old.txt\n' +
          '+++ b/new.txt\n' +
          '@@ -1,1 +1,1 @@\n' +
          '-aaa\n' +
          '+bbb\n');
      });
    });
  });
});

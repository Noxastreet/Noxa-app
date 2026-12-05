import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const catalogPath = 'src/i18n/language.ts';
const catalog = fs.readFileSync(catalogPath, 'utf8');
const start = catalog.indexOf('export const translations = ') + 'export const translations = '.length;
const end = catalog.indexOf(' as const;', start);
assert.ok(start > 0 && end > start, 'Translation catalog must be readable');
const translations = JSON.parse(catalog.slice(start, end));
const placeholders = (value) => [...value.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
for (const [key, values] of Object.entries(translations)) {
  for (const language of ['ru', 'el']) {
    assert.ok(typeof values[language] === 'string' && values[language].trim(), key + ' missing ' + language);
    assert.deepEqual(placeholders(values[language]), placeholders(key), key + ' interpolation changed in ' + language);
  }
}
function files(dir) {
  return fs.readdirSync(dir, {withFileTypes: true}).flatMap(entry => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? files(file) : /\.tsx?$/.test(file) ? [file] : [];
  });
}
let references = 0;
for (const file of ['app','src','components'].flatMap(files)) {
  if (file === catalogPath) continue;
  const text = fs.readFileSync(file, 'utf8');
  if (!text.includes('@/src/i18n/language')) continue;
  const ast = ts.createSourceFile(file,text,ts.ScriptTarget.Latest,true,file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  function visit(node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 't' && node.arguments.length && ts.isStringLiteral(node.arguments[0])) {
      const key = node.arguments[0].text;
      assert.ok(Object.hasOwn(translations,key), file + ': unknown translation key ' + key);
      references++;
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
}
assert.ok(references > 100, 'Expected substantial translated UI coverage');
console.log('Localization contract passed: ' + Object.keys(translations).length + ' bilingual keys, ' + references + ' literal UI references.');

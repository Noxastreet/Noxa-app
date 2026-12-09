import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const p = path.join(dir, entry.name);
    return entry.isDirectory() ? files(p) : p.endsWith('.tsx') ? [p] : [];
  });
}
let controls = 0;
const missingRoles = [];
for (const file of ['app', 'src', 'components'].flatMap(files)) {
  const source = fs.readFileSync(file, 'utf8');
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  function visit(node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(ast);
      const attributes = node.attributes.properties.filter(ts.isJsxAttribute);
      const names = attributes.map((a) => a.name.getText(ast));
      if (['Pressable', 'NoxaMotionPressable', 'AnimatedPressable', 'TouchableOpacity', 'TouchableWithoutFeedback', 'Text'].includes(tag) && names.includes('onPress')) {
        controls += 1;
        if (!names.includes('accessibilityRole')) missingRoles.push(file + ':' + (ast.getLineAndCharacterOfPosition(node.pos).line + 1));
      }
      if (tag === 'Text' || tag === 'TextInput' || tag === 'NoxaInput') {
        const text = node.getText(ast);
        assert.ok(!/colors\.(textSubtle|textTertiary)\b/.test(text), file + ': content cannot use decorative low-contrast tokens');
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(ast);
  assert.ok(!/color:\s*colors\.(textSubtle|textTertiary)\b/.test(source), file + ': unreadable supporting copy');
}
assert.equal(missingRoles.length, 0, 'Interactive controls missing roles: ' + missingRoles.join(', '));
const drive = fs.readFileSync('src/features/group-drive/DriveTogetherMapLayer.tsx', 'utf8');
for (const label of ['Accept destination request', 'Decline destination request', 'Share my location with Drive Together participants', 'Stop sharing my Drive Together location', 'Retry clearing my last Drive Together location', 'Clear destination search']) {
  assert.ok((drive.includes('accessibilityLabel="' + label + '"') || drive.includes('accessibilityLabel={t(' + JSON.stringify(label) + ')}')), label + ' must stay discoverable with a screen reader');
}
assert.ok(/accessibilityRole="checkbox" accessibilityState=\{\{ checked: selected, disabled: working \}\}/.test(drive) && /disabled=\{working\}\s*onPress=\{\(\) => toggleFriend\(friend.id\)\}/.test(drive), 'Driver invitation selection must expose checked state');
const map = fs.readFileSync('src/features/mapbox/MapboxLiveMap.tsx', 'utf8');
assert.ok(/accessibilityState=\{\{ selected: selectedDriverId === driver.user_id \}\}/.test(map), 'Map driver selection must be announced without changing privacy-safe labels');
const auth = fs.readFileSync('src/components/auth/NoxaAuthField.tsx', 'utf8');
assert.ok(!auth.includes('console.log'), 'Auth field lifecycle logging must not ship');

const entry = fs.readFileSync('src/features/onboarding/NoxaFirstJourney.tsx', 'utf8');
assert.ok(entry.includes('maxFontSizeMultiplier={1.5}'), 'Brand display headline must not overwhelm entry actions at accessibility text sizes');
assert.ok(entry.includes('fontScale > 1.3') && entry.includes('styles.pageCompact'), 'Entry layout must adapt for accessibility text sizes');
assert.ok(entry.includes('style={styles.scroll}') && entry.includes('contentContainerStyle'), 'Entry scroll viewport must be bounded');
assert.ok(entry.includes('step < 2 ?') && entry.includes('key={section}'), 'Only the current preview section is mounted for screen readers');
const authScreen = fs.readFileSync('src/components/auth/NoxaAuthScreen.tsx', 'utf8');
const authAst = ts.createSourceFile('AuthScreen.tsx', authScreen, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function assertFixedBack(node, insideScroll = false) {
  const scroll = insideScroll || (ts.isJsxElement(node) && node.openingElement.tagName.getText(authAst) === 'ScrollView');
  if (ts.isJsxOpeningElement(node) && node.getText(authAst).includes('accessibilityLabel="Go back"')) {
    assert.ok(!insideScroll, 'Auth back action must remain outside scrolling content');
  }
  ts.forEachChild(node, child => assertFixedBack(child, scroll));
}
assertFixedBack(authAst);
assert.ok(authScreen.includes('maxFontSizeMultiplier={1.5}'), 'Large brand display title must leave scaled form content usable');
const wordmark = fs.readFileSync('src/components/brand/NoxaCompactLogo.tsx', 'utf8');
assert.ok(wordmark.includes('allowFontScaling={false}') && wordmark.includes('accessibilityLabel="NOXA"'), 'Brand wordmark retains geometry and its accessible identity');


const buttonSource = fs.readFileSync('src/components/ui/NoxaButton.tsx', 'utf8');
const buttonAst = ts.createSourceFile('NoxaButton.tsx', buttonSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let actionLabels = 0;
function assertCompleteActionLabel(node) {
  if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(buttonAst) === 'Text') {
    actionLabels += 1;
    const attributes = node.attributes.properties.filter(ts.isJsxAttribute).map(attribute => attribute.name.getText(buttonAst));
    assert.ok(!attributes.includes('numberOfLines'), 'Shared action labels must wrap fully instead of truncating provider or action identity');
    assert.ok(!attributes.includes('maxFontSizeMultiplier') && !attributes.includes('allowFontScaling'), 'Ordinary action labels must retain full Dynamic Type scaling');
  }
  ts.forEachChild(node, assertCompleteActionLabel);
}
assertCompleteActionLabel(buttonAst);
assert.ok(actionLabels > 0, 'Shared action-label typography must remain covered');

console.log('Surface accessibility contract passed: ' + controls + ' raw interactive controls inspected.');

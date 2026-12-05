import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const catalogPath = 'src/i18n/language.ts';
const catalog = fs.readFileSync(catalogPath, 'utf8');
const start = catalog.indexOf('export const translations = ') + 'export const translations = '.length;
const end = catalog.indexOf(' as const;', start);
const dictionary = JSON.parse(catalog.slice(start, end));
const known = key => Object.hasOwn(dictionary, key);
const localizedModule = '@/src/i18n/language';
const roots = ['app', 'src/components', 'src/features'];
const walk = dir => fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{
  const file=path.join(dir,e.name);
  return e.isDirectory()?walk(file):file.endsWith('.tsx')?[file]:[];
});
const allowedProps = new Set(['title','subtitle','label','caption','description','placeholder','accessibilityLabel','accessibilityHint','eyebrow','footnote','confirmTitle','cancelTitle','message']);
const files = roots.flatMap(walk);
const targeted = new Set([
  'app/(tabs)/_layout.tsx','app/(tabs)/garage.tsx','app/(tabs)/index.tsx','app/(tabs)/profile.tsx',
  'app/blocked-users.tsx','app/delete-account.tsx','app/driver-profile/[id].tsx','app/edit-profile.tsx','app/event-editor.tsx',
  'app/notifications.tsx','app/onboarding.tsx','app/post-details.tsx','app/post-editor.tsx','app/quick-connect.tsx','app/search.tsx',
  'app/sign-in.tsx','app/sign-up.tsx','app/vehicle-details.tsx','app/welcome.tsx',
  'src/components/auth/NoxaSocialAuth.tsx','src/features/crews-events/CanonicalCrewsScreen.tsx',
  'src/features/crews-events/CanonicalEventDetailScreen.tsx','src/features/garage/vehicle-picker/VehicleFinalizeFlow.tsx',
  'src/features/garage/vehicle-picker/VehiclePicker.tsx','src/features/group-drive/DriveTogetherMapLayer.tsx'
]);
let changed=0,converted=0,hookCount=0;
for(const file of files){
  // Apply reviewed display strings to every supported component, not only prior screens.
  const original=fs.readFileSync(file,'utf8');
  let source=original;
  if(file==='app/(tabs)/index.tsx' && !source.includes('formatArrivalTime(seconds, locale)')){
    source=source.replace(/(function DrivingTripMetrics\([\s\S]*?\n\}\) \{\n)/,'$1  const { t, locale } = useLanguage();\n');
    source=source.replace(/formatArrivalTime\(seconds\)/g,'formatArrivalTime(seconds, locale)');
  }
  const ast=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  const patches=[],owners=new Set();
  const component=n=>ts.isFunctionDeclaration(n)&&n.name&&/^[A-Z]/.test(n.name.text)&&n.body;
  const ownerOf=n=>{ for(let p=n.parent;p;p=p.parent)if(component(p))return p; return undefined; };
  const replace=(n,value)=>patches.push({start:n.getStart(ast),end:n.end,value});
  const call=key=>'t('+JSON.stringify(key)+')';
  const restore=(n,owner,wrap=false)=>{
    if(!known(n.text)||!owner)return;
    replace(n,wrap?'{'+call(n.text)+'}':call(n.text));
    owners.add(owner);converted++;
  };
  function displayExpr(n,owner){
    if(!n||!owner)return;
    if(ts.isStringLiteral(n)||ts.isNoSubstitutionTemplateLiteral(n)){restore(n,owner);return;}
    if(ts.isParenthesizedExpression(n)){displayExpr(n.expression,owner);return;}
    if(ts.isConditionalExpression(n)){displayExpr(n.whenTrue,owner);displayExpr(n.whenFalse,owner);return;}
    if(ts.isBinaryExpression(n)&&[ts.SyntaxKind.AmpersandAmpersandToken,ts.SyntaxKind.BarBarToken,ts.SyntaxKind.QuestionQuestionToken].includes(n.operatorToken.kind)){
      displayExpr(n.right,owner);
    }
  }
  function visit(n){
    const owner=ownerOf(n);
    if(ts.isCallExpression(n)&&ts.isIdentifier(n.expression)&&n.expression.text==='t'&&owner)owners.add(owner);
    if(ts.isJsxText(n)&&owner){
      const key=n.getFullText(ast).trim();
      if(key&&known(key)){replace(n,'{'+call(key)+'}');owners.add(owner);converted++;}
    }
    if(ts.isJsxAttribute(n)&&allowedProps.has(n.name.getText(ast))&&n.initializer){
      if(ts.isStringLiteral(n.initializer))restore(n.initializer,owner,true);
      if(ts.isJsxExpression(n.initializer))displayExpr(n.initializer.expression,owner);
    }
    if(ts.isJsxExpression(n)&&n.parent&&!ts.isJsxAttribute(n.parent))displayExpr(n.expression,owner);
    ts.forEachChild(n,visit);
  }
  visit(ast);
  for(const owner of owners){
    const existing=owner.body.statements.find(s=>ts.isVariableStatement(s)&&s.declarationList.declarations.some(d=>d.initializer&&ts.isCallExpression(d.initializer)&&d.initializer.expression.getText(ast)==='useLanguage'));
    if(existing){
      const decl=existing.declarationList.declarations.find(d=>d.initializer&&ts.isCallExpression(d.initializer)&&d.initializer.expression.getText(ast)==='useLanguage');
      if(ts.isObjectBindingPattern(decl.name)&&!decl.name.elements.some(e=>e.name.getText(ast)==='t')){
        patches.push({start:decl.name.getStart(ast)+1,end:decl.name.getStart(ast)+1,value:' t,'});hookCount++;
      }
    }else{
      patches.push({start:owner.body.getStart(ast)+1,end:owner.body.getStart(ast)+1,value:'\n  const { t } = useLanguage();'});hookCount++;
    }
  }
  patches.sort((a,b)=>b.start-a.start||b.end-a.end);
  let prev=source.length+1;
  for(const patch of patches){
    if(patch.end>prev)throw Error('Overlapping UI replacements: '+file);
    source=source.slice(0,patch.start)+patch.value+source.slice(patch.end);
    prev=patch.start;
  }
  // Recover the imports lost in conflicting first-line changes. Do not
  // substitute global translators or bypass React's hook semantics.
  const finalAst=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  const imported=new Set();
  for(const n of finalAst.statements){
    if(ts.isImportDeclaration(n)&&n.moduleSpecifier.text===localizedModule){
      const bindings=n.importClause?.namedBindings;
      if(bindings&&ts.isNamedImports(bindings))for(const e of bindings.elements)imported.add(e.name.text);
    }
  }
  const needed=['useLanguage','getLanguage','translate','Language'].filter(name=>{
    if(imported.has(name))return false;
    if(name==='Language')return file==='app/notifications.tsx'&&/\bLanguage\b/.test(source);
    return new RegExp('\\b'+name+'\\s*\\(').test(source);
  });
  if(needed.length)source="import { "+needed.map(n=>n==='Language'?'type Language':n).join(', ')+" } from '"+localizedModule+"';\n"+source;
  if(source!==original){fs.writeFileSync(file,source);changed++;console.log('Reconciled '+file);}
}
console.log(JSON.stringify({changed,converted,hookCount}));

// Audit untranslated *visible* UI literals, independent of dictionary size.
// Unknown copy must be reviewed and translated before release. It is not
// automatically translated because some examples are names/brands/identifiers.
const report=[];
for(const file of files){
  const source=fs.readFileSync(file,'utf8');
  const ast=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  const seen=new Set();
  const add=key=>{key=key.trim();if(/[A-Za-z]{2}/.test(key)&&!/^[\d\s.,:/%+()-]+$/.test(key)&&key.length<240)seen.add(key);};
  function scan(n){
    if(ts.isJsxText(n))add(n.getFullText(ast));
    if(ts.isJsxAttribute(n)&&allowedProps.has(n.name.getText(ast))&&n.initializer&&ts.isStringLiteral(n.initializer))add(n.initializer.text);
    ts.forEachChild(n,scan);
  }
  scan(ast);
  if(seen.size)report.push({file,strings:[...seen]});
}
fs.writeFileSync('docs/design/localization-visible-copy-audit.json',JSON.stringify(report,null,2)+'\n');
console.log('Visible-copy audit: '+report.reduce((a,x)=>a+x.strings.length,0)+' candidates in '+report.length+' files. Review required; no release.');

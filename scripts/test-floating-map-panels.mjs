import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

const path = 'src/features/group-drive/components/DriveTogetherSheet.tsx';
const source = fs.readFileSync(path, 'utf8');
const code = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
}}).outputText;
function harness(reduced) {
  let slot = 0, pending = [];
  const hooks = [], refs = [], finishes = [];
  const snapChanges = [];
  let hidden = 0;
  let pan;
  let windowHeight = 844;
  const tokens = { floatingInset:16, floatingBottomGap:12, floatingRadius:28, gutter:20, handleWidth:38, handleHeight:3 };
  const react = {
    useRef(initial) { const i = slot++; return hooks[i] ??= {current:initial}; },
    useMemo(fn,deps) { const i=slot++; const prev=hooks[i]; if(prev && same(prev.deps,deps)) return prev.value; const value=fn(); hooks[i]={deps,value}; return value; },
    useCallback(fn,deps) { return react.useMemo(()=>fn,deps); },
    useEffect(fn,deps) { const i=slot++; const prev=hooks[i]; if(prev && same(prev.deps,deps)) return; pending.push(()=>{prev?.cleanup?.(); hooks[i]={deps,cleanup:fn()};}); },
    useLayoutEffect(fn,deps) { react.useEffect(fn,deps); },
  };
  function same(a,b) { return a.length===b.length && a.every((v,i)=>Object.is(v,b[i])); }
  class Value {
    constructor(value){this.value=value;}
    setValue(value){this.value=value;}
    stopAnimation(){}
  }
  const motion = {
    __esModule:true, default:{View:'HeightView'},
    useReducedMotion:()=>reduced,
    useSharedValue(initial){ const i=slot++; return hooks[i]??={value:initial}; },
    useAnimatedStyle(fn){return fn();},
    cancelAnimation(){},
    withSpring(value){return value;},
  };
  const native = {
    Animated: {
      Value, View:'AnimatedView',
      spring(value,config){ return {start(){value.setValue(config.toValue);}}; },
      timing(value,config){ return {start(done){finishes.push(()=>{value.setValue(config.toValue);done?.({finished:true});});}}; },
    },
    Easing:{cubic:()=>{},inOut:fn=>fn},
    PanResponder:{create:handlers=>{pan=handlers;return {panHandlers:handlers};}},
    Platform:{OS:'android'}, StyleSheet:{create:x=>x}, View:'View',
    useWindowDimensions:()=>({height:windowHeight}),
  };
  const exports={};
  new Function('require','exports',code)(id=>{
    if(id==='react')return react;
    if(id==='react/jsx-runtime')return {jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props})};
    if(id==='react-native')return native;
    if(id==='react-native-reanimated')return motion;
    if(id==='react-native-safe-area-context')return {useSafeAreaInsets:()=>({left:0,right:0,bottom:34})};
    if(id==='@/src/i18n/language')return {useLanguage:()=>({t:x=>x})};
    if(id==='expo-haptics')return {selectionAsync:async()=>{}};
    if(id==='@/src/components/ui')return {NoxaSurface:'Surface'};
    if(id==='@/src/theme')return {animations:{spring:{sheet:{}},step:240,fast:120},colors:{neutralStrong:'#888'},geometry:{sheet:tokens},spacing:{sm:12}};
    throw Error('Unexpected dependency '+id);
  },exports);
  const onHidden=()=>hidden++;
  const onSnapChange=value=>snapChanges.push(value);
  function render(visible,snap='medium') {
    slot=0;pending=[];
    const tree=exports.DriveTogetherSheet({bottomOffset:0,bottomInset:34,topOffset:100,snap,onSnapChange,visible,onHidden,children:'content'});
    for(const effect of pending)effect();
    return tree;
  }
  return {exports,render,finishes,snapChanges,get hidden(){return hidden;},get pan(){return pan;},resize:h=>windowHeight=h};
}
for(const reduced of [false,true]){
  const h=harness(reduced);
  for(const [viewport,top,bottom] of [[844,100,46],[568,120,34],[430,104,24],[280,130,46],[100,100,24]]){
    const d=h.exports.computeFloatingDetents(viewport,top,bottom);
    assert.ok(0<=d.collapsed && d.collapsed<=d.medium && d.medium<=d.expanded);
    assert.ok(d.expanded<=Math.max(0,viewport-top-bottom));
    assert.ok(d.expanded<=560);
  }
  let tree=h.render(true);
  assert.equal(tree.props.pointerEvents,'auto');
  assert.equal(tree.props.style[1].bottom,46);
  assert.equal(tree.props.style[1].left,16);
  assert.equal(tree.props.style[1].right,16);
  h.pan.onPanResponderGrant();
  h.pan.onPanResponderMove(null,{dy:-220});
  h.pan.onPanResponderRelease(null,{dy:-220,vy:0});
  assert.equal(h.snapChanges.at(-1),'expanded');
  tree=h.render(false,'expanded');
  assert.equal(tree.props.pointerEvents,'none');
  assert.equal(tree.props.accessibilityElementsHidden,true);
  if(reduced)assert.equal(h.hidden,1);
  else {
    h.render(true,'expanded');
    h.finishes.shift()(); // Stale close callback must not remove reopened sheet.
    assert.equal(h.hidden,0);
    h.render(false,'expanded');
    h.finishes.shift()();
    assert.equal(h.hidden,1);
  }
}
const tabs=fs.readFileSync('components/noxa-bottom-tab-bar.tsx','utf8');
const map=fs.readFileSync('app/(tabs)/index.tsx','utf8');
assert.match(tabs,/pointerEvents=\{hidden \? 'none' : 'box-none'\}/);
assert.match(tabs,/accessibilityElementsHidden=\{hidden\}/);
assert.match(tabs,/withTiming\(hidden \? 0 : 1/);
assert.match(map,/exclusiveDriveChrome \|\| contextualPanelVisible \|\| contextualPanelRetained/);
assert.match(map,/setTimeout\(\(\) => setContextualPanelRetained\(false\), animations\.step\)/);
assert.match(map,/return \(\) => clearTimeout\(timer\)/);
console.log('PASS: floating detents in 5 viewport sizes, drag snapping, safe-area gaps, interrupted close, Reduce Motion and root tab ownership');

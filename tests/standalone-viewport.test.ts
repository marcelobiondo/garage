import test from 'node:test';
import assert from 'node:assert/strict';
import {standaloneScreenHeight} from '../src/design-system/useStandaloneViewport.ts';

const iphone={userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',standalone:true,screenWidth:390,screenHeight:844,layoutWidth:390};
test('installed iPhone uses the actual screen height instead of the shortened CSS viewport',()=>{
 assert.equal(standaloneScreenHeight(iphone),844);
});
test('landscape works even when WebKit keeps portrait screen dimensions',()=>{
 assert.equal(standaloneScreenHeight({...iphone,layoutWidth:844}),390);
 assert.equal(standaloneScreenHeight({...iphone,screenWidth:844,screenHeight:390,layoutWidth:844}),390);
});
test('browser tabs, Android and desktop retain the native CSS viewport',()=>{
 assert.equal(standaloneScreenHeight({...iphone,standalone:false}),null);
 assert.equal(standaloneScreenHeight({...iphone,userAgent:'Android'}),null);
 assert.equal(standaloneScreenHeight({...iphone,userAgent:'Macintosh'}),null);
});
test('avoids overriding the viewport if screen dimensions are invalid or the window is not full-width',()=>{
 assert.equal(standaloneScreenHeight({...iphone,screenHeight:0}),null);
 assert.equal(standaloneScreenHeight({...iphone,layoutWidth:350}),null);
});

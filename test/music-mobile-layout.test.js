import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const css=readFileSync(new URL('../web/theme.css',import.meta.url),'utf8').split('/* Vibe Music on the website:')[1];
test('website music overrides legacy fixed-height clipping and allows natural scrolling',()=>{
 assert.ok(css);
 assert.match(html,/body:has\(#music\.active\)\{overflow:hidden!important;position:fixed!important/);
 assert.match(css,/body:is\(\.w-service,\.w-bot\):has\(#music\.active\)\{[^}]*position:static!important;[^}]*overflow-y:auto!important/s);
 assert.match(css,/#music\.active\{[^}]*height:auto!important;max-height:none!important;min-height:0!important;[^}]*overflow:visible!important/s);
 for(const id of ['musicArtistList','musicResults'])assert.match(css,new RegExp('#'+id+'\\{[^}]*height:auto!important;[^}]*max-height:none!important;[^}]*overflow:visible!important','s'));
});
test('music heading is centered and mobile search controls are equal height',()=>{
 assert.match(css,/#music\.active>\.section-title\{\s*text-align:center!important/);
 assert.match(css,/#musicQuery\{[^}]*height:42px!important/s);
 assert.match(css,/#music>div:has\(> #musicQuery\)>button\{[^}]*height:42px!important/s);
 assert.match(css,/#musicArtistList button\{[^}]*font:600 12px/s);
 assert.match(css,/#music\.active:has\(#musicResults:not\(\.empty\)\)>\.panel\{order:5\}/);
});

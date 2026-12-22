
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
test('The search icon sits immediately before +, with a separate start-conversation screen',()=>{
 const src=readFileSync(new URL('../web/direct.js',import.meta.url),'utf8');
 const definitions=src.slice(src.indexOf('const $='),src.indexOf('async function copy('));
 const c={};vm.createContext(c);vm.runInContext(definitions+'\nthis.layout=layout;',c);
 const page={dataset:{}};c.layout(page);
 const html=page.innerHTML;
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);
 assert.equal(ids.length,new Set(ids).size);
 assert.ok(html.indexOf('id="vdChatSearchToggle"')<html.indexOf('id="vdNewChat"'));
 assert.match(html,/id="vdSearchPanel" class="vd-search" hidden/);
 assert.match(html,/id="vdNewContactPanel" hidden/);
 assert.ok(html.includes('Suhbatni boshlash'));assert.ok(html.includes('Taxallus bo‘yicha topish'));
 assert.ok(html.includes('Havola orqali taklif qilish'));assert.ok(html.includes('id="vdNewBack"'));
});


import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {shortcutsFor,directoryPreview} from '../web/directory.js';
import {websiteServices,botServices} from '../web/catalog.js';
test('site header retains settings link, home directory removes duplicate and displays unique slogan',()=>{
 const directory=readFileSync(new URL('../web/directory.html',import.meta.url),'utf8'),header=readFileSync(new URL('../web/header.html',import.meta.url),'utf8');
 const html=directoryPreview(directory);
 assert.ok(html.includes('<h1>Hammasi <em>bir joyda!</em></h1>'));
 assert.doesNotMatch(html,/<b>Sozlamalar<\/b>/);
 assert.match(header,/id="wSettings" href="\/sayt\/settings"/);
 assert.ok(websiteServices.some(s=>s[0]==='settings'));assert.ok(botServices.some(s=>s[0]==='settings'));
 assert.ok(directory.includes('Bugun nima'));
});
test('existing website shortcuts replace only the duplicate settings entry',()=>{
 assert.deepEqual(shortcutsFor(['books','tv','settings','ai']),['books','tv','talaba','ai']);
 assert.deepEqual(shortcutsFor(['books','tv','settings','ai'],true),['books','tv','settings','ai']);
});

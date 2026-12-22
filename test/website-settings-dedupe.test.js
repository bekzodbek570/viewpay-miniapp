import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {shortcutsFor,directoryPreview} from '../web/directory.js';
import {websiteServices,botServices} from '../web/catalog.js';
test('site header has no gear, bottom profile stays and home shows unique slogan',()=>{
 const directory=readFileSync(new URL('../web/directory.html',import.meta.url),'utf8'),header=readFileSync(new URL('../web/header.html',import.meta.url),'utf8');
 const html=directoryPreview(directory);
 assert.ok(html.includes('<h1>Hammasi <em>bir joyda!</em></h1>'));
 assert.doesNotMatch(html,/<b>Sozlamalar<\/b>/);
 assert.doesNotMatch(header,/id="wSettings"/);
 const home=readFileSync(new URL('../web/home.html',import.meta.url),'utf8');
 assert.match(home,/href="\/sayt\/settings#profile"[^>]*>[\s\S]*?Profil<\/a>/);
 assert.ok(websiteServices.some(s=>s[0]==='settings'));assert.ok(botServices.some(s=>s[0]==='settings'));
 assert.ok(directory.includes('Bugun nima'));
});
test('existing website shortcuts replace only the duplicate settings entry',()=>{
 assert.deepEqual(shortcutsFor(['books','tv','settings','ai']),['books','tv','talaba','ai']);
 assert.deepEqual(shortcutsFor(['books','tv','settings','ai'],true),['books','tv','settings','ai']);
});

test('website removes only the directory search, Telegram keeps it',()=>{
 const directory=readFileSync(new URL('../web/directory.html',import.meta.url),'utf8');
 const preview=directoryPreview(directory);
 assert.doesNotMatch(preview,/id="w(?:Query|Search|Clear)"/);
 assert.match(preview,/class="w-hero w-no-search"/);
 assert.match(directory,/id="wQuery"/);
 assert.match(preview,/id="wGrid"/);
});


test('original colorful service artwork remains and only tile surfaces are frosted',()=>{
 const directory=readFileSync(new URL('../web/directory.html',import.meta.url),'utf8');
 const css=readFileSync(new URL('../web/personal.css',import.meta.url),'utf8');
 const html=directoryPreview(directory);
 assert.equal((html.match(/class="w-pic"/g)||[]).length,websiteServices.length-1);
 assert.equal((html.match(/<i style="background-position:/g)||[]).length,23);
 assert.doesNotMatch(html,/w-glass-pic|#glass-/);
 assert.match(html,/📣/);
 assert.match(html,/💬/);
 assert.match(css,/#wHomeSurface \.w-card/);
 assert.match(css,/#wHomeSurface \.w-fast \.w-pic/);
 assert.match(css,/backdrop-filter:blur\(5px\)/);
});

test('home stories are immediately below the brand and ahead of Chorvoq',()=>{
 const directory=readFileSync(new URL('../web/directory.html',import.meta.url),'utf8');
 const html=directoryPreview(directory);
 assert.ok(html.indexOf('id="wHomeStories"')<html.indexOf('id="wHero"'));
 assert.match(html,/href="\/sayt\/stories\?compose=1"/);
 assert.match(html,/Mening hikoyam/);
 assert.doesNotMatch(directory,/id="wHomeStories"/);
 const portal=readFileSync(new URL('../web/portal.js',import.meta.url),'utf8');
 assert.match(portal,/mountHomeStories\(\$\('wHomeStories'\)/);
});

test('home story ring and its thumbnail have explicit equal dimensions',()=>{
 const css=readFileSync(new URL('../web/personal.css',import.meta.url),'utf8');
 assert.match(css,/#wHomeStories \.story-ring\{position:relative;display:block;box-sizing:border-box;flex:none;width:52px;height:52px;min-width:52px;min-height:52px;aspect-ratio:1/);
 assert.match(css,/#wHomeStories \.story-ring :is\(img,\.story-initial\)\{position:absolute;inset:3px;box-sizing:border-box;width:calc\(100% - 6px\);height:calc\(100% - 6px\)/);
});

test('default website background is an abstract gradient without photo download',()=>{
 const css=readFileSync(new URL('../web/personal.css',import.meta.url),'utf8');
 const model=readFileSync(new URL('../web/preference-model.js',import.meta.url),'utf8');
 assert.match(css,/Premium abstract: no photo download/);
 assert.match(css,/radial-gradient\(ellipse at 95% 16%,#9fb5d0ba/);
 assert.doesNotMatch(css,/url\(['"]\/web\/samarqand\.webp/);
 assert.match(model,/samarqand:'Sokin premium'/);
 assert.match(css,/#wHomeSurface \.w-card/);
});

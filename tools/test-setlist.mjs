import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { appearances, listHistory, sixthSet, sixthDifference, availableIds, roleLabel } from '../js/modules/setlist-model.mjs';

const songs = JSON.parse(readFileSync(new URL('../data/setlists.json', import.meta.url), 'utf8'));
test('133 unique songs and only historical metadata fields', () => {
    assert.equal(songs.length, 133);
    assert.equal(new Set(songs.map(s => s.id)).size, 133);
    for (const s of songs) {
        assert.ok(Number.isInteger(s.id) && s.id > 0);
        assert.ok(s.title && Array.isArray(s.units) && Array.isArray(s.singers));
        assert.ok(Object.keys(s).every(k => ['id', 'title', 'shows', 'units', 'singers', 'sixthOrder', 'singerSource'].includes(k)));
        for (const [live, role] of Object.entries(s.shows)) {
            assert.ok(['1','2','3','4','5','6'].includes(live));
            assert.ok(['A','B','AB','all'].includes(role));
        }
    }
});
test('history counts and disclosure frequency', () => {
    assert.deepEqual([1,2,3,4,5,6].map(live => listHistory(songs, {live: String(live)}).length), [24,23,34,34,34,36]);
    assert.deepEqual([1,2,3].map(count => listHistory(songs,{count:String(count)}).length), [90,34,9]);
    const sorted = listHistory(songs);
    assert.ok(sorted.every((s, i) => i === 0 || appearances(sorted[i-1]) >= appearances(s)));
});
test('6th ordered show sides and encores', () => {
    for (const side of ['A','B']) {
        const list = sixthSet(songs, side);
        assert.equal(list.length, 26);
        assert.deepEqual(list.map(s => s.sixthOrder[side]), Array.from({length:26}, (_,i) => i+1));
        assert.equal(list.at(-1).title,'エメラルド');
        assert.equal(new Set(list.map(s => s.id)).size,26);
        assert.ok(list.every(s => [side,'AB'].includes(s.shows[6])));
    }
    assert.equal(sixthSet(songs,'A')[0].title,'オペラ！スペースオペラ！');
    assert.equal(sixthSet(songs,'B')[0].title,'フューエル');
    assert.deepEqual(sixthSet(songs,'unknown'), []);
});
test('6th difference 10 / 10 / 16', () => {
    const groups = sixthDifference(songs);
    assert.deepEqual(Object.values(groups).map(a => a.length), [10,10,16]);
    assert.equal(new Set(Object.values(groups).flat().map(s=>s.id)).size,36);
    assert.equal(roleLabel('A',6),'神戸昼');
    assert.equal(roleLabel('B',6),'神戸夜');
});
test('combined query, singer and performance filters', () => {
    assert.equal(listHistory(songs,{query:'エメラルド',live:'6',role:'AB'})[0].title,'エメラルド');
    assert.equal(listHistory(songs,{query:'ダイダイダイダイダイキライ',live:'6',role:'A'}).length,0);
    const sample = songs.find(s=>s.singers.length && s.units.length);
    assert.ok(listHistory(songs,{singer:sample.singers[0],unit:sample.units[0]}).includes(sample));
    assert.equal(listHistory(songs,{query:'絶対存在しない曲名'}).length,0);
});
test('playlist IDs retain performance order and exclude absent catalog entries', () => {
    const rows = sixthSet(songs,'A');
    const catalog = rows.slice().reverse().slice(1).map(s=>({id:s.id}));
    assert.deepEqual(availableIds(rows,catalog),rows.slice(0,-1).map(s=>s.id));
    assert.deepEqual(availableIds(rows,[]),[]);
});
test('one-time appearances in a series order both then day then night', () => {
    for (const live of ['3','4','5','6']) {
        const list = listHistory(songs,{live,count:'1'});
        const rank = {AB:0,A:1,B:2,all:0};
        assert.ok(list.every((s,i)=>i===0||rank[list[i-1].shows[live]]<=rank[s.shows[live]]));
    }
});

test('all historical entries match the current player catalog by ID and title', () => {
    const catalog = JSON.parse(readFileSync(new URL('../music.json', import.meta.url), 'utf8'));
    const names = new Map(catalog.map(track => [track.id, track.title]));
    assert.deepEqual(songs.filter(song => names.get(song.id) !== song.title).map(song => song.title), []);
});
test('UI entry points and no new audio sources', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const ui = readFileSync(new URL('../js/modules/setlist.js', import.meta.url), 'utf8');
    const main = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
    const ids = [...ui.matchAll(/byId\('([^']+)'\)/g)].map(m => m[1]);
    for (const id of [...ids,'setlistDialog','setlistMenuBtn']) {
        assert.equal((html.match(new RegExp('id="' + id + '"','g')) ?? []).length, 1, id);
    }
    assert.match(main, /initSetlist\(\)/);
    assert.match(main, /getElementById\('setlistDialog'\)\?\.open/);
    assert.doesNotMatch(ui, /\.mp3|playMusic\(|new Audio\(|audioPlayer\.src/);
});

test('VS-only songs retain the distinction from SEKAI version singers', () => {
    const vsOnly = songs.filter(s => s.singerSource === 'virtualSinger');
    assert.deepEqual(vsOnly.map(s => s.id).sort((a,b)=>a-b), [110,315,368,439,531,578,619,628,722]);
    assert.ok(songs.every(s=>s.singers.length>0));
    assert.equal(songs.find(s=>s.id===110).singers.length,6);
    assert.deepEqual(songs.find(s=>s.id===722).singers,['初音ミク','重音テト']);
    assert.ok(listHistory(songs,{singer:'重音テト'}).some(s=>s.id===722));
});

// セカライの公演メタデータを既存の楽曲カタログと結合する。
import { state } from '../state.js';
import { getJacketUrl } from '../utils.js';
import { createPlaylist } from './playlist.js';
import { showAlertModal } from './modals.js';
import { switchToAllContext } from './ui.js';
import { LIVE_NUMBERS, roleLabel, appearances, listHistory, sixthSet, sixthDifference, availableIds } from './setlist-model.mjs';

export function initSetlist() {
    const trigger = document.getElementById('setlistMenuBtn');
    const dialog = document.getElementById('setlistDialog');
    if (!trigger || !dialog) return;
    const byId = id => document.getElementById(id);
    const results = byId('setlistResults'), status = byId('setlistStatus');
    const mode = byId('setlistMode'), filterPanel = byId('setlistFilters');
    const save = byId('setlistSave');
    const filters = {
        query: byId('setlistQuery'), live: byId('setlistLive'),
        role: byId('setlistRole'), unit: byId('setlistUnit'),
        singer: byId('setlistSinger'), count: byId('setlistCount'), sort: byId('setlistSort')
    };
    let songs = null, loading = false;

    const el = (tag, text, className) => {
        const node = document.createElement(tag);
        if (text != null) node.textContent = text;
        if (className) node.className = className;
        return node;
    };
    const options = (select, values) => {
        for (const value of values) select.append(new Option(value, value));
    };
    function findCatalog(song) {
        return state.musicData.find(item => item.id === song.id);
    }

    // 既存のカタログのジャケット参照のみ利用し、画像・音声を新たに同梱しない。
    function songCell(song) {
        const cell = el('div', null, 'sl-song');
        const music = findCatalog(song);
        if (music?.assetbundleName) {
            const image = el('img');
            image.src = getJacketUrl(music.assetbundleName);
            image.alt = '';
            image.loading = 'lazy';
            image.referrerPolicy = 'no-referrer';
            image.addEventListener('error', () => { image.hidden = true; }, { once: true });
            cell.append(image);
        }
        const info = el('div', null, 'sl-song-info');
        info.append(el('strong', song.title));
        info.append(el('small', (song.singerSource === 'virtualSinger' ? 'VS ver.：' : 'セカイver.：') + song.singers.join('・')));
        if (music) {
            const link = el('button', '楽曲を表示', 'sl-link');
            link.type = 'button';
            link.addEventListener('click', () => {
                dialog.close();
                state.searchQuery = music.title;
                byId('searchInput').value = music.title;
                byId('searchClear').classList.add('visible');
                switchToAllContext();
                document.querySelector('.main-container')?.scrollIntoView({ block: 'start' });
            });
            info.append(link);
        } else {
            info.append(el('small', 'プレイヤー未収録'));
        }
        cell.append(info);
        return cell;
    }

    function historyTable(rows) {
        const wrap = el('div', null, 'sl-table-wrap');
        const table = el('table', null, 'sl-table');
        const hr = el('tr');
        hr.append(el('th', '楽曲'), el('th', '回数'));
        LIVE_NUMBERS.forEach(n => hr.append(el('th', n + 'th')));
        const head = el('thead'); head.append(hr);
        const body = el('tbody');
        rows.forEach(song => {
            const row = el('tr'), title = el('td');
            title.append(songCell(song));
            row.append(title, el('td', String(appearances(song))));
            LIVE_NUMBERS.forEach(n => {
                const role = song.shows[n];
                const td = el('td');
                if (role) {
                    const marker = el('span', roleLabel(role, n), 'sl-badge');
                    marker.dataset.role = role;
                    td.append(marker);
                } else td.textContent = '–';
                row.append(td);
            });
            body.append(row);
        });
        table.append(head, body); wrap.append(table);
        return wrap;
    }

    function orderedRows(rows, heading, side) {
        const section = el('section', null, 'sl-show');
        section.append(el('h3', heading));
        const list = el('ol', null, 'sl-ordered');
        for (const song of rows) {
            const item = el('li');
            const pos = side ? song.sixthOrder?.[side] : null;
            item.append(el('span', pos ? (pos <= 22 ? 'M' + String(pos).padStart(2, '0') : 'En' + String(pos - 22).padStart(2, '0')) : '共通', 'sl-position'), songCell(song));
            list.append(item);
        }
        section.append(list); return section;
    }

    function render() {
        if (!songs) return;
        results.replaceChildren();
        const current = mode.value;
        filterPanel.hidden = current !== 'history';
        save.hidden = !['A', 'B'].includes(current);
        if (current === 'history') {
            const rows = listHistory(songs, Object.fromEntries(Object.entries(filters).map(([key, input]) => [key, input.value])));
            status.textContent = rows.length + ' / ' + songs.length + ' 曲（披露回数は公演シリーズ単位）';
            results.append(rows.length ? historyTable(rows) : el('p', '該当する楽曲がありません。', 'sl-empty'));
        } else if (current === 'diff') {
            const groups = sixthDifference(songs);
            status.textContent = '神戸昼・夜の差分｜横浜は昼夜が逆の構成';
            results.append(orderedRows(groups.A, '神戸昼のみ · ' + groups.A.length + '曲', 'A'),
                orderedRows(groups.B, '神戸夜のみ · ' + groups.B.length + '曲', 'B'),
                orderedRows(groups.AB, '両公演 · ' + groups.AB.length + '曲', null));
        } else {
            const rows = sixthSet(songs, current);
            const ids = availableIds(rows, state.musicData);
            status.textContent = rows.length + ' 曲・公演順（プレイヤー収録 ' + ids.length + ' 曲）';
            save.disabled = !ids.length;
            results.append(orderedRows(rows, current === 'A' ? '神戸昼公演' : '神戸夜公演', current));
        }
    }

    async function load() {
        if (songs || loading) return;
        loading = true; status.textContent = '公演データを読み込み中…';
        try {
            const res = await fetch(new URL('../../data/setlists.json', import.meta.url));
            if (!res.ok) throw new Error('data');
            const data = await res.json();
            if (!Array.isArray(data) || !data.length) throw new Error('data');
            songs = data;
            options(filters.unit, [...new Set(songs.flatMap(s => s.units))].sort((a, b) => a.localeCompare(b, 'ja')));
            options(filters.singer, [...new Set(songs.flatMap(s => s.singers))].sort((a, b) => a.localeCompare(b, 'ja')));
            render();
        } catch {
            status.textContent = '公演データの読み込みに失敗しました。再度開いてお試しください。';
        } finally { loading = false; }
    }

    trigger.addEventListener('click', () => {
        dialog.showModal();
        if (songs) render(); else load();
    });
    byId('setlistClose').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener('close', () => trigger.focus());
    mode.addEventListener('change', render);
    for (const input of Object.values(filters)) input.addEventListener(input === filters.query ? 'input' : 'change', render);
    byId('setlistClear').addEventListener('click', () => {
        for (const [key, input] of Object.entries(filters)) input.value = key === 'sort' ? 'frequency' : '';
        render();
    });
    save.addEventListener('click', () => {
        if (!songs || !['A', 'B'].includes(mode.value)) return;
        const rows = sixthSet(songs, mode.value), ids = availableIds(rows, state.musicData);
        if (!ids.length) return;
        const name = 'セカライ6th ' + (mode.value === 'A' ? '神戸昼' : '神戸夜');
        // 同じ公演・同じ曲順のプレイリストは重複して作成しない。
        const exists = state.savedPlaylists.some(p => p.name === name && JSON.stringify(p.items) === JSON.stringify(ids));
        if (exists) { status.textContent = '同じプレイリストが登録済みです。'; return; }
        dialog.close();
        const countBefore = state.savedPlaylists.length;
        createPlaylist(name, ids);
        if (state.savedPlaylists.length > countBefore) {
            showAlertModal('保存完了', name + '：' + ids.length + '曲を保存しました。' + (ids.length < rows.length ? ' 未収録の曲は除外しました。' : ''));
        }
        // 保存のみ。再生開始・現在の再生キュー・ボーカル選択は変更しない。
    });
}

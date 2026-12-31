// 公演区分は元資料の表記を維持。6thのみ神戸基準（横浜昼夜は逆）。
export const LIVE_NUMBERS = [1, 2, 3, 4, 5, 6];
const roleRank = { all: 0, AB: 0, A: 1, B: 2 };
export const roleLabel = (role, live) => (
    live === 6 ? ({ A: '神戸昼', B: '神戸夜', AB: '両公演', all: '出演' }[role])
        : ({ A: '昼', B: '夜', AB: '両公演', all: '出演' }[role])
);
export const appearances = song => Object.keys(song.shows).length;
export const firstLive = song => Math.min(...Object.keys(song.shows).map(Number));
const normalized = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase('ja').replace(/\s+/g, '');

export function listHistory(songs, filters = {}) {
    const { live = '', role = '', unit = '', singer = '', query = '', count = '', sort = 'frequency' } = filters;
    const q = normalized(query);
    return songs.filter(s => {
        if (live && !s.shows[live]) return false;
        if (role && (live ? s.shows[live] !== role : !Object.values(s.shows).includes(role))) return false;
        if (unit && !s.units.includes(unit)) return false;
        if (singer && !s.singers.includes(singer)) return false;
        if (count && appearances(s) !== Number(count)) return false;
        return !q || [s.title, ...s.units, ...s.singers].some(v => normalized(v).includes(q));
    }).sort((a, b) => {
        if (sort === 'title') return a.title.localeCompare(b.title, 'ja') || a.id - b.id;
        if (sort === 'first') {
            const aa = firstLive(a), bb = firstLive(b);
            return aa - bb || roleRank[a.shows[aa]] - roleRank[b.shows[bb]];
        }
        return appearances(b) - appearances(a) ||
            firstLive(a) - firstLive(b) ||
            roleRank[a.shows[firstLive(a)]] - roleRank[b.shows[firstLive(b)]];
    });
}

export function sixthSet(songs, side) {
    if (side !== 'A' && side !== 'B') return [];
    return songs.filter(s => Number.isInteger(s.sixthOrder?.[side]))
        .sort((a, b) => a.sixthOrder[side] - b.sixthOrder[side]);
}
export function sixthDifference(songs) {
    return {
        A: sixthSet(songs, 'A').filter(s => s.shows[6] === 'A'),
        B: sixthSet(songs, 'B').filter(s => s.shows[6] === 'B'),
        AB: sixthSet(songs, 'A').filter(s => s.shows[6] === 'AB')
    };
}
export function availableIds(songs, catalog) {
    const ids = new Set(catalog.map(s => s.id));
    return songs.filter(s => ids.has(s.id)).map(s => s.id);
}

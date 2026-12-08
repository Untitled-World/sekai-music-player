#!/usr/bin/env node
/**
 * 楽曲データの検証スクリプト（Node.jsの標準機能のみで動作する）。
 *
 * プレイヤー（js/）が実際に参照するフィールドの構造が壊れていないかを、
 * music.json と song-lyrics.json に対して確認する。
 * プレイヤー側の参照箇所:
 *   - id: 楽曲の同一判定すべて（検索・お気に入り・プレイリスト・統計）
 *   - assetbundleName: ジャケット画像URLの組み立て
 *   - title / pronunciation / composer / lyricist / arranger: 表示と検索
 *   - vocals[].type / vocals[].vo / vocals[].assetbundleName:
 *       ボーカル選択（getPreferredVocal）と音声URLの組み立て
 *   - unit: フィルターとユニットテーマ
 *   - time: 曲の長さ表示
 *   - isNewlyWrittenMusic: 書き下ろし順ソート
 *   - song-lyrics.json は id で music.json と対応付け、fullLyrics を表示する
 *
 * 使い方:
 *   node tools/validate-data.mjs [基準music.jsonのパス]
 *
 * 基準パスを渡すと、楽曲数が基準から MAX_DECREASE 件を超えて減って
 * いないかもあわせて確認する（CIではPRのベース側のファイルを指定する）。
 * 同期スクリプト側の検証ゲート（MAX_MUSIC_DECREASE）と同じ考え方。
 *
 * 終了コード: 0=合格、1=検証で問題を検出
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// プレイヤー形式の21キー（同期スクリプトの PLAYER_KEYS と同じ並び）
const PLAYER_KEYS = [
  'id', 'assetbundleName', 'title', 'pronunciation', 'vocals', 'unit',
  'categories', 'time', 'currentTime', 'levels', 'lyricist', 'composer',
  'arranger', 'event', 'releaseAt', 'basePoint', 'originalLink',
  'isNewlyWrittenMusic', 'isFullLength', 'collaboration',
  'isLimitedTimeMusic',
];
const LYRICS_KEYS = ['id', 'name', 'pronunciation', 'releaseAt', 'fullLyrics'];
const MAX_DECREASE = 10;
const MAX_REPORT = 50;

const problems = [];
function problem(message) {
  if (problems.length < MAX_REPORT) problems.push(message);
}

function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function isNonEmptyString(value) {
  return typeof value === 'string' && value.length > 0;
}
function hasExactKeys(obj, keys) {
  const actual = Object.keys(obj);
  return actual.length === keys.length && keys.every((k) => k in obj);
}
function loadJson(path, label) {
  let text;
  try {
    text = readFileSync(path, 'utf-8');
  } catch (e) {
    problem(`${label}を読み込めません: ${e.message}`);
    return null;
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    problem(`${label}がJSONとして読めません: ${e.message}`);
    return null;
  }
}

function validateMusic(music) {
  if (!Array.isArray(music)) {
    problem('music.jsonのトップレベルが配列ではありません');
    return new Set();
  }
  if (music.length === 0) {
    problem('music.jsonが空です');
    return new Set();
  }
  const ids = new Set();
  const bundleNames = new Set();
  music.forEach((row, i) => {
    const at = `music.json[${i}]`;
    if (!isObject(row)) {
      problem(`${at}がオブジェクトではありません`);
      return;
    }
    if (!hasExactKeys(row, PLAYER_KEYS)) {
      problem(`${at}のキーがプレイヤー形式の21キーと一致しません`);
      return;
    }
    // id（一意・正の整数。プレイヤーはidで楽曲を同一判定する）
    if (!Number.isInteger(row.id) || row.id <= 0) {
      problem(`${at}のidが正の整数ではありません: ${row.id}`);
    } else if (ids.has(row.id)) {
      problem(`${at}のidが重複しています: ${row.id}`);
    } else {
      ids.add(row.id);
    }
    // assetbundleName（ジャケットURLに使う。一意で空でないこと）
    if (!isNonEmptyString(row.assetbundleName)) {
      problem(`${at}のassetbundleNameが空、または文字列ではありません`);
    } else if (bundleNames.has(row.assetbundleName)) {
      problem(`${at}のassetbundleNameが重複しています: ${row.assetbundleName}`);
    } else {
      bundleNames.add(row.assetbundleName);
    }
    // 表示・検索に使う文字列
    if (!isNonEmptyString(row.title)) {
      problem(`${at}のtitleが空、または文字列ではありません`);
    }
    for (const key of ['pronunciation', 'lyricist', 'composer', 'arranger']) {
      if (typeof row[key] !== 'string') {
        problem(`${at}の${key}が文字列ではありません`);
      }
    }
    // vocals（1件以上必須。各要素は type / vo / assetbundleName を持つ）
    if (!Array.isArray(row.vocals) || row.vocals.length === 0) {
      problem(`${at}のvocalsが空、または配列ではありません`);
    } else {
      const vocalBundles = new Set();
      row.vocals.forEach((vocal, j) => {
        const vat = `${at}.vocals[${j}]`;
        if (!isObject(vocal)) {
          problem(`${vat}がオブジェクトではありません`);
          return;
        }
        for (const key of ['type', 'assetbundleName']) {
          if (!isNonEmptyString(vocal[key])) {
            problem(`${vat}の${key}が空、または文字列ではありません`);
          }
        }
        // voはInst.ver.では歌唱者がいないため空文字列が正しい形。文字列であることだけを見る
        if (typeof vocal.vo !== 'string') {
          problem(`${vat}のvoが文字列ではありません`);
        }
        if (isNonEmptyString(vocal.assetbundleName)) {
          if (vocalBundles.has(vocal.assetbundleName)) {
            problem(`${vat}のassetbundleNameが曲の中で重複しています: ${vocal.assetbundleName}`);
          }
          vocalBundles.add(vocal.assetbundleName);
        }
      });
    }
    // unit（フィルターとテーマで使う文字列の配列）
    if (!Array.isArray(row.unit) || row.unit.some((u) => !isNonEmptyString(u))) {
      problem(`${at}のunitが文字列の配列ではありません`);
    }
    // categories（文字列の配列）
    if (!Array.isArray(row.categories) || row.categories.some((c) => typeof c !== 'string')) {
      problem(`${at}のcategoriesが文字列の配列ではありません`);
    }
    // time / currentTime（長さ表示に使う数値）
    for (const key of ['time', 'currentTime']) {
      if (typeof row[key] !== 'number' || !Number.isFinite(row[key]) || row[key] < 0) {
        problem(`${at}の${key}が0以上の数値ではありません`);
      }
    }
    // levels（各要素に difficulty / playLevel / totalNotes があること）
    if (!Array.isArray(row.levels)) {
      problem(`${at}のlevelsが配列ではありません`);
    } else {
      row.levels.forEach((level, j) => {
        const lat = `${at}.levels[${j}]`;
        if (!isObject(level) || !isNonEmptyString(level.difficulty)
            || typeof level.playLevel !== 'number'
            || typeof level.totalNotes !== 'number') {
          problem(`${lat}にdifficulty / playLevel / totalNotesが揃っていません`);
        }
      });
    }
    // その他のキーの型（存在は21キーの一致で確認済み）
    for (const key of ['event', 'releaseAt', 'originalLink', 'collaboration']) {
      if (typeof row[key] !== 'string') {
        problem(`${at}の${key}が文字列ではありません`);
      }
    }
    // basePointは未設定の楽曲では空文字列になるため、数値または空文字列を許容する
    if (typeof row.basePoint !== 'number' && row.basePoint !== '') {
      problem(`${at}のbasePointが数値でも空文字列でもありません`);
    }
    for (const key of ['isNewlyWrittenMusic', 'isFullLength', 'isLimitedTimeMusic']) {
      if (typeof row[key] !== 'boolean') {
        problem(`${at}の${key}が真偽値ではありません`);
      }
    }
  });
  return ids;
}

function validateLyrics(lyrics, musicIds) {
  if (!Array.isArray(lyrics)) {
    problem('song-lyrics.jsonのトップレベルが配列ではありません');
    return;
  }
  if (lyrics.length === 0) {
    problem('song-lyrics.jsonが空です');
    return;
  }
  const ids = new Set();
  lyrics.forEach((row, i) => {
    const at = `song-lyrics.json[${i}]`;
    if (!isObject(row)) {
      problem(`${at}がオブジェクトではありません`);
      return;
    }
    if (!hasExactKeys(row, LYRICS_KEYS)) {
      problem(`${at}のキーが5キー（id / name / pronunciation / releaseAt / fullLyrics）と一致しません`);
      return;
    }
    if (!Number.isInteger(row.id) || row.id <= 0) {
      problem(`${at}のidが正の整数ではありません: ${row.id}`);
    } else {
      if (ids.has(row.id)) {
        problem(`${at}のidが重複しています: ${row.id}`);
      }
      ids.add(row.id);
      // 歌詞はidでmusic.json側の楽曲と対応付けるため、対応先が必要
      if (!musicIds.has(row.id)) {
        problem(`${at}のidに対応する楽曲がmusic.jsonにありません: ${row.id}`);
      }
    }
    for (const key of ['name', 'pronunciation', 'releaseAt']) {
      if (typeof row[key] !== 'string') {
        problem(`${at}の${key}が文字列ではありません`);
      }
    }
    if (!Array.isArray(row.fullLyrics) || row.fullLyrics.length === 0
        || row.fullLyrics.some((line) => typeof line !== 'string')) {
      problem(`${at}のfullLyricsが文字列の配列ではありません`);
    }
  });
}

function main() {
  const baselinePath = process.argv[2];
  const music = loadJson(join(ROOT, 'music.json'), 'music.json');
  const lyrics = loadJson(join(ROOT, 'song-lyrics.json'), 'song-lyrics.json');
  if (music === null || lyrics === null) {
    for (const p of problems) console.error(`NG: ${p}`);
    process.exit(1);
  }
  const musicIds = validateMusic(music);
  validateLyrics(lyrics, musicIds);

  // 基準との比較（楽曲数の急減チェック。同期側ゲートと同じ許容幅）
  if (baselinePath) {
    const baseline = loadJson(baselinePath, '基準music.json');
    if (Array.isArray(baseline)) {
      const decreased = baseline.length - music.length;
      if (decreased > MAX_DECREASE) {
        problem(`楽曲数が基準の${baseline.length}曲から${music.length}曲へ`
          + `${decreased}件減っています（許容は${MAX_DECREASE}件以内）`);
      }
    }
  }

  if (problems.length > 0) {
    for (const p of problems) console.error(`NG: ${p}`);
    console.error(`検証に失敗しました（${problems.length}件の問題）`);
    process.exit(1);
  }
  console.log(`検証OK: music.json ${music.length}曲、song-lyrics.json ${lyrics.length}件`);
}

main();

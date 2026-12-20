// Quest definitions (batch 4, FROZEN order — user 2026-12-19): twelve puzzles told by the
// quest-house villager, one at a time. The first one (star) is a forced tutorial handed out
// the moment the prologue air wall dissolves; the other eleven unlock strictly in order.
//
// TEXT IS NO LONGER HARDCODED HERE. All titles / villagerSay / hint strings live in
// game/locales/zh-CN.js and en-US.js, keyed as `quest.<id>.title|say|hint`.
// The three fields below are getters that read the active locale on every access, so
// switching language (i18n.setLocale) updates the quest bar and dialogs immediately.
//
// type → progress source (quest.js v2):
//   star     : night-only floating star cut-outs placed by quest.js, counted via progress.collect
//   scrap    : progress.scrapCounts[kind] (scraps.js scatter + pickup)
//   explored : progress.cellCount() increment since acceptance
//   fish     : progress.scrapCounts.fish (fishing.js lands via progress.collect)
//   lantern  : progress.lanternCount() increment since acceptance
//   bring    : a FOLLOWING animal of the given art/spec walked to the villager (delivered per animal)
//   touch    : walk close to N different animals of the species (touch detection in quest.js)
//   pearl    : state.underwater.stats().pearls (undersea pearls; handed out / delivered by the
//              mermaid at the Dragon Palace, NOT the surface granny — still the same chain / UI)
import { t } from './i18n.js';

/** Wrap raw quest data with locale-backed text getters. */
function defineQuest(data) {
  const prefix = `quest.${data.id}`;
  return Object.defineProperties(data, {
    title:       { enumerable: true, get: () => t(`${prefix}.title`) },
    villagerSay: { enumerable: true, get: () => t(`${prefix}.say`) },
    hint:        { enumerable: true, get: () => t(`${prefix}.hint`) },
  });
}

export const QUESTS = [
  defineQuest({ id: 'star5',      type: 'star',     need: 5, forced: true }),
  defineQuest({ id: 'leaf5',      type: 'scrap',    kind: 'leaf',      need: 5 }),
  defineQuest({ id: 'explored20', type: 'explored', need: 20 }),
  defineQuest({ id: 'petal7',     type: 'scrap',    kind: 'petal',     need: 7 }),
  defineQuest({ id: 'fish6',      type: 'fish',     need: 6 }),
  defineQuest({ id: 'blackcat',   type: 'bring',    bring: { species: 'cat', art: 'cat_black' }, need: 1 }),
  defineQuest({ id: 'feather6',   type: 'scrap',    kind: 'feather',   need: 6 }),
  defineQuest({ id: 'lantern3',   type: 'lantern',  need: 3 }),
  defineQuest({ id: 'dog2',       type: 'bring',    bring: { species: 'dog', art: 'dog' }, need: 2 }),
  defineQuest({ id: 'snowflake5', type: 'scrap',    kind: 'snowflake', need: 5 }),
  defineQuest({ id: 'shell6',     type: 'scrap',    kind: 'shell',     need: 6 }),
  defineQuest({ id: 'camel2',     type: 'touch',    bring: { species: 'camel' }, need: 2 }),
  // 13th task (2026-12-21): continuous chain continues into the undersea world. Mermaid NPC.
  defineQuest({ id: 'pearl5',     type: 'pearl',    need: 5, npc: 'mermaid' }),
];

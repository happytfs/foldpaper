// Quest definitions (batch 4, FROZEN order — user 2026-12-19): twelve puzzles told by the
// quest-house villager, one at a time. The first one (star) is a forced tutorial handed out
// the moment the prologue air wall dissolves; the other eleven unlock strictly in order.
//
// type → progress source (quest.js v2):
//   star     : night-only floating star cut-outs placed by quest.js, counted via progress.collect
//   scrap    : progress.scrapCounts[kind] (scraps.js scatter + pickup)
//   explored : progress.cellCount() increment since acceptance
//   fish     : progress.scrapCounts.fish (fishing.js lands via progress.collect)
//   lantern  : progress.lanternCount() increment since acceptance
//   bring    : a FOLLOWING animal of the given art/spec walked to the villager (delivered per animal)
//   touch    : walk close to N different animals of the species (touch detection in quest.js)
export const QUESTS = [
  {
    id: 'star5', type: 'star', need: 5, forced: true,
    title: '收集 5 枚星星',
    villagerSay: '是来给我送材料的吗？来得正好——昨夜风把纸星星吹散了一地。只有夜里它们才会发亮，按 N 切换到夜晚，帮我捡回 5 枚星星吧。',
    hint: '按 N 切换到夜晚，收集 5 枚发光的星星',
  },
  {
    id: 'leaf5', type: 'scrap', kind: 'leaf', need: 5,
    title: '收集 5 片树叶',
    villagerSay: '书页南边的草地上落了不少压平的树叶，帮我捡 5 片回来，我想给新的一页做衬底。',
    hint: '在草原上寻找并拾取 5 片树叶',
  },
  {
    id: 'explored20', type: 'explored', need: 20,
    title: '探索 20 块新地皮',
    villagerSay: '这本书还薄得很。去把没翻开的地方翻开吧——再为我探索 20 块新地皮，书页越厚，故事才越好看。',
    hint: '探索 20 块未到过的地皮',
  },
  {
    id: 'petal7', type: 'scrap', kind: 'petal', need: 7,
    title: '收集 7 朵花瓣',
    villagerSay: '花田那边风一吹，压平的花瓣落了满地。替我采 7 朵回来，我想泡一壶花茶。',
    hint: '在花田寻找并拾取 7 朵花瓣',
  },
  {
    id: 'fish6', type: 'fish', need: 6,
    title: '钓上 6 条鱼',
    villagerSay: '晚饭的鱼还没着落呢。森林的池塘边有鱼竿——站稳了，等浮子沉下去再收线，钓 6 条回来。',
    hint: '在森林的池塘边钓 6 条鱼',
  },
  {
    id: 'blackcat', type: 'bring', bring: { species: 'cat', art: 'cat_black' }, need: 1,
    title: '带来一只黑色的猫',
    villagerSay: '听说有一只黑猫在附近游荡……你在它身边静静地站一会儿，它就会跟着你走。把它带到我面前来，我想看看它。',
    hint: '在黑猫旁驻足让它跟随，再带到村民面前',
  },
  {
    id: 'feather6', type: 'scrap', kind: 'feather', need: 6,
    title: '收集 6 根羽毛',
    villagerSay: '松林里的猫头鹰换毛了，掉了好些羽毛。帮我捡 6 根回来——它们落在这片针叶林的地皮上。',
    hint: '在松林寻找并拾取 6 根羽毛',
  },
  {
    id: 'lantern3', type: 'lantern', need: 3,
    title: '点亮 3 盏灯',
    villagerSay: '夜路难走。书页上散落着几盏纸灯笼，替我把它们点亮——凑够 3 盏，夜里就亮堂了。',
    hint: '点亮 3 盏灯笼',
  },
  {
    id: 'dog2', type: 'bring', bring: { species: 'dog', art: 'dog' }, need: 2,
    title: '带来两只狗',
    villagerSay: '我这里有两份狗饼干，可狗只有一只来过。帮我把两只狗都带来吧——一只一只来，别让它们打起来。',
    hint: '驻足让狗跟随，带到村民面前（分两次交付）',
  },
  {
    id: 'snowflake5', type: 'scrap', kind: 'snowflake', need: 5,
    title: '收集 5 片雪花',
    villagerSay: '雪原就在那一头，冷得很，但雪做的纸雪花是最好的书签。替我捡 5 片回来。',
    hint: '前往雪原，收集 5 片纸雪花',
  },
  {
    id: 'shell6', type: 'scrap', kind: 'shell', need: 6,
    title: '收集 6 个贝壳',
    villagerSay: '沙丘背后埋着远古的贝壳——是这片纸海留下的。带 6 个回来，我要把它们嵌进书脊。',
    hint: '前往沙漠，收集 6 个化石贝壳',
  },
  {
    id: 'camel2', type: 'touch', bring: { species: 'camel' }, need: 2,
    title: '碰触 2 只骆驼',
    villagerSay: '最后一件事：沙漠里的骆驼认生，谁先摸到它们的头，谁就是它们的主人。去摸摸 2 只骆驼，让它们记住你的味道。',
    hint: '前往沙漠，轻触 2 只不同的骆驼',
  },
];

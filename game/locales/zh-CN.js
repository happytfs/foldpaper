// 简体中文语言包（默认语言）。
// 修改任务文案只需改这个文件；key 不要随便改，代码里按 key 引用。
// {n} / {cur} / {need} / {hint} / {title} 是占位符，运行时由代码替换。
export const zhCN = {
  // ---- 引导阶段（任务栏标题 / 进度）-------------------------------------------------------
  'quest.keys.title': '找到五个水晶钥匙破除迷雾',
  'quest.granny.title': '寻找材料收集婆婆',
  'quest.granny.progress': '去房屋旁找她',
  'quest.done.title': '十二段故事都已收集',
  'quest.done.progress': '龙宫城似乎发来了请求，请通过传送门进入海底世界',
  'quest.wait.title': '完成序章后，新的委托将会到来',
  'quest.wait.progress': '回到收集屋的婆婆身边',

  // ---- 对话框 / 按钮 / 提示语 ---------------------------------------------------------------
  'quest.bar.cap': '当前任务',
  'quest.dialog.name': '收集屋的婆婆',
  'quest.btn.go': '好的，我去找',
  'quest.btn.accept': '接受',
  'quest.btn.decline': '拒绝',
  'quest.btn.deliver': '交付',
  'quest.btn.ok': '知道了',
  'quest.cue.granny': '材料收集婆婆似乎有话要对我说',
  'quest.hint.house': '是来给我送材料的吗？',
  'quest.say.decline': '那真是可惜啊……',
  'quest.say.deliverPartial': '收到了！不过还差 {n} 只呢。',
  'quest.say.deliverDone': '{title}——让我看看……都齐了！太棒了，这本书又厚了一页。',
  'quest.say.ongoing': '{hint}。我等着呢。',
  'quest.progress.bring': '{cur} / {need}（带来后到村民处交付）',

  // ---- 十二个任务 ---------------------------------------------------------------------------
  // 每个任务三个 key：title（任务栏标题）、say（婆婆台词）、hint（进行中提示）
  'quest.star5.title': '收集 5 枚星星',
  'quest.star5.say': '是来给我送材料的吗？来得正好——昨夜风把纸星星吹散了一地。只有夜里它们才会发亮，按 N 切换到夜晚，帮我捡回 5 枚星星吧。',
  'quest.star5.hint': '按 N 切换到夜晚，收集 5 枚发光的星星',

  'quest.leaf5.title': '收集 5 片树叶',
  'quest.leaf5.say': '书页南边的草地上落了不少压平的树叶，帮我捡 5 片回来，我想给新的一页做衬底。',
  'quest.leaf5.hint': '在草原上寻找并拾取 5 片树叶',

  'quest.explored20.title': '探索 20 块新区域',
  'quest.explored20.say': '这本书还薄得很。去把没翻开的地方翻开吧——再为我探索 20 块新区域，书页越厚，故事才越好看。',
  'quest.explored20.hint': '探索 20 块未到过的区域',

  'quest.petal7.title': '收集 7 朵花瓣',
  'quest.petal7.say': '花田那边风一吹，压平的花瓣落了满地。替我采 7 朵回来，我想泡一壶花茶。',
  'quest.petal7.hint': '在花田寻找并拾取 7 朵花瓣',

  'quest.fish6.title': '钓上 6 条鱼',
  'quest.fish6.say': '晚饭的鱼还没着落呢。森林的池塘边有鱼竿——站稳了，等浮子沉下去再收线，钓 6 条回来。',
  'quest.fish6.hint': '在森林的池塘边钓 6 条鱼',

  'quest.blackcat.title': '带来一只黑色的猫',
  'quest.blackcat.say': '听说有一只黑猫在附近游荡……你在它身边静静地站一会儿，它就会跟着你走。把它带到我面前来，我想看看它。',
  'quest.blackcat.hint': '在黑猫旁驻足让它跟随，再带到村民面前',

  'quest.feather6.title': '收集 6 根羽毛',
  'quest.feather6.say': '松林里的猫头鹰换毛了，掉了好些羽毛。帮我捡 6 根回来——它们落在这片针叶林的区域上。',
  'quest.feather6.hint': '在松林寻找并拾取 6 根羽毛',

  'quest.lantern3.title': '点亮 3 盏灯',
  'quest.lantern3.say': '夜路难走。书页上散落着几盏纸灯笼，替我把它们点亮——凑够 3 盏，夜里就亮堂了。',
  'quest.lantern3.hint': '点亮 3 盏灯笼',

  'quest.dog2.title': '带来两只狗',
  'quest.dog2.say': '我这里有两份狗饼干，可狗只有一只来过。帮我把两只狗都带来吧——一只一只来，别让它们打起来。',
  'quest.dog2.hint': '驻足让狗跟随，带到村民面前（分两次交付）',

  'quest.snowflake5.title': '收集 5 片雪花',
  'quest.snowflake5.say': '雪原就在那一头，冷得很，但雪做的纸雪花是最好的书签。替我捡 5 片回来。',
  'quest.snowflake5.hint': '前往雪原，收集 5 片纸雪花',

  'quest.shell6.title': '收集 6 个贝壳',
  'quest.shell6.say': '沙丘背后埋着远古的贝壳——是这片纸海留下的。带 6 个回来，我要把它们嵌进书脊。',
  'quest.shell6.hint': '前往沙漠，收集 6 个化石贝壳',

  'quest.camel2.title': '碰触 2 只骆驼',
  'quest.camel2.say': '最后一件事：沙漠里的骆驼认生，谁先摸到它们的头，谁就是它们的主人。去摸摸 2 只骆驼，让它们记住你的味道。',
  'quest.camel2.hint': '前往沙漠，轻触 2 只不同的骆驼',

  // ---- 设置菜单 ------------------------------------------------------------------------------
  'menu.title': '设置',
  'menu.hint': '选择左侧条目进行设置',
  'menu.language': '语言设置',
  'menu.quality': '画面质量',
  'menu.music': '音乐设置',
  'menu.exit': '返回标题',
  'menu.exitBtn': '保存并返回标题',
  'menu.close': '关闭',
  'menu.q.low': '低',
  'menu.q.med': '中',
  'menu.q.high': '高',
  'menu.music.on': '开',
  'menu.music.off': '关',

  // In-game floating hints / toasts
  'toast.keyPickup': '拾起水晶钥匙（{n}/{need}）',
  'toast.prologueDone': '序章完成——空气墙消散了，整个世界向你展开',
  'toast.collectKeys': '收集5枚水晶可解锁更广阔的空间',
  'toast.petFollow': '驻足可以令宠物跟随',
  'toast.portalToSea': '走进贝壳传送门 · 前往海底世界',
  'toast.portalToSurface': '走进贝壳传送门 · 返回原世界',
  'toast.fishPerfect': '完美！',
  'toast.fishCaught': '钓到了{name}{tag}',
  'toast.fishSpot': '湖边 · 按 F 或点钓钮抛竿',
  'fish.koi': '锦鲤',
  'fish.carp': '青鱼',
  'fish.perch': '金鲈',
  'fish.icefish': '冰鱼',

  // Undersea pearl quest (2026-12-21) — the 13th task in the SAME continuous chain,
  // handed out and delivered by the mermaid at the Dragon Palace (same dialog UI as granny).
  'quest.dialog.mermaid': '龙宫城 · 人鱼向导',
  'quest.pearl5.title': '寻找珍珠',
  'quest.pearl5.say': '欢迎来到海底世界！龙宫城的盛典即将开始，可惜我的珍珠项链还没做好，可以帮我找来5个珍珠吗？',
  'quest.pearl5.hint': '在海底寻找散落的珍珠',
  'quest.pearl5.ongoing': '珍珠项链还差一些呢，在海底找到散落的珍珠，带回来给我吧。',
  'quest.pearl5.ready': '你找到5颗珍珠了！把它们交给我吧。',
  'quest.pearl5.deliver': '太好了，项链做好了，盛典可以开始了！谢谢你，旅人。',
  'quest.pearl5.guide': '龙宫城似乎发来了请求，请通过传送门进入海底世界',
  'quest.pearl5.after': '海底的盛典已经落下帷幕，故事仍在继续。',
};

/* 创造模式图标的静态像素数据。无 DOM/Three.js/游戏状态依赖。
 * R34：凋灵三键从 wonder_r34_wither 动态展开（ICON 对象是纯数据无依赖——保持本文件静态性由挂接脚本展开，见下）。 */
import { WITHER_TALISMAN_ICON, NETHER_STAR_ICON, SKULL_WITHER_ICON } from '../wonders/wonder_r34_wither';
import { BEACON_ICON } from '../wonders/wonder_r35_beacon';
export type PixelMap = string[];
export const ITEM_MAPS: Record<string, PixelMap> = {
  sword: [
    '..........Xx',
    '.........XXx',
    '........XXxo',
    '.......XXxo.',
    '......XXxo..',
    '.....XXxo...',
    '.G..XXxo....',
    '.GG.XXo.....',
    '..HGXo......',
    '..HHG.......',
    '.HHH........',
    '.HH.........',
  ],
  // 第5波矛（官方 Mounts of Mayhem /w/Spear）：细矛头 + 长杆（X/x = 材质矛头、H = 杆），斜置同剑
  spear: [
    '..........Xx',
    '.........XXx',
    '........XXX.',
    '.......XXx..',
    '......XXx...',
    '.....XX.....',
    '....Hx......',
    '...HH.......',
    '..HH........',
    '.HH.........',
    'HH..........',
    '............',
  ],
  pick: [
    '...XXXXXX...',
    '.XXxxxxxXX..',
    'XX..ooo.xXXX',
    'X...oHo..xxX',
    '....oH...xX.',
    '...oH.....X.',
    '..oH........',
    '.oH.........',
    'oHo.........',
    '.H..........',
  ],
  axe: [
    '..XXXXX.....',
    '.XXXXXXX....',
    '.XXxxxXX....',
    '.XX..oXX....',
    '.XX..oH.....',
    '....oH......',
    '...oH.......',
    '..oH........',
    '.oH.........',
    'oH..........',
  ],
  shovel: [
    '.........XX.',
    '........XXXX',
    '.......HXXXx',
    '......H.XXo.',
    '.....H......',
    '....H.......',
    '...H........',
    '..H.........',
    '.H..........',
    'H...........',
  ],
  helmet: [
    '...XXXXXX...',
    '..XXXXXXXX..',
    '.XXXXXXXXXX.',
    '.XXxxxxXXXx.',
    '.XXXooooXXX.',
    '.XXo....oXX.',
    '.XX......XX.',
  ],
  apple: [
    '.....H......',
    '....HH..L...',
    '.....H.LL...',
    '..XX.HXXX...',
    '.XXXXXXXXX..',
    '.XxXXXXXXX..',
    'XxXXXXXXXXX.',
    'XxXXXXXXXXX.',
    'XXXXXXXXXXX.',
    '.XXXXXXXXX..',
    '..XXXXXXX...',
    '...XX.XX....',
  ],
  seeds: [
    '..X...X.....',
    '.x.X.x.X.X..',
    '..X...X...X.',
    '.X..X...X...',
    '...X..X..X..',
    '.X...X..X.x.',
    '..X...X...X.',
  ],
  bow: [
    '........XS..',
    '...XXX..S...',
    '.XXX....S...',
    '.XX.....S...',
    'XX......S...',
    'X.......S...',
    'X.......S...',
    'XX......S...',
    '.XX.....S...',
    '...XXX..S...',
    '........XS..',
    '............',
  ],
  /* —— D89 弩 / 绊线钩（官方 Crossbow / Tripwire Hook）—— */
  crossbow: [
    '............',
    '.X........X.',
    '.XX......XX.',
    '..XXXXXXXX..',
    '.....XX.....',
    '.....XX.....',
    '....XHX.....',
    '....XH......',
    '...XH.......',
    '...H........',
    '..H.........',
    '............',
  ],
  repeater: [
    '............',
    '..XXXXXXXX..',
    '..X......X..',
    '..X.XXXX.X..',
    '..X..XX..X..',
    '..X.XXXX.X..',
    '..X..XX..X..',
    '..X......X..',
    '..X..XX..X..',
    '..XXXXXXXX..',
    '............',
    '............',
  ],
  cookie: [
    '............',
    '............',
    '...XXXXXX...',
    '..XXddddXX..',
    '..XdooddXX..',
    '..XdooddXX..',
    '..XXddddXX..',
    '...XXXXXX...',
    '............',
    '............',
    '............',
    '............',
  ],
  enderEye: [
    '............',
    '............',
    '...XXXXXX...',
    '..XXeeeeXX..',
    '..XeEEEEeX..',
    '..XeEooEeX..',
    '..XeEooEeX..',
    '..XeEEEEeX..',
    '..XXeeeeXX..',
    '...XXXXXX...',
    '............',
    '............',
  ],
  wonderCompass: [
    '................',
    '....XXXXXXXX....',
    '...XXXxNNxXXX...',
    '..XXxxxNNxxxXX..',
    '.XXxxxNNNNxxxXX.',
    '.XXxxxNNNNxxxXX.',
    '.XxxxxNNNNxxxxX.',
    '.XxxxxxooxxxxxX.',
    '.XxxxxxooxxxxxX.',
    '.XxxxxxxxxxxxxX.',
    '.XXxxxxxxxxxxXX.',
    '.XXxxxxxxxxxxXX.',
    '..XXxxxxxxxxXX..',
    '...XXXxxxxXXX...',
    '....XXXXXXXX....',
    '................',
  ], // R28 奇观罗盘（来自 wonder_r28_compass.ts，主线程贴入）
  totem: [
    '............',
    '.....XX.....',
    '....XxxX....',
    '...XxXxXx...',
    '...XxoXoX...',
    '...XxXXXx...',
    '....XxxX....',
    '.....XX.....',
    '....HxxH....',
    '............',
    '............',
    '............',
  ],
  minecart: [
    '............',
    '.XXXXXXXXXX.',
    '.XxxxxxxxxX.',
    '.XxxxxxxxxX.',
    '.XXXXXXXXXX.',
    '............',
    '..o......o..',
    '.ooo....ooo.',
    '..o......o..',
    '............',
    '............',
    '............',
  ],
  comparator: [
    '............',
    '..XXXXXXXX..',
    '..XxxxxxxX..',
    '..Xxo..oxX..',
    '..Xxo..oxX..',
    '..XxxxxxxX..',
    '..XxxxxxxX..',
    '..XxxoxxxX..',
    '..XxxoxxxX..',
    '..XXXXXXXX..',
    '............',
    '............',
  ],
  tripwireHook: [
    '............',
    '..XXXXXXXX..',
    '..X......X..',
    '..X..XX..X..',
    '..X..XX..X..',
    '...X.XX.X...',
    '.....XX.....',
    '.....HX.....',
    '.....HX.....',
    '....HX......',
    '....X.......',
    '............',
  ],
  /* —— 扩展物品（官方 Wiki 分类）—— */
  coal: [
    '............',
    '....XXX.....',
    '...XxXXX....',
    '..XXXXXXx...',
    '..XXxXXXX...',
    '..XXXXXXX...',
    '...XXxXXx...',
    '...XXXXXX...',
    '....XxXX....',
    '.....XX.....',
    '............',
    '............',
  ],
  bread: [
    '............',
    '.......XX...',
    '.....XXxXX..',
    '....XxHXXX..',
    '...XXHXXXXo.',
    '..XXXXXXXXo.',
    '..XXXXXXXo..',
    '.oXXXXXXo...',
    '.oXXXXXo....',
    '..ooooo.....',
    '............',
    '............',
  ],
  meat: [
    '............',
    '...XXXXX....',
    '..XXxxxXX...',
    '.XXxHHxXXX..',
    '.XXxxHxxxxo.',
    '.XXxxxXXXXo.',
    '..XXxXXXXo..',
    '...XXXXXo...',
    '............',
    '............',
    '............',
    '............',
  ],
  gapple: [
    '......L.....',
    '.....LL.....',
    '....XXXX....',
    '...XxXXXX...',
    '..XXxXXXXX..',
    '..XXXXXXXX..',
    '..XXXXXXXX..',
    '..XXxXXXXX..',
    '...XXXXXX...',
    '....XXXX....',
    '............',
    '............',
  ],
  carrot: [
    '............',
    '.......LL...',
    '......LXL...',
    '.....XX.....',
    '....XXx.....',
    '...XXx......',
    '..XXx.......',
    '..XX........',
    '.XX.........',
    '.X..........',
    '............',
    '............',
  ],
  potato: [
    '............',
    '............',
    '....XXXX....',
    '..XXxXXXo...',
    '.XXxXXXXXXo.',
    '.XXXXXXXXXo.',
    '.XXxXXXxXXo.',
    '.XXXXXXXXXo.',
    '..XXXXXXXo..',
    '...XXXXXo...',
    '....oooo....',
    '............',
  ],
  fish: [
    '............',
    '............',
    '...XXXXX....',
    '..XKXXXXXX..',
    '.XXXXXXXXXK.',
    '.XXXXXXXXXK.',
    '..XxXXXXXX..',
    '...XXXXX....',
    '............',
    '............',
    '............',
    '............',
  ],
  snowball: [
    '............',
    '....XXX.....',
    '...XxXXX....',
    '..XXxXXXX...',
    '..XXXXXXX...',
    '..XXXXXXXx..',
    '...XXXXXX...',
    '....XXXX....',
    '............',
    '............',
    '............',
    '............',
  ],
  egg: [
    '............',
    '.....Xx.....',
    '....XxX.....',
    '....XXXX....',
    '...XXxXXX...',
    '...XXXXXX...',
    '...XXxXXX...',
    '...XXXXXX...',
    '....XXXX....',
    '............',
    '............',
    '............',
  ],
  pearl: [
    '............',
    '....XXXX....',
    '...XxXXXK...',
    '..XXxXXXXK..',
    '..XXXXXXXK..',
    '..XXxXXXXK..',
    '..XXXXXXXK..',
    '...XXXXXK...',
    '....XXXX....',
    '............',
    '............',
    '............',
  ],
  feather: [
    '..........X.',
    '.........Xx.',
    '.......XXx..',
    '.....XXxx...',
    '....XXxx....',
    '...XXxx.....',
    '..XXxx......',
    '.XXx........',
    '.XG.........',
    'G...........',
    '............',
    '............',
  ],
  shears: [
    '............',
    '.XX.....XX..',
    '.XXX...XXX..',
    '..XXX.XXX...',
    '...XX.XX....',
    '...XX.XX....',
    '..HH...HH...',
    '..HH...HH...',
    '............',
    '............',
    '............',
    '............',
  ],
  rod: [
    '............',
    '.........XX.',
    '........XX..',
    '.......XX...',
    '......XX....',
    '.....XX.....',
    '..S.XX......',
    '...SX.......',
    '...S........',
    '...S........',
    '...SK.......',
    '............',
  ],
  bucket: [
    '............',
    '.XXXXXXXXXX.',
    '.Xo......Xx.',
    '.XX.....XX..',
    '..XX...XX...',
    '..XX...XX...',
    '...XX.XX....',
    '...XX.XX....',
    '....XXX.....',
    '....XXX.....',
    '............',
    '............',
  ],
  bucketW: [
    '............',
    '.XXXXXXXXXX.',
    '.XoWWWWWWXx.',
    '.XXWWWWWWX..',
    '..XX...XX...',
    '..XX...XX...',
    '...XX.XX....',
    '...XX.XX....',
    '....XXX.....',
    '....XXX.....',
    '............',
    '............',
  ],
  chestplate: [
    '............',
    '.XXX....XXX.',
    '.XXXX..XXXX.',
    '.XXX....XXX.',
    '.XXXXXXXXXX.',
    '.XXxXXXXxXX.',
    '.XXXXXXXXXX.',
    '.XXXXXXXXXX.',
    '..XXXXXXXX..',
    '..XXXXXXX...',
    '............',
    '............',
  ],
  leggings: [
    '............',
    '..XXX..XXX..',
    '..XXXX.XXXX.',
    '..XXXX.XXXX.',
    '..XXXX.XXXX.',
    '..XXX..XXX..',
    '..XXX..XXX..',
    '..XXX..XXX..',
    '..XXX..XXX..',
    '..XX....XX..',
    '............',
    '............',
  ],
  // R86 马铠：马背鞍垫轮廓（上缘双扣 + 下摆弧线）——与胸甲图标区分
  horseArmor: [
    '............',
    '..XX....XX..',
    '..XXX..XXX..',
    '.XXXXXXXXXX.',
    '.XXXXXXXXXX.',
    '.XXxXXXXxXX.',
    '.XXXXXXXXXX.',
    '..XXXXXXXX..',
    '...XXXXXX...',
    '....XXXX....',
    '............',
    '............',
  ],
  boots: [
    '............',
    '............',
    '.XXX....XXX.',
    '.XXXX..XXXX.',
    '.XXXX..XXXX.',
    '.XXXX..XXXX.',
    '.XXXX..XXXX.',
    '.XXXXXXXXXX.',
    '.XXXXXXXXXX.',
    '............',
    '............',
    '............',
  ],
  bone: [
    '..........X.',
    '.........XX.',
    '.XX.....XXx.',
    '.XXX...XXXx.',
    '..XXX.XXXx..',
    '...XXXXXx...',
    '....XXXx....',
    '...XXXXXx...',
    '..XXX.XXXx..',
    '.XX.....Xx..',
    '............',
    '............',
  ],
  /* —— 熔炉配套物品 —— */
  ingot: [
    '............',
    '............',
    '............',
    '...XXXXXX...',
    '..XxXXXXXX..',
    '.XXXXXXXXXo.',
    '.XXXXXXXXo..',
    '..XXXXXXo...',
    '..ooooooo...',
    '............',
    '............',
    '............',
  ],
  stick: [
    '..........X.',
    '.........XX.',
    '........Xx..',
    '.......XX...',
    '......XX....',
    '.....Xx.....',
    '....XX......',
    '...XX.......',
    '..Xx........',
    '.XX.........',
    '.X..........',
    '............',
  ],
  meatRaw: [
    '............',
    '...XXXXX....',
    '..XXxxxXX...',
    '.XXxHHxXXX..',
    '.XXxxHxxxxo.',
    '.XXxxxXXXXo.',
    '..XXxXXXXo..',
    '...XXXXXo...',
    '............',
    '............',
    '............',
    '............',
  ],
  fishCooked: [
    '............',
    '............',
    '...XXXXX....',
    '..XKXXXXXX..',
    '.XXXXXXXXXK.',
    '.XXXXXXXXXK.',
    '..XxXXXXXX..',
    '...XXXXX....',
    '............',
    '............',
    '............',
    '............',
  ],
  /* —— 矿物材料（钻石 / 绿宝石宝石切面）—— */
  gem: [
    '............',
    '....XXXX....',
    '...XxXXXo...',
    '..XXxXXXXo..',
    '.XXXXXXXXXo.',
    '..XXXXXXXo..',
    '...XXXXXo...',
    '....XXXo....',
    '.....Xo.....',
    '............',
    '............',
    '............',
  ],
  /* —— 第三轮 30 天（D63+）：盾/拴绳/奶桶/蜘蛛眼/发酵蛛眼/画 —— */
  shield: [
    '............',
    '.XXXXXXXXXX.',
    '.XOooooooOX.',
    '.XOooooooOX.',
    '.XOooooxxOX.',
    '.XOooooxxOX.',
    '.XOooooooOX.',
    '.XOooooooOX.',
    '..XOooooOX..',
    '...XOooOX...',
    '....XOOX....',
    '.....XX.....',
  ],
  lead: [
    '............',
    '.XX.........',
    '.ooX........',
    '..ooX.......',
    '...ooX......',
    '....ooX.....',
    '.....ooX....',
    '......ooX...',
    '.......ooX..',
    '........oo..',
    '............',
    '............',
  ],
  painting: [
    '............',
    '.XXXXXXXXXX.',
    '.XSSSSSSSSX.',
    '.XSSSYYSSSX.',
    '.XSSSYYSSSX.',
    '.XSSSSSSSSX.',
    '.XGGGGGGGGX.',
    '.XGGGGGGGGX.',
    '.XooooooooX.',
    '.XXXXXXXXXX.',
    '............',
    '............',
  ],
  milkBucket: [
    '............',
    '.XXXXXXXXXX.',
    '.XoMMMMMMXx.',
    '.XXMMMMMMX..',
    '..XX...XX...',
    '..XX...XX...',
    '...XX.XX....',
    '...XX.XX....',
    '....XXX.....',
    '....XXX.....',
    '............',
    '............',
  ],
  spiderEye: [
    '............',
    '...XXXX.....',
    '..XooooX....',
    '.XooRRooX...',
    '.XoRRRRoX...',
    '.XoRPPRRoX..',
    '.XoRPPRRoX..',
    '.XoRRRRoX...',
    '..XooooX....',
    '...XXXX.....',
    '............',
    '............',
  ],
  fermEye: [
    '............',
    '...XXXX.....',
    '..XooooX....',
    '.XooRRooX...',
    '.XoRRRRoX...',
    '.XoRPPRRoX..',
    '.XoRPPRRoX..',
    '.XoRRRRoX...',
    '..XooooX....',
    '...XXXX.....',
    '............',
    '............',
  ],
  // R29 下界合金材料三键（装备复用现有 sword/pick/axe/shovel/hoe/helmet 等 kind 形状）
  alloyDebris: [
    '............',
    '..XXXxXX....',
    '.XoXXxXXX...',
    '.XxXXoXXXx..',
    '..XXXxXXoX..',
    '..XoXXxXXX..',
    '.XXxXXXoXX..',
    '.XXXxXXXX...',
    '..XXoXXx....',
    '............',
    '............',
    '............',
  ],
  alloyScrap: [
    '............',
    '..XX...XX...',
    '.XxXX.XXXx..',
    '.XXXX..XXX..',
    '..oXX...Xo..',
    '............',
    '....XX..XX..',
    '...XXXX.XXx.',
    '...XxXX.XXX.',
    '....XX...o..',
    '............',
    '............',
  ],
  alloyIngot: [
    '............',
    '............',
    '...XXXXXX...',
    '..XxXXXXXX..',
    '.XXxXXXXXXo.',
    '.XXXXXXXXXo.',
    '..XXXXXXGo..',
    '..oXXXXXo...',
    '...ooooo....',
    '............',
    '............',
    '............',
  ],
};
// 同图异色：金锭/铜锭复用锭形，绿宝石复用宝石切面
ITEM_MAPS.ingotG = ITEM_MAPS.ingot;
ITEM_MAPS.ingotC = ITEM_MAPS.ingot;
ITEM_MAPS.emerald = ITEM_MAPS.gem;
ITEM_MAPS.lapis = ITEM_MAPS.gem;
Object.assign(ITEM_MAPS, {
  bone: ['.........XX.','........XXX.','........Xx..','.......Xx...','......Xx....','.....Xx.....','....Xx......','...Xx.......','.XXXx.......','.XX.........','............','............'],
  rawIron: ITEM_MAPS.coal, rawGold: ITEM_MAPS.coal, rawCopper: ITEM_MAPS.coal,
  flint: ITEM_MAPS.coal, glowDust: ITEM_MAPS.seeds,
  wheatItem: ['..X.X.X.....','..xXxXx.....','...XXX......','..XxXxX.....','...XXX......','....H.......','....H.......','...HH.......','...H........','...H........','............','............'],
  book: ['............','...XXXXXX...','..XXXXXXX...','.XXXXXXXX...','.XSSSSSSX...','.XSSSSSSX...','.XSSSSSSX...','.XSSSSSSX...','.XXXXXXXX...','..XXXXXXX...','............','............'],
  string: ['............','...XXXX.....','..X....X....','..X.XX.X....','..X.X..X....','...X..X.....','......X.....','.....X......','...XX.......','..X.........','............','............'],
  arrow: ['.........XXX','.........XX.','........X.X.','.......H....','......H.....','.....H......','....H.......','.S.H........','..SH........','.HS.........','S..S........','............'],
  hoe: ['............','..XXXXXX....','.XXxxxxXX...','.XX....XX...','.......H....','......H.....','.....H......','....H.......','...H........','..H.........','............','............'],
  boneMeal: ['............','....XXXX....','...XxXXxX...','..XxXXXXxX..','..XXXXXXXX..','...XXXXXX...','....XXXX....','.....XX.....','............','............','............','............'],
});
// 烤马铃薯 / 毒马铃薯复用马铃薯轮廓，仅由 ITEM_TONES 换配色。
ITEM_MAPS.bakedPotato = ITEM_MAPS.potato;
ITEM_MAPS.poisonousPotato = ITEM_MAPS.potato;
// 羊肉 / 鸡肉复用生肉与熟肉轮廓，仅由 ITEM_TONES 换配色（羊肉更红、鸡肉更浅）。
ITEM_MAPS.muttonRaw = ITEM_MAPS.meatRaw;
ITEM_MAPS.muttonCooked = ITEM_MAPS.meat;
ITEM_MAPS.chickenRaw = ITEM_MAPS.meatRaw;
ITEM_MAPS.chickenCooked = ITEM_MAPS.meat;
// 附魔书：复用书的轮廓（书页染成淡紫以示附魔；ITEM_TONES.enchBook 提供配色）
ITEM_MAPS.enchBook = ITEM_MAPS.book;
// —— 第四轮批次 A（D104-108）——
// 三叉戟：三叉头 + 长柄；打火石：钢弧 + 燧石；附魔金苹果复用金苹果轮廓（紫光点示附魔）；
// 药水箭复用箭轮廓（箭头按药水色，itemTone 的 tippedArrow 分支处理）。
ITEM_MAPS.trident = [
  '.....X......',
  '..X..X..X...',
  '..X..X..X...',
  '..XxXXxX....',
  '.....X......',
  '.....H......',
  '.....H......',
  '.....H......',
  '.....H......',
  '.....H......',
  '.....H......',
  '............',
];
ITEM_MAPS.flintSteel = [
  '............',
  '....Xxxx....',
  '..XX....X...',
  '.X........X.',
  '.X.....X..X.',
  '.X....XX....',
  '.X...XX.....',
  '..XXXX......',
  '...HH.......',
  '...HH.......',
  '............',
  '............',
];
ITEM_MAPS.enchApple = ITEM_MAPS.gapple;
ITEM_MAPS.tippedArrow = ITEM_MAPS.arrow;
// 经验瓶：复用瓶/桶轮廓（青绿配色示经验；注意引用 bottle 别名之前的 bucket 原图，避免 undefined）
ITEM_MAPS.expBottle = ITEM_MAPS.bucket;
// —— 第四轮批次 C（D114-118）——
ITEM_MAPS.goldNugget = ITEM_MAPS.ingot;      // 金粒复用锭轮廓（小锭金色，ITEM_TONES 配色）
ITEM_MAPS.explorerMap = ITEM_MAPS.book;      // 探险家地图复用书轮廓（羊皮黄配色）
// 遗留边界补齐图标：铁链（双环）/ 蜜脾（六边形）/ 铁粒（锭轮廓）/ 火焰弹（煤球轮廓）/ 干燥恶魂
ITEM_MAPS.chain = [
  '....XX......',
  '...X..X.....',
  '...X..X.....',
  '....XX......',
  '...XX.......',
  '..X..X......',
  '..X..X......',
  '...XX.......',
  '....XX......',
  '...X..X.....',
  '...X..X.....',
  '....XX......',
];
ITEM_MAPS.trialKey = [
  '.....XXX....',
  '....XxxxX...',
  '....XxXxX...',
  '.....XXX....',
  '.....XxX....',
  '.....XxX....',
  '.....XxX....',
  '.....XxX....',
  '.....XXX....',
  '.....XxX....',
  '.....XXX....',
  '............',
];
ITEM_MAPS.honeycomb = [
  '...XXXX.....',
  '..XxxxxX....',
  '.XxxXXxxX...',
  '.XxX..XxX...',
  '.XxX..XxX...',
  '.XxxXXxxX...',
  '..XxxxxX....',
  '...XXXX.....',
  '............',
  '............',
  '............',
  '............',
];
ITEM_MAPS.ironNugget = ITEM_MAPS.ingot;
ITEM_MAPS.fireCharge = ITEM_MAPS.coal;
ITEM_MAPS.driedGhast = [
  '..XXXXXXXX..',
  '.XxxxxxxxxX.',
  '.XxoxxxxoxX.',
  '.XxxxxxxxxX.',
  '.XxxxxxxxxX.',
  '..XXXXXXXX..',
  '...X.X.X.X..',
  '...X.X.X.X..',
  '...X.X.X.X..',
  '............',
  '............',
  '............',
];
// R6-D（D182/183）：指南针（铁环 + 红针）/ 时钟（金环 + 表盘）
// R7-A（D193-198）：四鱼复用鱼形轮廓，配色区分；药水复用桶形（与既有药水一致）
ITEM_MAPS.fishSalmon = ITEM_MAPS.fish;
ITEM_MAPS.fishSalmonCooked = ITEM_MAPS.fish;
ITEM_MAPS.fishPuffer = ITEM_MAPS.fish;
ITEM_MAPS.fishTropical = ITEM_MAPS.fish;
ITEM_MAPS.potionWaterBreathing = ITEM_MAPS.bucket;
ITEM_MAPS.potionWaterBreathingExt = ITEM_MAPS.bucket;
ITEM_MAPS.potionNightVision = ITEM_MAPS.bucket;
ITEM_MAPS.potionNightVisionExt = ITEM_MAPS.bucket;
ITEM_MAPS.splashWaterBreathing = ITEM_MAPS.bucket;
ITEM_MAPS.splashWaterBreathingExt = ITEM_MAPS.bucket;
ITEM_MAPS.splashNightVision = ITEM_MAPS.bucket;
ITEM_MAPS.splashNightVisionExt = ITEM_MAPS.bucket;
ITEM_MAPS.inkSac = ITEM_MAPS.pearl; // R7-C D206 墨囊（珍珠形轮廓 + 墨黑配色）
// R7-B（D199-204）：缓降/跳跃/隐身/伤害/缓慢 药水复用桶形
ITEM_MAPS.potionSlowFalling = ITEM_MAPS.bucket; ITEM_MAPS.potionSlowFallingExt = ITEM_MAPS.bucket;
ITEM_MAPS.potionLeaping = ITEM_MAPS.bucket; ITEM_MAPS.potionLeapingExt = ITEM_MAPS.bucket; ITEM_MAPS.potionLeapingII = ITEM_MAPS.bucket;
ITEM_MAPS.potionInvis = ITEM_MAPS.bucket; ITEM_MAPS.potionInvisExt = ITEM_MAPS.bucket;
ITEM_MAPS.potionHarming = ITEM_MAPS.bucket; ITEM_MAPS.potionHarmingII = ITEM_MAPS.bucket;
ITEM_MAPS.potionSlowness = ITEM_MAPS.bucket; ITEM_MAPS.potionSlownessExt = ITEM_MAPS.bucket; ITEM_MAPS.potionSlownessIV = ITEM_MAPS.bucket;
ITEM_MAPS.splashSlowFalling = ITEM_MAPS.bucket; ITEM_MAPS.splashSlowFallingExt = ITEM_MAPS.bucket;
ITEM_MAPS.splashLeaping = ITEM_MAPS.bucket; ITEM_MAPS.splashLeapingExt = ITEM_MAPS.bucket; ITEM_MAPS.splashLeapingII = ITEM_MAPS.bucket;
ITEM_MAPS.splashInvis = ITEM_MAPS.bucket; ITEM_MAPS.splashInvisExt = ITEM_MAPS.bucket;
ITEM_MAPS.splashHarming = ITEM_MAPS.bucket; ITEM_MAPS.splashHarmingII = ITEM_MAPS.bucket;
ITEM_MAPS.splashSlowness = ITEM_MAPS.bucket; ITEM_MAPS.splashSlownessExt = ITEM_MAPS.bucket; ITEM_MAPS.splashSlownessIV = ITEM_MAPS.bucket;
ITEM_MAPS.compass = [
  '............',
  '...XXXXXX...',
  '..XXxxxxX...',
'.XXxxWxxxXX.',
'.XXxWWxxxXX.',
'.XXxWWxxxXX.',
'.XXxxWWxxXX.',
'.XXxxxWWxXX.',
'..XXxxxxX...',
  '...XXXXXX...',
  '............',
  '............',
];
ITEM_MAPS.clock = [
  '............',
  '...XXXXXX...',
  '..XXxxxxX...',
'.XXxxWWxxXX.',
'.XXxxWWxxXX.',
'.XXxxxxxXXX.',
'.XXxxxxKKXX.',
'.XXxxKKKxXX.',
  '..XXxxxxX...',
  '...XXXXXX...',
  '............',
  '............',
];
// 染料：共用小堆轮廓（14 种配色由 ITEM_TONES 提供；白=骨粉、蓝=青金石合成）
ITEM_MAPS.dye = [
  '............',
  '............',
  '............',
  '....XX......',
  '...XXXX.....',
  '..XXxXXX....',
  '.XXXxxXXX...',
  '.XXxxXXXx...',
  '..XXXXXx....',
  '...XXXX.....',
  '............',
  '............',
];
ITEM_MAPS.dyeRed = ITEM_MAPS.dye; ITEM_MAPS.dyeOrange = ITEM_MAPS.dye; ITEM_MAPS.dyeYellow = ITEM_MAPS.dye;
ITEM_MAPS.dyeLime = ITEM_MAPS.dye; ITEM_MAPS.dyeGreen = ITEM_MAPS.dye; ITEM_MAPS.dyeCyan = ITEM_MAPS.dye;
ITEM_MAPS.dyeLightBlue = ITEM_MAPS.dye; ITEM_MAPS.dyePurple = ITEM_MAPS.dye; ITEM_MAPS.dyeMagenta = ITEM_MAPS.dye;
ITEM_MAPS.dyePink = ITEM_MAPS.dye; ITEM_MAPS.dyeBrown = ITEM_MAPS.dye; ITEM_MAPS.dyeBlack = ITEM_MAPS.dye;
ITEM_MAPS.dyeGray = ITEM_MAPS.dye; ITEM_MAPS.dyeLightGray = ITEM_MAPS.dye; ITEM_MAPS.dyeBlue = ITEM_MAPS.dye;
ITEM_MAPS.bottle = ITEM_MAPS.bucket; ITEM_MAPS.bottleW = ITEM_MAPS.bucket;
ITEM_MAPS.potionHeal = ITEM_MAPS.bucket; ITEM_MAPS.potionRegen = ITEM_MAPS.bucket;
ITEM_MAPS.potionSpeed = ITEM_MAPS.bucket; ITEM_MAPS.potionStrength = ITEM_MAPS.bucket;
ITEM_MAPS.potionSplash = ITEM_MAPS.bucket;
ITEM_MAPS.wart = ITEM_MAPS.glowDust; ITEM_MAPS.blazePowder = ITEM_MAPS.glowDust;
ITEM_MAPS.potionWeakness = ITEM_MAPS.bucket; // 虚弱药水（D74）：复用瓶形
ITEM_MAPS.potionAwkward = ITEM_MAPS.bucket; ITEM_MAPS.potionPoison = ITEM_MAPS.bucket;
// D89 药水修饰产物：复用瓶形轮廓，靠配色区分（长效＝同色更亮，增强＝同色更深）
ITEM_MAPS.potionSpeedExt = ITEM_MAPS.bucket; ITEM_MAPS.potionStrengthExt = ITEM_MAPS.bucket;
ITEM_MAPS.potionRegenExt = ITEM_MAPS.bucket; ITEM_MAPS.potionPoisonExt = ITEM_MAPS.bucket;
ITEM_MAPS.potionWeaknessExt = ITEM_MAPS.bucket;
ITEM_MAPS.potionHealII = ITEM_MAPS.bucket; ITEM_MAPS.potionSpeedII = ITEM_MAPS.bucket;
ITEM_MAPS.potionStrengthII = ITEM_MAPS.bucket; ITEM_MAPS.potionRegenII = ITEM_MAPS.bucket;
ITEM_MAPS.potionPoisonII = ITEM_MAPS.bucket;
// D93 喷溅全链：复用瓶形，靠配色区分（与对应饮用型同色）
ITEM_MAPS.splashSpeed = ITEM_MAPS.bucket; ITEM_MAPS.splashHeal = ITEM_MAPS.bucket;
ITEM_MAPS.splashRegen = ITEM_MAPS.bucket; ITEM_MAPS.splashStrength = ITEM_MAPS.bucket;
ITEM_MAPS.splashWeakness = ITEM_MAPS.bucket; ITEM_MAPS.splashWeaknessExt = ITEM_MAPS.bucket;
ITEM_MAPS.splashPoisonExt = ITEM_MAPS.bucket; ITEM_MAPS.splashPoisonII = ITEM_MAPS.bucket;
// D103 补齐的喷溅变体（同样复用瓶形，按饮用型配色）
ITEM_MAPS.splashSpeedExt = ITEM_MAPS.bucket; ITEM_MAPS.splashStrengthExt = ITEM_MAPS.bucket;
ITEM_MAPS.splashRegenExt = ITEM_MAPS.bucket; ITEM_MAPS.splashHealII = ITEM_MAPS.bucket;
ITEM_MAPS.splashSpeedII = ITEM_MAPS.bucket; ITEM_MAPS.splashStrengthII = ITEM_MAPS.bucket;
ITEM_MAPS.splashRegenII = ITEM_MAPS.bucket;
// R10-D 滞留药水（逐品 kind，瓶形复用、配色随喷溅）/ R10-G 蜂蜜瓶
ITEM_MAPS.lingeringHeal = ITEM_MAPS.bucket; ITEM_MAPS.lingeringRegen = ITEM_MAPS.bucket;
ITEM_MAPS.lingeringSpeed = ITEM_MAPS.bucket; ITEM_MAPS.lingeringStrength = ITEM_MAPS.bucket;
ITEM_MAPS.lingeringPoison = ITEM_MAPS.bucket; ITEM_MAPS.lingeringWeakness = ITEM_MAPS.bucket;
// 第6波药水酿造分支：全部复用瓶形轮廓，靠 ITEM_TONES 配色区分；
// 滞留扩展段（1500-1532）统一 kind 'lingeringPotion'，itemTone 按 col 动态上色。
ITEM_MAPS.potionFireRes = ITEM_MAPS.bucket; ITEM_MAPS.potionFireResExt = ITEM_MAPS.bucket;
ITEM_MAPS.splashFireRes = ITEM_MAPS.bucket; ITEM_MAPS.splashFireResExt = ITEM_MAPS.bucket;
ITEM_MAPS.potionMundane = ITEM_MAPS.bucket; ITEM_MAPS.potionThick = ITEM_MAPS.bucket;
ITEM_MAPS.potionLuck = ITEM_MAPS.bucket; ITEM_MAPS.splashLuck = ITEM_MAPS.bucket;
ITEM_MAPS.potionWindCharged = ITEM_MAPS.bucket; ITEM_MAPS.potionWeaving = ITEM_MAPS.bucket;
ITEM_MAPS.potionOozing = ITEM_MAPS.bucket; ITEM_MAPS.potionInfestation = ITEM_MAPS.bucket;
ITEM_MAPS.splashWindCharged = ITEM_MAPS.bucket; ITEM_MAPS.splashWeaving = ITEM_MAPS.bucket;
ITEM_MAPS.splashOozing = ITEM_MAPS.bucket; ITEM_MAPS.splashInfestation = ITEM_MAPS.bucket;
ITEM_MAPS.lingeringPotion = ITEM_MAPS.bucket;
ITEM_MAPS.magmaCream = ITEM_MAPS.dye; // 岩浆膏：染料圆团轮廓 + 橙红配色（同 slimeball 底模，避免前向引用）
ITEM_MAPS.breezeRod = ITEM_MAPS.stick;      // 旋风棒：木棍轮廓 + 青蓝配色
ITEM_MAPS.nautilusShell = ITEM_MAPS.gem;    // 鹦鹉螺壳：宝石轮廓 + 贝白配色
ITEM_MAPS.heartOfTheSea = ITEM_MAPS.gem;    // 海洋之心：宝石轮廓 + 青绿配色
ITEM_MAPS.honeyBottle = ITEM_MAPS.bucket;
ITEM_MAPS.slimeball = ITEM_MAPS.dye; // R12-A 粘液球（球形近似染料形 + 绿配色）
ITEM_MAPS.armorStand = ITEM_MAPS.gem; // R14-A 盔甲架（宝石形近似 + 木色）
ITEM_MAPS.saddle = ITEM_MAPS.leather;
ITEM_MAPS.firework = [
  '............',
  '....XX......',
  '...XXXX.....',
  '...XooX.R...',
  '...XooX..G..',
  '...XXXX.B...',
  '...XooX.....',
  '...XooX.....',
  '...XooX..o..',
  '...XXXX.....',
  '....XX......',
  '............',
];
// D126 烟花层级复用烟花轮廓（golden 色示飞行时长更长）
ITEM_MAPS.firework2 = ITEM_MAPS.firework;
ITEM_MAPS.firework3 = ITEM_MAPS.firework;
ITEM_MAPS.redstone = ITEM_MAPS.glowDust;
ITEM_MAPS.gunpowder = ITEM_MAPS.glowDust;
ITEM_MAPS.disc = ITEM_MAPS.gem;
ITEM_MAPS.discCat = ITEM_MAPS.gem; // R13-F 同形（kind 同 disc，配色共用）
ITEM_MAPS.stew = ITEM_MAPS.bucket;
// R79 碗（官方 Bowl）：V 形木碗轮廓（12×12；开口碗体 + 沿口，同官方图标构图）。
ITEM_MAPS.bowl = [
  '............',
  '............',
  '............',
  '............',
  '.X.......X..',
  '.X.......X..',
  '..X.....X...',
  '..Xx...xX...',
  '...X...X....',
  '...XXXXX....',
  '....XXX.....',
  '............',
];
ITEM_MAPS.cake = ITEM_MAPS.bread;
ITEM_MAPS.pumpkinPie = ITEM_MAPS.bread;
ITEM_MAPS.gcarrot = ITEM_MAPS.carrot;
// R80 命名牌：带孔吊牌轮廓（官方 Name Tag 图标构图近似）
ITEM_MAPS.nameTag = [
  '............',
  '....XXX.....',
  '...XxxxX....',
  '..XxxxxXX...',
  '..XxxxxXXX..',
  '..XxxxxXX...',
  '..XxxxxX....',
  '..XxxxxXX...',
  '..XxxxxXX...',
  '..XxxxxX....',
  '...XXXX.....',
  '............',
];
// R80 绯红菌/诡异菌：菌盖 + 菌柄轮廓（两种各配色；r39Powder 同型的静态像素图）
ITEM_MAPS.fungusCrimson = [
  '............',
  '....XXXX....',
  '..XXxxxxXX..',
  '..XxxxxxxX..',
  '...XXXXXX...',
  '.....XX.....',
  '.....XX.....',
  '....XXXX....',
  '....XxxX....',
  '............',
  '............',
  '............',
];
ITEM_MAPS.fungusWarped = ITEM_MAPS.fungusCrimson;
// R80 刷怪蛋：蛋形底 + 斑点（X=蛋体 col / x=斑点 col2；52 枚共用同形，itemTone spawnEgg 分支配色）
ITEM_MAPS.spawnEgg = [
  '............',
  '.....XX.....',
  '....XXXX....',
  '...XXxXXX...',
  '..XXxxXXXX..',
  '..XXxXXXXx..',
  '..XXxXXXxx..',
  '..XXxxxXXx..',
  '...XXXXXX...',
  '....XXXX....',
  '............',
  '............',
];
// 皮革：不规则的皮片轮廓（牛掉落，无食物属性）
ITEM_MAPS.leather = [
  '............',
  '..XXX..XXX..',
  '.XxxxXXxxxX.',
  '.XxxxxxxxxX.',
  '.XxxxXXxxxX.',
  '..XXX..XXX..',
  '...Xo..Xo...',
  '............',
  '............',
  '............',
  '............',
  '............',
];
ITEM_MAPS.saddle = ITEM_MAPS.leather; // 鞍：复用皮革轮廓（批 F；须在 leather 定义之后）
/* —— Day8 新作物链物品轮廓 —— */
// 糖：中央白色粉末小堆
ITEM_MAPS.sugar = [
  '............',
  '............',
  '............',
  '....XX......',
  '...XXXXx....',
  '..XXxXXXx...',
  '.XXXxXXXXx..',
  '.XXxXXXXxx..',
  '..XXXXXx....',
  '...XXXX.....',
  '............',
  '............',
];
// 纸：微微错开的两张纸（官方 Paper 图标）
ITEM_MAPS.paper = [
  '............',
  '...XXXXXXX..',
  '...XSSSSSX..',
  '...XSSSSSX..',
  '.XXXXXXXXX..',
  '.XSSSSSSX...',
  '.XSSSSSSX...',
  '.XSSSSSSX...',
  '.XXXXXXXX...',
  '............',
  '............',
  '............',
];
// 甜菜根：圆紫红根 + 顶部叶（官方 Beetroot 图标）
ITEM_MAPS.beetroot = [
  '....L..L....',
  '..L.LLL.L...',
  '...LLLLL....',
  '....LLL.....',
  '...XXXXX....',
  '..XXxxxXX...',
  '.XXxxxxxXX..',
  '.XXxxxxxXX..',
  '.XXxxxxxXX..',
  '..XXxxxXX...',
  '...XXXXX....',
  '....XXX.....',
];
// 西瓜片：红瓤 + 绿皮弧（官方 Melon Slice 图标）
ITEM_MAPS.melonSlice = [
  '............',
  '....XXXXX...',
  '..XXxxxxXX..',
  '.XXxxxxxxXX.',
  '.XxxRRRxxxX.',
  'G.XxRRRx..G.',
  'GG.XXR...GG.',
  '.GG.....GG..',
  '............',
  '............',
  '............',
  '............',
];

// 闪烁西瓜片复用西瓜片轮廓（金黄配色，D114）
ITEM_MAPS.glisterMelon = ITEM_MAPS.melonSlice;
// D135 兔子链：皮/脚/生熟兔肉复用既有轮廓
ITEM_MAPS.rabbitHide = ITEM_MAPS.leather ?? ITEM_MAPS.ingot;
ITEM_MAPS.rabbitFoot = ITEM_MAPS.bone;
ITEM_MAPS.rabbitRaw = ITEM_MAPS.meatRaw;
ITEM_MAPS.rabbitCooked = ITEM_MAPS.meat;
// D143 幻翼膜复用羽毛轮廓（灰蓝配色）
ITEM_MAPS.phantomMembrane = ITEM_MAPS.feather;
// 三种种子：复用小麦种子轮廓，配色区分（甜菜紫红 / 西瓜墨绿 / 南瓜土黄）
ITEM_MAPS.beetrootSeeds = ITEM_MAPS.seeds;
ITEM_MAPS.melonSeeds = ITEM_MAPS.seeds;
ITEM_MAPS.pumpkinSeeds = ITEM_MAPS.seeds;

// —— R85（第7波）农业物品图标：蘑菇 / 海带 / 可可豆 / 竹 / 发光浆果 ——
ITEM_MAPS.mushroomRed = [
  '............',
  '....XXXX....',
  '..XXxxxxXX..',
  '.XXxXXXXxXX.',
  '.XXxxxxxxXX.',
  '..XXxxxxXX..',
  '....XHHX....',
  '....XHHX....',
  '....XHHX....',
  '...XHHHHX...',
  '............',
  '............',
];
ITEM_MAPS.mushroomBrown = ITEM_MAPS.mushroomRed;
ITEM_MAPS.kelp = [
  '............',
  '.....XX.....',
  '....XXxX....',
  '....XxX.....',
  '.....XxX....',
  '....XXxX....',
  '...XxX......',
  '....XxX.....',
  '...XXxX.....',
  '....Xx......',
  '....XX......',
  '............',
];
ITEM_MAPS.driedKelp = ITEM_MAPS.kelp;
ITEM_MAPS.cocoaBeans = ITEM_MAPS.seeds;
ITEM_MAPS.bamboo = [
  '............',
  '....XXXX....',
  '...XXxxXX...',
  '....XxxX....',
  '....XxxX....',
  '...L.XX.L...',
  '..LL.Xx.LL..',
  '...L.Xx.L...',
  '....XxxX....',
  '....XxxX....',
  '....XXXX....',
  '............',
];
ITEM_MAPS.bambooShoot = ITEM_MAPS.seeds;
ITEM_MAPS.glowBerries = [
  '............',
  '......X.....',
  '.....XXX....',
  '....X...X...',
  '...X.XXX.X..',
  '..X.XxxxX.X.',
  '..X.XxxxX.X.',
  '...X.XXX.X..',
  '....X...X...',
  '.....XXX....',
  '......X.....',
  '............',
];
// 第12波：爆裂紫颂果（爆米花状紫果；末地烛/紫珀块材料）
ITEM_MAPS.poppedChorus = [
  '............',
  '....X..X....',
  '...XXX.XX...',
  '..XxxxXXX...',
  '..XxxXXXXX..',
  '..XXXXXXXx..',
  '...XXXXxx...',
  '....XXXX....',
  '.....XX.....',
  '............',
  '............',
  '............',
];
/* —— 第16波：刷子 / 重锤 / 海洋·林地探险家地图 / 重核 —— */
ITEM_MAPS.brush = [
  '............',
  '.......HHH..',
  '......HHHHH.',
  '.....HHxxxH.',
  '....HHxxXXH.',
  '...HHxxXXH..',
  '..HHxxXXH...',
  '.HHxxXXH....',
  '.HxxXXH.....',
  '..xXXH......',
  '..XX........',
  '............',
];
ITEM_MAPS.mace = [
  '......XXXX..',
  '.....XXxxX..',
  '....XXxooX..',
  '...XXxoX....',
  '..XXxoX.....',
  '..HXoX......',
  '..HHX.......',
  '..HH........',
  '.HH.........',
  'HH..........',
  '............',
  '............',
];
ITEM_MAPS.oceanExplorerMap = [
  '............',
  '.XXXXXXXXXX.',
  '.XSSSSSSSSX.',
  '.XSSXSSXSSX.',
  '.XSSSSSSSSX.',
  '.XSSXSSXSSX.',
  '.XSSSSSSSSX.',
  '.XSSXSSXSSX.',
  '.XSSSSSSSSX.',
  '.XSSXSSXSSX.',
  '.XXXXXXXXXX.',
  '............',
];
ITEM_MAPS.woodlandExplorerMap = [
  '............',
  '.XXXXXXXXXX.',
  '.XSSSSSSSSX.',
  '.XSSXSSSSSX.',
  '.XSSSSXSSSX.',
  '.XSSSSSSXSS.',
  '.XSSXSSSSSX.',
  '.XSSSSSXSSX.',
  '.XSSSSSSSSX.',
  '.XSSXSSSSSX.',
  '.XXXXXXXXXX.',
  '............',
];
ITEM_MAPS.heavyCore = [
  '............',
  '...XXXXXX...',
  '..XXxxxxXX..',
  '.XXxoooooxX.',
  '.XxoooXoooX.',
  '.XxoXooXooX.',
  '.XxoXooXooX.',
  '.XxoooooXoX.',
  '.XXxoooooXX.',
  '..XXxxxxXX..',
  '...XXXXXX...',
  '............',
];
// 第12波：紫颂果（紫红果实 + 顶部绿叶；创造库/掉落共用）
ITEM_MAPS.chorusFruit = [
  '............',
  '.......L....',
  '....LL.LL...',
  '...XLLLX....',
  '..XXxXXXX...',
  '.XXxxXXXXX..',
  '.XXxXXXXXX..',
  '.XXXXXXXXX..',
  '..XXXXXXX...',
  '...XXXXX....',
  '....XXX.....',
  '............',
];

export const ITEM_TONES: Record<string, Record<string, string>> = {
  rawIron: { X: '#bba18c', x: '#e1c6aa' },
  rawGold: { X: '#c99b37', x: '#f7d265' },
  rawCopper: { X: '#b47350', x: '#6ca68b' },
  flint: { X: '#3d3d42', x: '#77777d' },
  glowDust: { X: '#cda33a', x: '#f4d36c' },
  wheatItem: { X: '#b59535', x: '#ddc25b', H: '#827d2d' },
  book: { X: '#825132', S: '#e2d8ad' },
  string: { X: '#e1ded4' },
  arrow: { X: '#b5b7ba', H: '#86643d', S: '#e5e2d9' },
  wood: { X: '#9a6b39', x: '#c49a5f', o: '#6e4a24', G: '#4a3620', H: '#5a3a1a', L: '#5a9e2a', S: '#e8e2d0' },
  stone: { X: '#8f8f8f', x: '#b8b8b8', o: '#646464', G: '#4a3620', H: '#5a3a1a', L: '#5a9e2a', S: '#e8e2d0' },
  diamond: { X: '#3dd6c4', x: '#9ff8ec', o: '#1f9e90', G: '#4a3620', H: '#5a3a1a', L: '#5a9e2a', S: '#e8e2d0' },
  gold: { X: '#f2c53d', x: '#ffe98a', o: '#b8912a', G: '#4a3620', H: '#5a3a1a', L: '#5a9e2a', S: '#e8e2d0' },
  iron: { X: '#d8d8d8', x: '#f4f4f4', o: '#9a9a9a', G: '#4a3620', H: '#5a3a1a', L: '#5a9e2a', S: '#e8e2d0' },
  seeds: { X: '#5a9e2a', x: '#8fd44f', o: '#3d7a1c', G: '#4a3620', H: '#5a3a1a', L: '#8fd44f', S: '#e8e2d0' },
  painting: { X: '#b08040', x: '#d8a860', o: '#6a4a20', S: '#8ec5e8', G: '#4d7a3f', Y: '#f2d24a' },
  /* —— 扩展物品配色（键须覆盖对应 ITEM_MAPS 用到的所有字母）—— */
  comparator: { X: '#8f8f8f', x: '#b0b0b0', o: '#d02020' },
  minecart: { X: '#8f8f8f', x: '#b8b8b8', o: '#3d3d42' },
  cookie: { X: '#a8783a', x: '#c8a06a', d: '#6a4820', o: '#4a3010' },
  enderEye: { X: '#3a8a6a', e: '#c8e8d0', E: '#1a5a3a', o: '#e8b83a' },
  poppedChorus: { X: '#b48ad0', x: '#e0c0f0', o: '#7a52a0' }, // 第12波：爆裂紫颂果
  chorusFruit: { X: '#c9a3b8', x: '#e8c8d8', o: '#8a6a7a', L: '#6a8a4a' }, // 第12波：紫颂果
  // 遗留边界补齐：铁链 / 蜜脾 / 铁粒 / 火焰弹 / 干燥恶魂
  chain: { X: '#9a9aa2', x: '#c4c4cc' },
  honeycomb: { X: '#e8a13a', x: '#f4c060', o: '#a86a20' },
  ironNugget: { X: '#d8d8d8', x: '#f4f4f4', o: '#9a9a9a' },
  fireCharge: { X: '#d86a20', x: '#f0a040' },
  driedGhast: { X: '#d8c8b8', x: '#f0e8dc', o: '#5a4a3a' },
  trialKey: { X: '#8a6a2a', x: '#e8c86a' }, // R92 试炼钥匙（铜金钥匙轮廓）
  wonderCompass: { X: '#5a2a8a', x: '#a86ad0', N: '#f0c840', o: '#ffffff' }, // R28
  // 第16波：刷子 / 重锤 / 探险家地图 / 重核
  brush: { X: '#c8a060', x: '#e8d0a0', H: '#8a5a2a' },
  mace: { X: '#6a5a7a', x: '#9a8aa8', o: '#3a3044', H: '#5a3a1a' },
  oceanExplorerMap: { X: '#e8dcb0', S: '#c8dcf0', x: '#3a7ac8' },
  woodlandExplorerMap: { X: '#e8dcb0', S: '#d8e8c0', x: '#5a8a3a' },
  heavyCore: { X: '#4a4652', x: '#6a6474', o: '#2a2630' },
  totem: { X: '#f2c53d', x: '#ffe98a', o: '#3e7c56', H: '#5a3a1a' },
  coal: { X: '#2e2e33', x: '#4c4c54' },
  bread: { X: '#c88a3a', x: '#e8b86a', H: '#f0e2b4', o: '#8a5a24' },
  meat: { X: '#a04828', x: '#c87a4a', H: '#e8d0b0', o: '#6a2a14' },
  gapple: { X: '#f2c53d', x: '#fff0a0', L: '#5a9e2a' },
  // 第四轮批次 A（D104-108）
  trident: { X: '#3e7c56', x: '#68a880', H: '#5a3a1a' },
  flintSteel: { X: '#9a9aa2', x: '#c8c8d0', H: '#3d3d42' },
  enchApple: { X: '#f0b000', x: '#fff0a0', L: '#c070e0' },
  expBottle: { X: '#8fd44f', x: '#c0f090' },
  // 第四轮批次 C（D114-118）
  goldNugget: { X: '#f2c53d', x: '#ffe98a', o: '#b8912a' },
  glisterMelon: { X: '#3a7a2a', x: '#e8c858', R: '#f0d070', G: '#4a8f2a' },
  rabbitHide: { X: '#c8b090', x: '#e0ccb0' },
  rabbitFoot: { X: '#e8dcc8', x: '#f8f0e0' },
  rabbitRaw: { X: '#d8a898', x: '#f0c8b8' },
  rabbitCooked: { X: '#b87848', x: '#d8a070' },
  phantomMembrane: { X: '#b8c8d8', x: '#d8e4f0' },
  explorerMap: { X: '#d8c890', x: '#b0a06a', S: '#f0e8c8' },
  carrot: { X: '#e87a1a', x: '#ffa040', L: '#4a8f2a' },
  potato: { X: '#d8b45a', x: '#f0d489', o: '#8a6a2a' },
  bakedPotato: { X: '#c8933f', x: '#e8bb70', o: '#7a5420' },
  poisonousPotato: { X: '#8a9a3a', x: '#b4c460', o: '#4a5a1a' },
  fish: { X: '#8aa8c8', x: '#b8d0e8', K: '#2a3a4a' },
  snowball: { X: '#e8eef8', x: '#ffffff' },
  egg: { X: '#e8dcc8', x: '#f8f0e0' },
  pearl: { X: '#2a8a7a', x: '#5ad0b8', K: '#123c38' },
  compass: { X: '#b8b8b8', x: '#e8e8e8', W: '#e04040', K: '#3a3a44' }, // R6-D 指南针（铁环/红北针）
  fishSalmon: { X: '#b44a3a', x: '#d8705a', K: '#7a2a1a' },            // R7-A 鲑鱼
  fishSalmonCooked: { X: '#c86a4a', x: '#e8a07a', K: '#8a3a2a' },      // 熟鲑鱼
  fishPuffer: { X: '#e8c04a', x: '#f8e090', K: '#a8842a' },            // 河豚
  fishTropical: { X: '#5ac8c8', x: '#8ae8e8', K: '#2a8888' },          // 热带鱼
  inkSac: { X: '#1a2438', x: '#2a3a52', K: '#0e1620' },              // R7-C 墨囊
  potionWaterBreathing: { X: '#2a5ac8', x: '#5a8ae8', W: '#e8e8f8' },  // 水肺
  potionNightVision: { X: '#1a1a6a', x: '#3a3a9a', W: '#c8c8f8' },     // R7-A 夜视
  potionSlowFalling: { X: '#9ac8d8', x: '#c8e8f4', W: '#e8f8ff' },     // R7-B 缓降
  potionLeaping: { X: '#8ac83a', x: '#b8e87a', W: '#e0ffc0' },         // 跳跃
  potionInvis: { X: '#b0b0c8', x: '#d8d8e8', W: '#f0f0f8' },           // 隐身
  potionHarming: { X: '#8a2a2a', x: '#c05050', W: '#e88080' },         // 伤害
  potionSlowness: { X: '#7a8a9a', x: '#a8b8c8', W: '#d0e0e8' },        // 缓慢
  clock: { X: '#f2c53d', x: '#7cafc6', W: '#f8f4e8', K: '#303038' },   // R6-D 时钟（金环/昼面/时针）
  feather: { X: '#f0f0f0', x: '#ffffff', G: '#8a8a8a' },
  shears: { X: '#d8d8d8', H: '#d84848' },
  rod: { X: '#9a6b39', S: '#e8e2d0', K: '#7a7a7a' },
  bucket: { X: '#d8d8d8', x: '#f4f4f4', o: '#8a8a8a' },
  bucketW: { X: '#d8d8d8', x: '#f4f4f4', o: '#8a8a8a', W: '#3a6ad0' },
  chestplate: { X: '#d8d8d8', x: '#f4f4f4' },
  bone: { X: '#e8e4d8', x: '#f8f4e8' },
  /* —— 熔炉配套物品配色（铁锭 / 生肉 / 熟鱼 / 木棍）—— */
  ingot: { X: '#d8d8d8', x: '#f4f4f4', o: '#9a9a9a' },
  meatRaw: { X: '#e08a7a', x: '#f4b8a8', H: '#f4d8c8', o: '#b85a48' },
  /* —— 生物掉落物配色（皮革 / 羊肉 / 鸡肉）—— */
  leather: { X: '#a06a3a', x: '#c89060', o: '#6e4520' },
  muttonRaw: { X: '#d87878', x: '#f0a8a8', H: '#f8e0d8', o: '#a04848' },
  muttonCooked: { X: '#8a4a2a', x: '#b8703f', H: '#e8d0b0', o: '#5a2a14' },
  chickenRaw: { X: '#f0c8b8', x: '#fce4d8', H: '#fff4ec', o: '#c89a88' },
  chickenCooked: { X: '#c08a48', x: '#e0b070', H: '#f4e4c4', o: '#8a5a24' },
  fishCooked: { X: '#c8863a', x: '#e8ac5c', K: '#6a4218' },
  stick: { X: '#9a6b39', x: '#c49a5f' },
  /* —— 矿物材料 / 新工具配色 —— */
  gem: { X: '#4aedd9', x: '#aef8ec', o: '#1f9e90' },
  emerald: { X: '#2ac14a', x: '#8af08a', o: '#1a8a30' },
  lapis: { X: '#2a5ac8', x: '#7a9ae8', o: '#1a3a8a' },
  enchBook: { X: '#825132', S: '#c8b4e8', B: '#a86ad8' },
  /* —— 染料配色（Day9；共用 dye 轮廓）—— */
  dyeRed: { X: '#c03028', x: '#e05848' }, dyeOrange: { X: '#e07a2a', x: '#f4a050' },
  dyeYellow: { X: '#e8c43c', x: '#f8e070' }, dyeLime: { X: '#88c026', x: '#b0e050' },
  dyeGreen: { X: '#54782a', x: '#789c48' }, dyeCyan: { X: '#2a9292', x: '#50b8b8' },
  dyeLightBlue: { X: '#6eaadc', x: '#98c8f0' }, dyePurple: { X: '#783eac', x: '#a064d0' },
  dyeMagenta: { X: '#be5cbe', x: '#de84de' }, dyePink: { X: '#de8c98', x: '#f4b4bc' },
  dyeBrown: { X: '#724836', x: '#96684f' }, dyeBlack: { X: '#1c1c22', x: '#3c3c44' },
  dyeGray: { X: '#58585c', x: '#7c7c80' }, dyeLightGray: { X: '#8e8e88', x: '#b4b4ae' },
  dyeBlue: { X: '#2a52c0', x: '#5078e0' },
  bottle: { X: '#cfe4ee', x: '#9fc4d8' }, bottleW: { X: '#3a6fd0', x: '#6a9ff0' },
  potionHeal: { X: '#f82423', x: '#ff8080' }, potionRegen: { X: '#cd5cab', x: '#e8a0d8' },
  potionSpeed: { X: '#7cafc6', x: '#a8d0e0' }, potionStrength: { X: '#932423', x: '#c06060' },
  potionSplash: { X: '#4e9331', x: '#80c060' }, potionWeakness: { X: '#484d56', x: '#7a828c' },
  /* D93 喷溅全链配色（与饮用型同色） */
  splashSpeed: { X: '#7cafc6', x: '#a8d0e0' }, splashHeal: { X: '#f82423', x: '#ff8080' },
  splashRegen: { X: '#cd5cab', x: '#e8a0d8' }, splashStrength: { X: '#932423', x: '#c06060' },
  splashWeakness: { X: '#484d56', x: '#7a828c' }, splashWeaknessExt: { X: '#5a626c', x: '#8a929c' },
  splashPoisonExt: { X: '#4e9331', x: '#80c060' }, splashPoisonII: { X: '#3a7a24', x: '#68a850' },
  /* D103 喷溅变体配色（与对应饮用型同色） */
  splashSpeedExt: { X: '#7cafc6', x: '#a8d0e0' }, splashStrengthExt: { X: '#932423', x: '#c06060' },
  splashRegenExt: { X: '#cd5cab', x: '#e8a0d8' }, splashHealII: { X: '#f82423', x: '#ff8080' },
  splashSpeedII: { X: '#6a9cb8', x: '#94bcd0' }, splashStrengthII: { X: '#7a1c1c', x: '#a85050' },
  splashRegenII: { X: '#b84a98', x: '#d890c0' },
  /* R10-D 滞留配色（同喷溅；滞留毒偏亮绿以示云状） */
  lingeringHeal: { X: '#f82423', x: '#ff8080' }, lingeringRegen: { X: '#cd5cab', x: '#e8a0d8' },
  lingeringSpeed: { X: '#7cafc6', x: '#a8d0e0' }, lingeringStrength: { X: '#932423', x: '#c06060' },
  lingeringPoison: { X: '#5aa838', x: '#8cc860' }, lingeringWeakness: { X: '#484d56', x: '#7a828c' },
  /* 第6波药水酿造分支：抗火 / 平凡·浓稠 / 幸运 / 1.21 四药（喷溅与饮用同色，长效提亮） */
  potionFireRes: { X: '#f0a020', x: '#ffd060' }, potionFireResExt: { X: '#ffc040', x: '#ffe8a0' },
  splashFireRes: { X: '#f0a020', x: '#ffd060' }, splashFireResExt: { X: '#ffc040', x: '#ffe8a0' },
  potionMundane: { X: '#8a6a9a', x: '#b090c0' }, potionThick: { X: '#9a8a5a', x: '#c8b880' },
  potionLuck: { X: '#3ac14a', x: '#78e880' }, splashLuck: { X: '#3ac14a', x: '#78e880' },
  potionWindCharged: { X: '#8ac8d8', x: '#c8f0f8' }, potionWeaving: { X: '#c8c8d8', x: '#f0f0f8' },
  potionOozing: { X: '#5fae52', x: '#8cc878' }, potionInfestation: { X: '#7a7a40', x: '#a8a868' },
  splashWindCharged: { X: '#8ac8d8', x: '#c8f0f8' }, splashWeaving: { X: '#c8c8d8', x: '#f0f0f8' },
  splashOozing: { X: '#5fae52', x: '#8cc878' }, splashInfestation: { X: '#7a7a40', x: '#a8a868' },
  magmaCream: { X: '#c04a10', x: '#f0a020' }, breezeRod: { X: '#6aa8c0', x: '#b8e8f0' },
  nautilusShell: { X: '#c8b8a8', x: '#f0e8dc' }, heartOfTheSea: { X: '#2a9ac8', x: '#78e0e8' },
  honeyBottle: { X: '#e8a13a', x: '#f0c060' },
  slimeball: { X: '#5fae52', x: '#8cc878' },
  armorStand: { X: '#b8a888', x: '#d8c8a8' },
  firework: { X: '#d8d8e8', x: '#f4f4fa', R: '#c05a5a', G: '#5a8a4a', B: '#5a6ac0', o: '#a0a0b0' },
  firework2: { X: '#e8e0a0', x: '#f8f4c8', R: '#c05a5a', G: '#5a8a4a', B: '#5a6ac0', o: '#a0a0b0' },
  firework3: { X: '#f0d870', x: '#fcecb0', R: '#c05a5a', G: '#5a8a4a', B: '#5a6ac0', o: '#a0a0b0' },
  /* —— 第三轮 30 天（D63+）：盾/拴绳/奶桶/蜘蛛眼/发酵蛛眼/画 —— */
  shield: { X: '#8a8a92', x: '#b8b8c0', O: '#5a3a1a', o: '#9a6b39' },
  lead: { X: '#6a6a7a', o: '#d8d8e8' },
  milkBucket: { X: '#d8d8d8', x: '#f4f4f4', o: '#8a8a8a', M: '#f8f8f2' },
  spiderEye: { X: '#3a1414', o: '#a04040', R: '#d05050', P: '#201010' },
  fermEye: { X: '#241c08', o: '#6a5a20', R: '#8a7a28', P: '#302a10' },
  wart: { X: '#8c1a1a', x: '#b04040' }, blazePowder: { X: '#f0a020', x: '#ffd060' },
  potionAwkward: { X: '#7a4ab0', x: '#a878d8' }, potionPoison: { X: '#4e9331', x: '#80c060' },
  /* —— D89 药水修饰：长效＝原色提亮、增强＝原色加深 —— */
  potionSpeedExt: { X: '#9ccbdc', x: '#c8e8f4' }, potionStrengthExt: { X: '#c04a4a', x: '#e08080' },
  potionRegenExt: { X: '#e08ac8', x: '#f4b8e0' }, potionPoisonExt: { X: '#6cb848', x: '#98d878' },
  potionWeaknessExt: { X: '#6a707c', x: '#98a0ac' },
  potionHealII: { X: '#c01c1c', x: '#e05050' }, potionSpeedII: { X: '#54849c', x: '#7ca8bc' },
  potionStrengthII: { X: '#6e1818', x: '#943838' }, potionRegenII: { X: '#9c4488', x: '#c070a8' },
  potionPoisonII: { X: '#38681f', x: '#5c9040' },
  saddle: { X: '#8a5a2a', x: '#b0804a' },
  crossbow: { X: '#6a4a2a', x: '#9a7a4a', H: '#8a6a3a' },
  tripwireHook: { X: '#8a7a5a', x: '#b0a080', H: '#6a5a3a' },
  redstone: { X: '#d02020', x: '#ff5050' },
  repeater: { X: '#8a8a90', x: '#c8c8d0' },
  gunpowder: { X: '#7a7a7a', x: '#9a9a9a' },
  disc: { X: '#2a2a30', x: '#60d0d0' },
  stew: { X: '#c8a06a', x: '#8a5a3a', W: '#7a4a2a' },
  bowl: { X: '#9a6b39', x: '#c49a5f' }, // R79 碗：木板色（同 wood 调）
  cake: { X: '#f0ead8', x: '#e0d0c0' },
  pumpkinPie: { X: '#d8963a', x: '#f0b860' },
  gcarrot: { X: '#f0c040', x: '#ffe080' },
  nameTag: { X: '#a08a4a', x: '#d8c878' }, // R80 命名牌（吊牌金木色）
  fungusCrimson: { X: '#8a1a1a', x: '#b03030' }, // R80 绯红菌（菌盖红 / 菌柄亮红）
  fungusWarped: { X: '#1a5a5a', x: '#2a8a8a' }, // R80 诡异菌（青绿）
  ingotG: { X: '#f2c53d', x: '#ffe98a', o: '#b8912a' },
  ingotC: { X: '#e08040', x: '#f4b084', o: '#a05828' },
  hoe: { X: '#9a6b39', x: '#c49a5f', H: '#5a3a1a' },
  boneMeal: { X: '#e8e4d8', x: '#f8f4e8' },
  /* —— Day8 新作物链配色（键须覆盖对应 ITEM_MAPS 用到的所有字母）—— */
  sugar: { X: '#f4f4f4', x: '#ffffff' },
  paper: { X: '#d8d4c4', S: '#f4f0e4' },
  beetroot: { X: '#9c3054', x: '#c04870', L: '#4a8f2a' },
  melonSlice: { X: '#3a7a2a', x: '#e8582a', R: '#f07060', G: '#4a8f2a' },
  beetrootSeeds: { X: '#a84848', x: '#d06868', o: '#6e2828', G: '#4a3620', H: '#5a3a1a', L: '#8fd44f', S: '#e8e2d0' },
  melonSeeds: { X: '#3a6a24', x: '#5a8f38', o: '#24471a', G: '#4a3620', H: '#5a3a1a', L: '#8fd44f', S: '#e8e2d0' },
  pumpkinSeeds: { X: '#c07830', x: '#e0a050', o: '#8a5420', G: '#4a3620', H: '#5a3a1a', L: '#8fd44f', S: '#e8e2d0' },
  // R29 下界合金（数据源 wonder_r29_alloy.ts：ALLOY_ICON_PIXELS / ALLOY_ICON_TONES / NETHERITE_TONE）
  alloyDebris: { X: '#6a5244', x: '#8a6a52', o: '#4e3a2f' },
  alloyScrap: { X: '#8a6a52', x: '#a8825f', o: '#5f4638' },
  alloyIngot: { X: '#4a3f3a', x: '#6f6158', o: '#2c2521', G: '#c9a13d' },
  netherite: { X: '#4a3f3a', x: '#6f6158', o: '#2c2521', G: '#4a3620', H: '#5a3a1a', L: '#5a9e2a', S: '#e8e2d0' },
  // R85 农业物品
  mushroomRed: { X: '#c03028', x: '#e85850', H: '#e8dcc8' },
  mushroomBrown: { X: '#9a6b4a', x: '#c49a74', H: '#e8dcc8' },
  kelp: { X: '#3f6a2a', x: '#6a9a3a' },
  driedKelp: { X: '#5a7030', x: '#8aa050' },
  cocoaBeans: { X: '#8a4a20', x: '#b06a38', o: '#5a2e10', G: '#4a3620', H: '#5a3a1a', L: '#8fd44f', S: '#e8e2d0' },
  bamboo: { X: '#7a9a3a', x: '#a8c85a', L: '#4a8f2a' },
  bambooShoot: { X: '#9ab05a', x: '#c0d080', o: '#5a7030', G: '#4a3620', H: '#5a3a1a', L: '#8fd44f', S: '#e8e2d0' },
  glowBerries: { X: '#e8a13a', x: '#ffd060' },
};

// R34 凋灵三键（数据源 wonder_r34_wither；Object.assign 保持本文件其余静态）
Object.assign(ITEM_MAPS, {
  witherTalisman: WITHER_TALISMAN_ICON.pixels,
  netherStar: NETHER_STAR_ICON.pixels,
  witherSkull: SKULL_WITHER_ICON.pixels,
  dragonEgg: [
    '............',
    '............',
    '.....XX.....',
    '....XXxX....',
    '...XXxxXX...',
    '..XXxxxxXX..',
    '..XxxooxxX..',
    '..XxxooxxX..',
    '..XXxxxxXX..',
    '...XXxxXX...',
    '....XXXX....',
    '............',
  ], // R32 龙蛋
});
Object.assign(ITEM_TONES, {
  witherTalisman: WITHER_TALISMAN_ICON.palette,
  dragonEgg: { X: '#1a0a2a', x: '#2a1a3a', o: '#4a2a5a' }, // R32
  netherStar: NETHER_STAR_ICON.palette,
  witherSkull: SKULL_WITHER_ICON.palette,
});
Object.assign(ITEM_MAPS, { beacon: BEACON_ICON.pixels });
Object.assign(ITEM_TONES, { beacon: BEACON_ICON.palette });


// —— R39 item icon generator（180 条目族物品 icon 程序化展开；纯数据无 DOM）——
// 形状模板（12×12，字符 → 色；'.' 透明）。粉堆 / 方块物 / 瓶 / 罩甲 / 星 / 陶片 / 矿车。
function r39Powder(c: string): string[] {
  const P = new Array(12).fill('............');
  const dot = (x: number, y: number) => { P[y] = P[y].slice(0, x) + c + P[y].slice(x + 1); };
  for (let y = 6; y <= 10; y++) for (let x = 3; x <= 8; x++) if ((x * 7 + y * 5) % 9 < 6) dot(x, y);
  dot(5, 5); dot(7, 5); dot(4, 4); dot(6, 4);
  return P;
}
function r39BlockIcon(c: string, d: string): string[] {
  const P = new Array(12).fill('............');
  for (let y = 2; y <= 9; y++) for (let x = 2; x <= 9; x++) P[y] = P[y].slice(0, x) + ((x === 2 || x === 9 || y === 2 || y === 9) ? d : c) + P[y].slice(x + 1);
  for (let i = 0; i < 6; i++) { const x = 3 + ((i * 5) % 6), y = 4 + ((i * 3) % 5); P[y] = P[y].slice(0, x) + d + P[y].slice(x + 1); } // 海绵孔点
  return P;
}
function r39Bottle(c: string): string[] {
  const P = new Array(12).fill('............');
  for (let y = 3; y <= 5; y++) P[y] = P[y].slice(0, 5) + 'XX' + P[y].slice(7);
  for (let y = 6; y <= 10; y++) P[y] = P[y].slice(0, 3) + 'XXXXXX' + P[y].slice(9);
  for (let y = 8; y <= 9; y++) P[y] = P[y].slice(0, 4) + c.repeat(4) + P[y].slice(8);
  return P;
}
function r39HorseArmor(c: string): string[] {
  const P = new Array(12).fill('............');
  for (let y = 1; y <= 10; y++) { const w = y <= 4 ? 3 : y <= 7 ? 4 : 3; const x0 = y <= 4 ? 4 : 3; P[y] = P[y].slice(0, x0) + c.repeat(w) + P[y].slice(x0 + w); }
  return P;
}
function r39Star(c: string): string[] {
  const P = new Array(12).fill('............');
  const arms: Array<[number, number]> = [[6, 2], [6, 3], [6, 4], [6, 7], [6, 8], [6, 9], [2, 6], [3, 6], [4, 6], [7, 6], [8, 6], [9, 6], [6, 5], [6, 6], [5, 5], [7, 5], [5, 6], [7, 6], [4, 4], [8, 4], [4, 7], [8, 7]];
  for (const [x, y] of arms) P[y] = P[y].slice(0, x) + c + P[y].slice(x + 1);
  return P;
}
function r39Sherd(c: string): string[] {
  const P = new Array(12).fill('............');
  for (let y = 3; y <= 9; y++) for (let x = 3; x <= 9; x++) if (Math.hypot(x - 6, y - 6) <= 3.6) P[y] = P[y].slice(0, x) + c + P[y].slice(x + 1);
  for (let x = 4; x <= 8; x++) P[6] = P[6].slice(0, x) + 'o' + P[6].slice(x + 1);
  return P;
}
function r39Minecart(c: string, load: string): string[] {
  const P = new Array(12).fill('............');
  for (let y = 5; y <= 8; y++) for (let x = 2; x <= 9; x++) if (y === 5 || x === 2 || x === 9) P[y] = P[y].slice(0, x) + c + P[y].slice(x + 1);
  for (let x = 4; x <= 7; x++) P[4] = P[4].slice(0, x) + load + P[4].slice(x + 1);
  P[9] = P[9].slice(0, 3) + 'o..o' + P[9].slice(7); // 轮
  P[10] = P[10].slice(0, 3) + 'o..o' + P[10].slice(7);
  return P;
}
const R39_ITEM_ICONS: Array<{ kind: string; col: string; alt?: string; shape: string; load?: string }> = [
  { kind: 'dyeWhite', col: '#E9ECEC', shape: 'powder' },
  { kind: 'sponge', col: '#C3C34D', alt: '#8A8A32', shape: 'block' },
  { kind: 'spongeWet', col: '#7A9A3E', alt: '#4E6B2A', shape: 'block' },
  { kind: 'dragonBreath', col: '#E0A0F0', shape: 'bottle' },
  { kind: 'horseArmor', col: '#A8A8A8', shape: 'armor' },
  { kind: 'horseArmorDiamond', col: '#4AEDD9', shape: 'armor' },
  { kind: 'fireworkStar', col: '#E8E8E8', shape: 'star' },
  { kind: 'potterySherd', col: '#9A6B4A', alt: '#D8C8A8', shape: 'sherd' },
  { kind: 'minecartVariant', col: '#8F8F8F', load: '#8A2A2A', shape: 'cart' },
];
const R39_SHAPE_BUILDERS: Record<string, (c: string, d?: string) => string[]> = {
  powder: (c) => r39Powder(c),
  block: (c, d) => r39BlockIcon(c, d ?? c),
  bottle: (c) => r39Bottle(c),
  armor: (c) => r39HorseArmor(c),
  star: (c) => r39Star(c),
  sherd: (c) => r39Sherd(c),
  cart: (c, l) => r39Minecart(c, l ?? '#8A2A2A'),
};
for (const e of R39_ITEM_ICONS) {
  const px = (R39_SHAPE_BUILDERS[e.shape] ?? R39_SHAPE_BUILDERS.powder)(e.col, e.alt);
  Object.assign(ITEM_MAPS, { [e.kind]: px });
  Object.assign(ITEM_TONES, { [e.kind]: { X: e.col, x: e.alt ?? '#777777', o: '#333333' } });
}
// 双 kind 特例（钻石马铠与铁马铠 kind 分离；陶片三片同 kind 同 icon；矿车两变体同 kind）
Object.assign(ITEM_MAPS, { horseArmorDiamond2: ITEM_MAPS.horseArmorDiamond });
Object.assign(ITEM_TONES, { horseArmorDiamond2: ITEM_TONES.horseArmorDiamond });

// —— 第9波（2026-11-21）水陆生物产物图标（12×12 像素图；纯数据无 DOM）——
const W9_SCUTE: PixelMap = [
  '............',
  '...XXXXXX...',
  '..XxxxxxxX..',
  '.XxxXXXXxxX.',
  '.XxXooooXxX.',
  '.XxXoXXoXxX.',
  '.XxxXXXXxxX.',
  '..XxxxxxxX..',
  '...XXXXXX...',
  '....XooX....',
  '.....XX.....',
  '............',
];
const W9_HORN: PixelMap = [
  '............',
  '.........XX.',
  '........XxX.',
  '.......XxX..',
  '......XxX...',
  '.....XxX....',
  '....XxX.....',
  '...XxX......',
  '..XxX.......',
  '..XX........',
  '..X.........',
  '............',
];
const W9_TORCHFLOWER: PixelMap = [
  '............',
  '....X..X....',
  '...XxXXxX...',
  '..XxXXXXxX..',
  '..XXxxxxXX..',
  '...XxXXxX...',
  '....XXXX....',
  '.....XX.....',
  '.....XX.....',
  '....L..L....',
  '.....LL.....',
  '.....L......',
];
const W9_PITCHER: PixelMap = [
  '............',
  '.....XX.....',
  '....XllX....',
  '...XlXXlX...',
  '...XlXXlX...',
  '...XlXXlX...',
  '....XllX....',
  '....XllX....',
  '.....XX.....',
  '....L..L....',
  '.....LL.....',
  '.....L......',
];
const W9_WOLF_ARMOR: PixelMap = [
  '............',
  '..XXXXXXXX..',
  '.XXxxxxxxXX.',
  '.XXxooooXxX.',
  '.XXxX..XxXX.',
  '.XXxX..XxXX.',
  '.XXxooooXxX.',
  '.XXxxxxxxXX.',
  '..XXxxxxXX..',
  '...XXxxXX...',
  '....XXXX....',
  '............',
];
Object.assign(ITEM_MAPS, {
  turtleScute: W9_SCUTE, armadilloScute: W9_SCUTE,
  goatHorn: W9_HORN,
  axolotlBucket: ITEM_MAPS.bucket,
  torchflowerSeeds: ITEM_MAPS.seeds, pitcherPod: ITEM_MAPS.seeds,
  torchflower: W9_TORCHFLOWER, pitcherPlant: W9_PITCHER,
  wolfArmor: W9_WOLF_ARMOR,
});
const W9_POTION_MAPS = ['potionTurtleMaster', 'potionTurtleMasterExt', 'potionTurtleMasterII',
  'splashTurtleMaster', 'splashTurtleMasterExt', 'splashTurtleMasterII'];
for (const k of W9_POTION_MAPS) Object.assign(ITEM_MAPS, { [k]: ITEM_MAPS.bucket });
Object.assign(ITEM_TONES, {
  turtleScute: { X: '#5a8f5a', x: '#7ac07a', o: '#2f5a2f' },
  armadilloScute: { X: '#9a7a5a', x: '#c8a888', o: '#5a4430' },
  goatHorn: { X: '#c8b898', x: '#e8dcc8', o: '#8a7a60' },
  axolotlBucket: { X: '#f0a0b8', x: '#ffd0e0', o: '#e86a96', W: '#cfe4ee' },
  torchflowerSeeds: { X: '#e8a040', x: '#ffd080', o: '#8a5a20' },
  pitcherPod: { X: '#7aa84a', x: '#a8d878', o: '#4a6a2a' },
  torchflower: { X: '#f0a020', x: '#ffd860', L: '#4a7a36' },
  pitcherPlant: { X: '#5aa0a0', x: '#8ad0c8', l: '#7ac878', L: '#3a6a38' },
  wolfArmor: { X: '#9a8a6a', x: '#c8b898', o: '#5a4a30' },
  potionTurtleMaster: { X: '#8d82e6', x: '#c0b8f8' },
  potionTurtleMasterExt: { X: '#8d82e6', x: '#c0b8f8' },
  potionTurtleMasterII: { X: '#8d85e6', x: '#c8c0f8' },
  splashTurtleMaster: { X: '#8d82e6', x: '#c0b8f8' },
  splashTurtleMasterExt: { X: '#8d82e6', x: '#c0b8f8' },
  splashTurtleMasterII: { X: '#8d85e6', x: '#c8c0f8' },
});

/* —— R83 下界深化材料图标（复用 gem / ingot 轮廓；仅配色不同）—— */
Object.assign(ITEM_MAPS, {
  netherQuartz: ITEM_MAPS.gem,
  netherBrick: ITEM_MAPS.ingot,
});
Object.assign(ITEM_TONES, {
  netherQuartz: { X: '#e8e4dc', x: '#ffffff', o: '#b8b0a4' },
  netherBrick: { X: '#6a2a2a', x: '#964848', o: '#3e1414' },
});

/* —— 第18波 不祥旗帜（12×12：木杆 + 深灰旗面 + 红色灾厄纹样）—— */
Object.assign(ITEM_MAPS, {
  ominousBanner: [
    '............',
    '..X.........',
    '..X.........',
    '..XXXXXXX...',
    '..XrrrrrX...',
    '..XrRRRrX...',
    '..XrRrRrX...',
    '..XrRRRrX...',
    '..XrrrrrX...',
    '..XrrrrrX...',
    '..X.........',
    '..X.........',
  ],
});
Object.assign(ITEM_TONES, {
  ominousBanner: { X: '#5a4a36', r: '#3a3a42', R: '#b04030' },
});

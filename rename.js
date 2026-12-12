/**
 * Sub-Store 节点重命名脚本
 * 修订日期：2026-12-12
 *
 * ───────────────────────────── 这个脚本做什么 ─────────────────────────────
 * 针对单条订阅，把杂乱的节点名整理成统一格式：
 *
 *     [品牌]  国旗 国家<序号>  [倍率|线路|标签]  [品牌]
 *
 * 处理流程（按顺序）：
 *   1. 丢弃“公告类”假节点（剩余流量、到期时间、官网地址……）
 *   2. 从原始名称中识别：国家 / 倍率 / 线路 / 自定义标签
 *   3. 按倍率区间筛选（可选）
 *   4. 排序（可选），然后把同一国家的节点归到一起
 *   5. 在每个国家内部编号，生成新名称
 *   6. 识别不出国家的节点保持原名，排在最后（也可直接丢弃）
 *
 * ───────────────────────────── 如何传参 ─────────────────────────────
 * 在脚本链接后面用 # 接参数，多个参数用 & 连接：
 *
 *     https://example.com/rename.js#lang=en&seqPad=01&seqSep=%20
 *
 * 参数值里出现空格、#、&、= 等字符时，请先做 URL 编码（encodeURIComponent），
 * 例如空格写成 %20、# 写成 %23。脚本会自动解码；若 Sub-Store 已经替你解码过，
 * 也不会重复出错。末尾追加 #noCache 可禁用 Sub-Store 的脚本缓存。
 *
 * ───────────────────────────── 参数一览 ─────────────────────────────
 * 【名称组成】
 *   lang           zh（默认）| en | code
 *                  国家名称用中文、英文，还是两位代码（HK、US…）。
 *                  选 en / code 时线路名也用英文。
 *   flag           布尔，默认 true。国家名前是否带国旗。
 *   brand          任意文本，默认空。机场 / VPS 的名字。
 *   brandPos       head（默认）| tail。品牌放在开头还是结尾。
 *   showRate       布尔，默认 false。是否显示倍率，如 0.5×、2×。
 *   showLine       布尔，默认 false。是否显示线路，如 IPLC、家宽。
 *   tags           关键词列表，用 | 分隔，不区分大小写；原名含该词就把它加进属性区。
 *                  写成「关键词>显示名」可以改名。
 *                  例：tags=流媒体|VLESS+REALITY>Reality
 *
 * 【序号】
 *   seqPad         1（默认）| 01
 *                  1  → 单数字：1, 2, … 9, 10
 *                  01 → 双数字：01, 02, … 09, 10
 *                  也可写 single / double；写 001 则补齐到三位，依此类推。
 *                  这是最少位数，超过时照常显示（如双数字下的 100）。
 *   seqHideSingle  布尔，默认 false。某国家只有一个节点时不编号。
 *
 * 【分隔符】（统一规则见下一节）
 *   seqSep         默认 #      国家名与序号之间
 *   brandSep       默认 |      品牌两侧
 *   attrWrap       默认 []     属性区整体两侧
 *   attrJoin       默认 |      属性区内部各项之间（只取第 1 个字符）
 *
 * 【筛选 / 排序】
 *   dropJunk       布尔，默认 true。丢弃公告类假节点。
 *   dropUnknown    布尔，默认 false。丢弃识别不出国家的节点。
 *   rateFilter     倍率区间，见下文。
 *   sort           布尔，默认 false。按 国家 → 倍率 → 线路 → 标签 排序。
 *
 * 【其他】
 *   noQuic         布尔，默认 false。true 时写入 block-quic=on，
 *                  false 时删除节点上已有的 block-quic 字段。
 *
 *   布尔值可写 true/1/on/yes 或 false/0/off/no，大小写不限。
 *
 * ───────────────────────────── 分隔符规则 ─────────────────────────────
 * 分隔符只能由符号组成（不能含字母、数字、汉字），最多取前 2 个字符：
 *   · 1 个字符：作为前缀放在内容前面
 *   · 2 个字符：分别作为左右包围
 * 空格也算一个合法字符，用 %20 传入：
 *   seqSep=%20     → 香港 1
 *   seqSep=-       → 香港-1
 *   seqSep=()      → 香港(1)
 *   seqSep=%20%23  → 香港 1#   （两个字符 = 左右包围，不是前缀）
 * 品牌与属性区在使用 1 个字符时会在两边补空格（“机场A | 🇭🇰 香港”），
 * 但如果这个字符本身就是空白，则不再额外补。
 *
 * ───────────────────────────── 倍率区间 rateFilter ─────────────────────────────
 * 多个区间用逗号分隔，满足任意一个即保留；区间内部用 | 分隔上下限：
 *   2|5     2 ≤ 倍率 ≤ 5          |3     倍率 ≤ 3
 *   5|      倍率 ≥ 5               2     倍率恰好为 2
 *   !1.5|   不在 [1.5, +∞) 内，即倍率 < 1.5
 * 例：rateFilter=!1.5|,2|5 → 保留倍率 < 1.5 或介于 2~5 的节点。
 * 识别不出倍率的节点一律保留；区间写错时整个筛选不生效（并在日志提示）。
 * 倍率取自原始节点名，与是否开启 showRate 无关。
 *
 * ───────────────────────────── 国家识别规则 ─────────────────────────────
 * · 中文名 / 城市名 / 国旗：在名称中任意位置出现即可。
 * · 英文名 / 城市名：两侧不能紧挨英文字母（“Plugin” 里的 “in” 不算印度）。
 * · 两位代码与缩写（HK、USA、UK…）：区分大小写，须为大写；
 *   小写只在紧跟数字或 - _ 时认可（如 hk01、jp-2），避免把英文单词当成国家。
 * · 一个名称命中多个国家时：被更长匹配“包住”的先剔除
 *   （“白俄罗斯”不算俄罗斯，“印度尼西亚”不算印度，“Papua New Guinea”不算 Guinea），
 *   剩下的按国家表顺序取第一个（所以“香港→美国”中转节点归为香港）。
 *
 * ───────────────────────────── 输出示例 ─────────────────────────────
 *   brand=机场A&brandSep=<>&seqSep=-&seqPad=01&showRate=1&showLine=1&tags=AnyTLS
 *     → <机场A> 🇭🇰 香港-01 [2×|家宽|AnyTLS]
 *
 *   lang=en&brand=SomeVPS&brandPos=tail&attrWrap=<>&showRate=1&showLine=1&tags=VLESS+REALITY
 *     → 🇺🇸 United States#1 <3×|IPLC|VLESS+REALITY> | SomeVPS
 */

// ════════════════════════════ 一、读取参数 ════════════════════════════

const RAW_ARGS = typeof $arguments === "object" && $arguments !== null ? $arguments : {};

// 只在确实含有 %XX 时才解码；遇到孤立的 % 等非法序列就保留原样。
function urlDecode(text) {
  if (!/%[0-9A-Fa-f]{2}/.test(text)) return text;
  try {
    return decodeURIComponent(text);
  } catch (e) {
    return text;
  }
}

// 把参数统一成字符串；没传或只写了键名（Sub-Store 会给 true）都视为空。
function argText(key) {
  const v = RAW_ARGS[key];
  if (v === undefined || v === null || v === true || v === false) return "";
  return urlDecode(String(v));
}

function argBool(key, fallback) {
  const v = RAW_ARGS[key];
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  const s = argText(key).trim().toLowerCase();
  if (/^(true|1|on|yes)$/.test(s)) return true;
  if (/^(false|0|off|no)$/.test(s)) return false;
  return fallback;
}

function argChoice(key, choices, fallback) {
  const s = argText(key).trim().toLowerCase();
  return choices.indexOf(s) === -1 ? fallback : s;
}

// 分隔符：不 trim（空格是合法值），按字符而非 UTF-16 单元截取，最多 2 个。
function argSeparator(key, fallback, maxLen) {
  const chars = Array.from(argText(key)).slice(0, maxLen || 2);
  if (chars.length === 0) return Array.from(fallback);
  if (chars.some(ch => /[A-Za-z0-9\u4e00-\u9fff]/.test(ch))) return Array.from(fallback);
  return chars;
}

// 序号最少位数：1 / single → 1；01 / double → 2；001 → 3 ……
function argSeqWidth(key) {
  const s = argText(key).trim().toLowerCase();
  if (s === "single") return 1;
  if (s === "double") return 2;
  if (/^0*1$/.test(s)) return s.length;
  return 1;
}

const OPT = {
  lang: argChoice("lang", ["zh", "en", "code"], "zh"),
  flag: argBool("flag", true),
  brand: argText("brand").trim(),
  brandAtTail: argChoice("brandPos", ["head", "tail"], "head") === "tail",
  showRate: argBool("showRate", false),
  showLine: argBool("showLine", false),
  tags: argText("tags"),
  seqWidth: argSeqWidth("seqPad"),
  seqHideSingle: argBool("seqHideSingle", false),
  seqSep: argSeparator("seqSep", "#"),
  brandSep: argSeparator("brandSep", "|"),
  attrWrap: argSeparator("attrWrap", "[]"),
  attrJoin: argSeparator("attrJoin", "|", 1)[0],
  dropJunk: argBool("dropJunk", true),
  dropUnknown: argBool("dropUnknown", false),
  rateFilter: argText("rateFilter").trim(),
  sort: argBool("sort", false),
  noQuic: argBool("noQuic", false),
};

// ════════════════════════════ 二、通用工具 ════════════════════════════

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// 由两位代码推出国旗：每个字母映射到对应的“区域指示符”字符。
function flagOf(code) {
  return String.fromCodePoint.apply(null, Array.from(code.toUpperCase()).map(ch => 0x1f1e6 + ch.charCodeAt(0) - 65));
}

// 英文词边界：左右不能紧挨英文字母。左侧用消耗式写法以兼容不支持后行断言的引擎。
const NO_LETTER_BEFORE = "(?:^|[^A-Za-z])";
const NO_LETTER_AFTER = "(?![A-Za-z])";

const isBlank = ch => /^\s$/.test(ch);

// ════════════════════════════ 三、数据表 ════════════════════════════

// 公告类假节点特征。“群”后接“岛/島”时不算（开曼群岛、法罗群岛是真实地区）。
const INVALID_ZH = /套餐|到期|过期|已用|剩余|有效|版本|失联|官网|官方|网址|网站|官址|备用|群(?![岛島])|客服|获取|订阅|流量|下次|联系|邮箱|工单|拉取|⏳|📅/;
const INVALID_EN = new RegExp(
  NO_LETTER_BEFORE +
    "(?:plan|expir(?:e|es|ed|y|ation)|used|total|left|valid|official|website|backup|group|support|subscriptions?|traffic|next|contact|e-?mail|ticket)" +
    NO_LETTER_AFTER,
  "i"
);

// 中转城市前缀，如“沪港”“深日”“京美”
const HUB = "(?:深|沪|滬|呼|京|广|廣|杭)";

/**
 * 国家表。顺序同时决定：① 开启 sort 时的国家先后；② 多国同时命中时的优先级。
 * C(代码, 英文名, 中文名, 附加规则)
 *   英文名、中文名、国旗、代码本身会自动参与匹配，附加规则只写额外的别名：
 *   en：额外英文正则（不区分大小写，带词边界）
 *   zh：额外中文正则（繁体、城市、简称……）
 *   ab：额外大写缩写，用 | 分隔（区分大小写）
 */
function C(code, en, zh, extra) {
  const x = extra || {};
  return {
    code,
    en,
    zh,
    flag: flagOf(code),
    enSrc: [escapeRe(en).replace(/\s+/g, "\\s*")].concat(x.en ? [x.en] : []).join("|"),
    zhSrc: [escapeRe(flagOf(code)), escapeRe(zh)].concat(x.zh ? [x.zh] : []).join("|"),
    tokens: [code].concat(x.ab ? x.ab.split("|") : []),
  };
}

const COUNTRY_TABLE = [
  // —— 常用地区（排在前面，优先级也最高）——
  C("HK", "Hong Kong", "香港", { zh: `${HUB}港` }),
  C("US", "United States", "美国", {
    en: "America|Los\\s*Angeles|San\\s*Jose|Silicon\\s*Valley|Seattle|San\\s*Francisco|Dallas|Chicago|New\\s*York|Ashburn|Phoenix|Atlanta",
    zh: `美國|${HUB}美|洛杉矶|洛杉磯|圣何塞|聖荷西|硅谷|矽谷|西雅图|西雅圖|旧金山|舊金山|三藩市?|达拉斯|達拉斯|芝加哥|纽约|紐約|阿什本|凤凰城|鳳凰城|亚特兰大|亞特蘭大`,
    ab: "USA|LA",
  }),
  C("TW", "Taiwan", "台湾", {
    en: "Tai\\s*wan|(?:New\\s*)?Tai\\s*pei|Tao\\s*yuan|Hsin\\s*chu|Tai\\s*chung|Tai\\s*nan|Kao\\s*hsiung",
    zh: "臺灣|台北|臺北|新北|桃园|桃園|新竹|台中|臺中|台南|臺南|高雄",
  }),
  C("JP", "Japan", "日本", {
    en: "Tokyo|Osaka|Nagoya|Fukuoka|Sapporo",
    zh: `${HUB}日|中日|辽日|遼日|东京|東京|大阪|名古屋|福冈|福岡|札幌`,
  }),
  C("KR", "South Korea", "韩国", {
    en: "Korea|Seoul|Busan|Incheon|Inchon|Chuncheon|Daejeon|Gwangju|Daegu",
    zh: "韓國|首尔|首爾|漢城|釜山|仁川|春川|大田|光州|大邱",
    ab: "ROK",
  }),
  C("SG", "Singapore", "新加坡", { zh: `狮城|獅城|${HUB}新` }),
  C("IN", "India", "印度", {
    en: "Mumbai|Delhi|Bangalore|Kolkata|Chennai",
    zh: "孟买|孟買|德里|班加罗尔|班加羅爾|加尔各答|加爾各答|钦奈|清奈|欽奈",
  }),
  C("TH", "Thailand", "泰国", { en: "Bangkok|Chiang\\s*Mai|Phuket", zh: "泰國|曼谷|清迈|清邁|普吉|布吉" }),
  C("AE", "United Arab Emirates", "阿联酋", {
    en: "Dubai|Abu\\s*Dhabi",
    zh: "阿聯酋|阿拉伯联合酋长国|阿拉伯聯合大公國|迪拜|杜拜|阿布扎比|阿布达比|阿布達比",
    ab: "UAE",
  }),
  C("MY", "Malaysia", "马来西亚", { en: "Malay|Kuala\\s*Lumpur|Penang", zh: "马来|馬來(?:西亞)?|吉隆坡|槟城|檳城" }),
  C("ID", "Indonesia", "印度尼西亚", { en: "Jakarta|Surabaya|Bali", zh: "印度尼西亞|印尼|雅加达|雅加達|泗水|巴厘|峇里" }),
  C("GB", "United Kingdom", "英国", {
    en: "(?:Great\\s*)?Britain|England|Scotland|Wales|Northern\\s*Ireland|London|Manchester|Birmingham|Glasgow|Edinburgh",
    zh: `英國|${HUB}英|英格兰|英格蘭|苏格兰|蘇格蘭|威尔士|威爾士|北爱尔兰|北愛爾蘭|伦敦|倫敦|曼彻斯特|曼徹斯特|伯明翰|格拉斯哥|爱丁堡|愛丁堡`,
    ab: "UK",
  }),
  C("DE", "Germany", "德国", {
    en: "Deutschland|Frankfurt|Berlin|Munich|D(?:ü|ue|u)sseldorf",
    zh: `德國|德意志|${HUB}德|法兰克福|法蘭克福|柏林|慕尼黑|杜塞尔多夫|杜塞爾多夫`,
  }),
  C("FR", "France", "法国", { en: "Paris|Marseille|Stras{1,2}bourg", zh: "法國|巴黎|马赛|馬賽|斯特拉斯堡|史特拉斯堡" }),
  C("CH", "Switzerland", "瑞士", { en: "Z(?:ü|u)rich|Geneva", zh: "苏黎世|蘇黎世|日内瓦|日內瓦" }),
  C("TR", "Turkey", "土耳其", { en: "T(?:ü|u)rkiye|Istanbul|Ankara", zh: "伊斯坦布尔|伊斯坦堡|安卡拉" }),
  C("AU", "Australia", "澳大利亚", {
    en: "Melbourne|Sydney|Brisbane|Perth|New\\s*South\\s*Wales",
    zh: `澳大利亞|澳洲|土澳|${HUB}澳|墨尔本|墨爾本|悉尼|雪梨|布里斯班|布里斯本|珀斯`,
  }),
  C("NZ", "New Zealand", "新西兰", { en: "Auckland|Wellington", zh: "紐西蘭|奥克兰|奧克蘭|惠灵顿|威靈頓|惠靈頓" }),
  C("RU", "Russia", "俄罗斯", {
    en: "Moscow|(?:Saint|St\\.?)\\s*Petersburg|Novosibirsk",
    zh: "俄羅斯|俄国|俄國|莫斯科|圣彼得堡|聖彼得堡|新西伯利亚|新西伯利亞",
  }),

  // —— 其余地区（按英文名字母序）——
  C("AF", "Afghanistan", "阿富汗"),
  C("AX", "Ahvenanmaa", "奥兰群岛", { en: "(?:Å|A)land", zh: "奧蘭群島" }),
  C("AL", "Albania", "阿尔巴尼亚", { zh: "阿爾巴尼亞" }),
  C("DZ", "Algeria", "阿尔及利亚", { zh: "阿爾及利亞" }),
  C("AD", "Andorra", "安道尔", { zh: "安道爾" }),
  C("AO", "Angola", "安哥拉"),
  C("AR", "Argentina", "阿根廷"),
  C("AM", "Armenia", "亚美尼亚", { zh: "亞美尼亞" }),
  C("AT", "Austria", "奥地利", { zh: "奧地利" }),
  C("AZ", "Azerbaijan", "阿塞拜疆"),
  C("BH", "Bahrain", "巴林"),
  C("BD", "Bangladesh", "孟加拉"),
  C("BB", "Barbados", "巴巴多斯", { zh: "巴貝多" }),
  C("BY", "Belarus", "白俄罗斯", { zh: "白俄羅斯" }),
  C("BE", "Belgium", "比利时", { zh: "比利時" }),
  C("BZ", "Belize", "伯利兹", { zh: "貝里斯|貝里茲" }),
  C("BJ", "Benin", "贝宁", { zh: "貝寧" }),
  C("BM", "Bermuda", "百慕达", { zh: "百慕達" }),
  C("BT", "Bhutan", "不丹"),
  C("BO", "Bolivia", "玻利维亚", { zh: "玻利維亞" }),
  C("BA", "Bosnia and Herzegovina", "波斯尼亚和黑塞哥维那", { zh: "波斯尼亞和黑塞哥維那|波黑", ab: "BiH" }),
  C("BW", "Botswana", "博茨瓦纳", { zh: "波札那" }),
  C("BR", "Brazil", "巴西"),
  C("VG", "British Virgin Islands", "英属维京群岛", { zh: "英属维尔?京(?:群岛)?|英屬維爾?京(?:群島)?", ab: "BVI" }),
  C("BN", "Brunei", "文莱", { zh: "文萊|汶萊" }),
  C("BG", "Bulgaria", "保加利亚", { zh: "保加利亞" }),
  C("BF", "Burkina Faso", "布基纳法索", { zh: "布基納法索" }),
  C("BI", "Burundi", "布隆迪"),
  C("KH", "Cambodia", "柬埔寨", { zh: "高棉" }),
  C("CM", "Cameroon", "喀麦隆", { zh: "喀麥隆" }),
  C("CA", "Canada", "加拿大"),
  C("CV", "Cabo Verde", "佛得角", { en: "Cape\\s*Verde", zh: "維德角" }),
  C("KY", "Cayman Islands", "开曼群岛", { en: "Caymans?", zh: "开曼|開曼(?:群島)?" }),
  C("CF", "Central African Republic", "中非共和国", { zh: "中非", ab: "CAR" }),
  C("TD", "Chad", "乍得", { zh: "查德" }),
  C("CL", "Chile", "智利"),
  C("CO", "Colombia", "哥伦比亚", { zh: "哥倫比亞" }),
  C("KM", "Comoros", "科摩罗", { zh: "葛摩" }),
  C("CG", "Congo-Brazzaville", "刚果(布)", {
    en: "Republic\\s*of\\s*(?:the\\s*)?Congo|Congo\\s*-?\\s*Brazzaville",
    zh: "[刚剛]果[(（]?布[)）]?",
  }),
  C("CD", "Congo-Kinshasa", "刚果(金)", {
    en: "Democratic\\s*Republic\\s*of\\s*(?:the\\s*)?Congo|Congo\\s*-?\\s*Kinshasa",
    zh: "[刚剛]果[(（]?金[)）]?",
    ab: "DRC",
  }),
  C("CR", "Costa Rica", "哥斯达黎加", { zh: "哥斯達黎加" }),
  C("CI", "Côte d'Ivoire", "科特迪瓦", { en: "C(?:ô|o)te\\s*d['’]?\\s*Ivoire|Ivory\\s*Coast", zh: "象牙海岸" }),
  C("HR", "Croatia", "克罗地亚", { zh: "克羅地亞" }),
  C("CU", "Cuba", "古巴"),
  C("CW", "Curacao", "库拉索", { en: "Cura(?:ç|c)ao", zh: "庫拉索" }),
  C("CY", "Cyprus", "塞浦路斯", { zh: "賽普勒斯" }),
  C("CZ", "Czech Republic", "捷克", { en: "Czech(?:ia)?" }),
  C("DK", "Denmark", "丹麦", { zh: "丹麥" }),
  C("DJ", "Djibouti", "吉布提", { zh: "吉布地" }),
  C("DO", "Dominican Republic", "多米尼加", { en: "Dominican" }),
  C("EC", "Ecuador", "厄瓜多尔", { zh: "厄瓜多爾" }),
  C("EG", "Egypt", "埃及"),
  C("SV", "El Salvador", "萨尔瓦多", { en: "Salvador", zh: "薩爾瓦多" }),
  C("GQ", "Equatorial Guinea", "赤道几内亚", { zh: "赤道幾內亞" }),
  C("ER", "Eritrea", "厄立特里亚", { zh: "厄利垂亞" }),
  C("EE", "Estonia", "爱沙尼亚", { zh: "愛沙尼亞" }),
  C("SZ", "Eswatini", "斯威士兰", { en: "Swaziland", zh: "史瓦帝尼|斯瓦帝尼" }),
  C("ET", "Ethiopia", "埃塞俄比亚", { zh: "埃塞俄比亞" }),
  C("FO", "Faroe Islands", "法罗群岛", { en: "Faroe", zh: "法羅群島" }),
  C("FJ", "Fiji", "斐济", { zh: "斐濟" }),
  C("FI", "Finland", "芬兰", { en: "Suomi", zh: "芬蘭" }),
  C("GA", "Gabon", "加蓬"),
  C("GM", "Gambia", "冈比亚", { zh: "岡比亞" }),
  C("GE", "Georgia", "格鲁吉亚", { zh: "格魯吉亞" }),
  C("GH", "Ghana", "加纳", { zh: "加納" }),
  C("GI", "Gibraltar", "直布罗陀", { zh: "直布羅陀" }),
  C("GR", "Greece", "希腊", { en: "Hellas", zh: "希臘" }),
  C("GL", "Greenland", "格陵兰", { en: "Kalaallit\\s*Nunaat", zh: "格陵蘭" }),
  C("GU", "Guam", "关岛", { en: "Gu(?:å|a)h(?:å|a)n", zh: "關島" }),
  C("GT", "Guatemala", "危地马拉", { zh: "瓜地馬拉" }),
  C("GN", "Guinea", "几内亚", { zh: "幾內亞" }),
  C("GY", "Guyana", "圭亚那", { zh: "圭亞那" }),
  C("HT", "Haiti", "海地"),
  C("HN", "Honduras", "洪都拉斯", { zh: "宏都拉斯" }),
  C("HU", "Hungary", "匈牙利"),
  C("IS", "Iceland", "冰岛", { zh: "冰島" }),
  C("IR", "Iran", "伊朗", { en: "Persia", zh: "波斯" }),
  C("IQ", "Iraq", "伊拉克"),
  C("IE", "Ireland", "爱尔兰", { zh: "愛爾蘭" }),
  C("IM", "Isle of Man", "马恩岛", { en: "Mann", zh: "馬恩島|曼島" }),
  C("IL", "Israel", "以色列"),
  C("IT", "Italy", "意大利", { zh: "義大利" }),
  C("JM", "Jamaica", "牙买加", { zh: "牙買加" }),
  C("JO", "Jordan", "约旦", { zh: "約旦" }),
  C("KZ", "Kazakhstan", "哈萨克斯坦", { en: "Kazakh", zh: "哈薩克斯坦" }),
  C("KE", "Kenya", "肯尼亚", { zh: "肯尼亞" }),
  C("KW", "Kuwait", "科威特"),
  C("KG", "Kyrgyzstan", "吉尔吉斯斯坦", { en: "Kyrgyz", zh: "吉爾吉斯斯坦" }),
  C("LA", "Laos", "老挝", { zh: "老撾|寮國" }),
  C("LV", "Latvia", "拉脱维亚", { zh: "拉脫維亞" }),
  C("LB", "Lebanon", "黎巴嫩"),
  C("LS", "Lesotho", "莱索托", { zh: "賴索托" }),
  C("LR", "Liberia", "利比里亚", { zh: "賴比瑞亞" }),
  C("LY", "Libya", "利比亚", { zh: "利比亞" }),
  C("LI", "Liechtenstein", "列支敦士登"),
  C("LT", "Lithuania", "立陶宛"),
  C("LU", "Luxembourg", "卢森堡", { en: "Lux", zh: "盧森堡" }),
  C("MO", "Macao", "澳门", { en: "Macau", zh: "澳門" }),
  C("MK", "North Macedonia", "北马其顿", { en: "Macedonia", zh: "北?(?:马其顿|馬其頓)" }),
  C("MG", "Madagascar", "马达加斯加", { zh: "馬達加斯加" }),
  C("MW", "Malawi", "马拉维", { zh: "馬拉維" }),
  C("MV", "Maldives", "马尔代夫", { zh: "馬爾地夫" }),
  C("ML", "Mali", "马里", { zh: "馬利" }),
  C("MT", "Malta", "马耳他", { zh: "馬耳他" }),
  C("MH", "Marshall Islands", "马绍尔群岛", { zh: "馬紹爾群島" }),
  C("MR", "Mauritania", "毛利塔尼亚", { zh: "茅利塔尼亞" }),
  C("MU", "Mauritius", "毛里求斯", { zh: "模里西斯|毛里裘斯" }),
  C("MX", "Mexico", "墨西哥"),
  C("FM", "Micronesia", "密克罗尼西亚", { en: "Federated\\s*States\\s*of\\s*Micronesia", zh: "密克羅尼西亞", ab: "FSM" }),
  C("MD", "Moldova", "摩尔多瓦", { zh: "摩爾多瓦" }),
  C("MC", "Monaco", "摩纳哥", { zh: "摩納哥" }),
  C("MN", "Mongolia", "蒙古"),
  C("ME", "Montenegro", "黑山", { en: "Crna\\s*Gora", zh: "蒙特内格罗|蒙特內哥羅" }),
  C("MA", "Morocco", "摩洛哥"),
  C("MZ", "Mozambique", "莫桑比克", { zh: "莫三比克" }),
  C("MM", "Myanmar", "缅甸", { en: "Burma", zh: "緬甸" }),
  C("NA", "Namibia", "纳米比亚", { zh: "納米比亞" }),
  C("NP", "Nepal", "尼泊尔", { zh: "尼泊爾" }),
  C("NL", "Netherlands", "荷兰", { en: "Holland", zh: "荷蘭" }),
  C("NI", "Nicaragua", "尼加拉瓜"),
  C("NE", "Niger", "尼日尔", { zh: "尼日爾" }),
  C("NG", "Nigeria", "尼日利亚", { zh: "奈及利亞" }),
  C("KP", "North Korea", "朝鲜", { zh: "北韩|北韓", ab: "DPRK" }),
  C("NO", "Norway", "挪威", { en: "Norge" }),
  C("OM", "Oman", "阿曼"),
  C("PK", "Pakistan", "巴基斯坦"),
  C("PW", "Palau", "帕劳", { zh: "帛琉" }),
  C("PS", "Palestine", "巴勒斯坦"),
  C("PA", "Panama", "巴拿马", { zh: "巴拿馬" }),
  C("PG", "Papua New Guinea", "巴布亚新几内亚", { zh: "巴布亞新幾內亞|巴新" }),
  C("PY", "Paraguay", "巴拉圭"),
  C("PE", "Peru", "秘鲁", { zh: "祕魯" }),
  C("PH", "Philippines", "菲律宾", { zh: "菲律賓" }),
  C("PL", "Poland", "波兰", { en: "Polska", zh: "波蘭" }),
  C("PT", "Portugal", "葡萄牙"),
  C("PR", "Puerto Rico", "波多黎各"),
  C("QA", "Qatar", "卡塔尔", { zh: "卡塔爾|卡達" }),
  C("RE", "Réunion", "留尼汪", { en: "R(?:é|e)union", zh: "留尼旺" }),
  C("RO", "Romania", "罗马尼亚", { zh: "羅馬尼亞" }),
  C("RW", "Rwanda", "卢旺达", { zh: "盧旺達" }),
  C("SM", "San Marino", "圣马力诺", { zh: "聖馬利諾" }),
  C("KN", "St Kitts and Nevis", "圣基茨和尼维斯", {
    en: "(?:Saint|St\\.?)\\s*Kitts(?:\\s*(?:and|&)\\s*Nevis)?",
    zh: "聖基茨和尼維斯",
  }),
  C("LC", "St Lucia", "圣卢西亚", { en: "(?:Saint|St\\.?)\\s*Lucia", zh: "聖露西亞" }),
  C("VC", "St Vincent and the Grenadines", "圣文森特和格林纳丁斯", {
    en: "(?:Saint|St\\.?)\\s*Vincent(?:\\s*and\\s*the\\s*Grenadines)?",
    zh: "圣文森特|聖文森(?:及格瑞那丁)?",
  }),
  C("SA", "Saudi Arabia", "沙特阿拉伯", { zh: "沙特|沙烏地(?:阿拉伯)?", ab: "KSA|STC" }),
  C("SN", "Senegal", "塞内加尔", { zh: "塞內加爾" }),
  C("RS", "Serbia", "塞尔维亚", { zh: "塞爾維亞" }),
  C("SC", "Seychelles", "塞舌尔", { zh: "塞舌爾|塞席爾" }),
  C("SL", "Sierra Leone", "塞拉利昂"),
  C("SK", "Slovakia", "斯洛伐克"),
  C("SI", "Slovenia", "斯洛文尼亚", { zh: "斯洛維尼亞" }),
  C("SB", "Solomon Islands", "所罗门群岛", { zh: "所罗门|所羅門(?:群島)?" }),
  C("SO", "Somalia", "索马里", { zh: "索馬利亞|索馬里" }),
  C("ZA", "South Africa", "南非", { ab: "RSA" }),
  C("SS", "South Sudan", "南苏丹", { zh: "南蘇丹" }),
  C("ES", "Spain", "西班牙", { en: "Espa(?:ñ|n)a" }),
  C("LK", "Sri Lanka", "斯里兰卡", { en: "Ceylon", zh: "斯里蘭卡|锡兰|錫蘭" }),
  C("SD", "Sudan", "苏丹", { zh: "蘇丹" }),
  C("SR", "Suriname", "苏里南", { zh: "蘇里南|蘇利南" }),
  C("SE", "Sweden", "瑞典"),
  C("SY", "Syria", "叙利亚", { zh: "敘利亞" }),
  C("TJ", "Tajikistan", "塔吉克斯坦", { zh: "塔吉克" }),
  C("TZ", "Tanzania", "坦桑尼亚", { zh: "坦尚尼亞" }),
  C("TL", "Timor-Leste", "东帝汶", { en: "Timor\\s*-?\\s*Leste|East\\s*Timor", zh: "東帝汶" }),
  C("TG", "Togo", "多哥"),
  C("TO", "Tonga", "汤加", { zh: "東加" }),
  C("TT", "Trinidad and Tobago", "特立尼达和多巴哥", { zh: "千里達及托巴哥|千托" }),
  C("TN", "Tunisia", "突尼斯", { zh: "突尼西亞" }),
  C("TM", "Turkmenistan", "土库曼斯坦", { zh: "土库曼|土庫曼(?:斯坦)?" }),
  C("VI", "U.S. Virgin Islands", "美属维京群岛", {
    en: "U\\.?\\s*S\\.?\\s*Virgin\\s*Islands",
    zh: "美属维尔?京(?:群岛)?|美屬維京(?:群島)?",
    ab: "USVI",
  }),
  C("UG", "Uganda", "乌干达", { zh: "烏干達" }),
  C("UA", "Ukraine", "乌克兰", { zh: "烏克蘭" }),
  C("UY", "Uruguay", "乌拉圭", { zh: "烏拉圭" }),
  C("UZ", "Uzbekistan", "乌兹别克斯坦", { en: "Uzbek", zh: "乌兹别克|烏茲別克(?:斯坦)?" }),
  C("VU", "Vanuatu", "瓦努阿图", { zh: "萬那杜" }),
  C("VA", "Vatican", "梵蒂冈", { en: "Holy\\s*See", zh: "梵蒂岡" }),
  C("VE", "Venezuela", "委内瑞拉", { zh: "委內瑞拉" }),
  C("VN", "Vietnam", "越南", { en: "Viet\\s*Nam" }),
  C("EH", "Western Sahara", "西撒哈拉"),
  C("YE", "Yemen", "也门", { zh: "也門|葉門" }),
  C("ZM", "Zambia", "赞比亚", { zh: "尚比亞|贊比亞" }),
  C("ZW", "Zimbabwe", "津巴布韦", { zh: "津巴布韋|辛巴威" }),
];

// 预编译：每个国家三条全局正则（中文/国旗、英文、大写代码），只在脚本加载时构建一次。
COUNTRY_TABLE.forEach(c => {
  const tokenAlt = c.tokens.map(t => `${escapeRe(t)}|${escapeRe(t.toLowerCase())}(?=[0-9_-])`).join("|");
  c.patterns = [
    new RegExp(`(${c.zhSrc})`, "g"),
    new RegExp(`${NO_LETTER_BEFORE}(${c.enSrc})${NO_LETTER_AFTER}`, "gi"),
    new RegExp(`${NO_LETTER_BEFORE}(${tokenAlt})${NO_LETTER_AFTER}`, "g"),
  ];
});

// 线路表：[英文显示, 中文显示, 英文匹配(带词边界), 中文匹配]。顺序即排序优先级。
const LINE_TABLE = [
  ["CN2 GIA", "CN2 GIA", "cn2\\s*gia|cn2|gia", ""],
  ["AS9929", "AS9929", "as9929|9929|unicom\\s*9929|china\\s*unicom\\s*9929", ""],
  ["CMI", "CMI", "cmi|cm-international|china\\s*mobile\\s*international|cmcc\\s*international", ""],
  ["IPLC", "IPLC", "iplc|i-p-l-c", ""],
  ["IEPL", "IEPL", "iepl|i-e-p-l", ""],
  ["BGP", "BGP", "bgp", ""],
  ["UDP", "UDP", "udp", ""],
  ["CORE", "核心", "core", "核心"],
  ["EDGE", "边缘", "edge", "边缘|邊緣"],
  ["ADV", "高级", "adv|advanced", "高级|高級"],
  ["STD", "标准", "std|standard", "标准|標準"],
  ["SP", "特殊", "sp|special", "特殊"],
  ["EXP", "实验", "exp|experiment|experimental", "实验|實驗"],
  ["IDC", "商宽", "idc|data\\s*center", "商宽|商寬|商业|数据中心"],
  ["RES", "家宽", "res|residential", "家宽|家寬|家庭宽带|家庭寬帶|家庭|住宅"],
  ["DL", "专线", "dl|dedicated(?:\\s*line)?", "专线|專線"],
  ["GAME", "游戏", "game|gaming", "游戏|遊戲"],
  ["SHOP", "购物", "shop|shopping|e-?com(?:merce)?", "购物|購物"],
  ["LB", "负载均衡", "lb|load\\s*balanc(?:e|er|ing)", "负载均衡|負載均衡|负载平衡|負載平衡|负载分担|負載分擔|负载共享|負載共享|均衡器"],
].map(([en, zh, enPat, zhPat]) => ({
  en,
  zh,
  patterns: [
    enPat ? new RegExp(`${NO_LETTER_BEFORE}(?:${enPat})${NO_LETTER_AFTER}`, "i") : null,
    zhPat ? new RegExp(zhPat) : null,
  ].filter(Boolean),
}));

// 自定义标签：解析 “关键词>显示名|关键词2”。
// 关键词首尾若是字母或数字，则要求它在原名中两侧不紧挨字母数字；汉字关键词不设边界。
const CUSTOM_RULES = OPT.tags
  .split("|")
  .map(s => s.trim())
  .filter(Boolean)
  .map(item => {
    const cut = item.indexOf(">");
    const from = (cut === -1 ? item : item.slice(0, cut)).trim();
    const to = (cut === -1 ? item : item.slice(cut + 1)).trim() || from;
    if (!from) return null;
    const head = /^[A-Za-z0-9]/.test(from) ? "(?:^|[^A-Za-z0-9])" : "";
    const tail = /[A-Za-z0-9]$/.test(from) ? "(?![A-Za-z0-9])" : "";
    return { to, re: new RegExp(head + escapeRe(from) + tail, "i") };
  })
  .filter(Boolean);

// ════════════════════════════ 四、识别 ════════════════════════════

function looksInvalid(name) {
  return INVALID_ZH.test(name) || INVALID_EN.test(name);
}

// 找出名称里所有国家命中的位置；捕获组 1 是去掉左边界字符后的真正匹配内容。
function collectCountryHits(name) {
  const hits = [];
  COUNTRY_TABLE.forEach((country, order) => {
    country.patterns.forEach(re => {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(name)) !== null) {
        const start = m.index + m[0].length - m[1].length;
        hits.push({ order, start, end: start + m[1].length });
        if (m[0].length === 0) re.lastIndex++;
      }
    });
  });
  return hits;
}

function detectCountry(name) {
  const hits = collectCountryHits(name);
  if (hits.length === 0) return null;
  // 被别国更长的匹配完全覆盖的命中作废（白俄罗斯 ⊃ 俄罗斯）
  const survivors = hits.filter(
    h => !hits.some(o => o.order !== h.order && o.start <= h.start && o.end >= h.end && o.end - o.start > h.end - h.start)
  );
  const winner = survivors.reduce((a, b) => (b.order < a.order ? b : a));
  return { order: winner.order, info: COUNTRY_TABLE[winner.order] };
}

const SUPERSCRIPT_DIGITS = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9" };

// 倍率识别，按可靠程度依次尝试；都不中返回 null。
function detectRate(name) {
  let m = name.match(/ˣ([⁰¹²³⁴⁵⁶⁷⁸⁹]+)|([⁰¹²³⁴⁵⁶⁷⁸⁹]+)ˣ/);
  if (m) return Number(Array.from(m[1] || m[2]).map(ch => SUPERSCRIPT_DIGITS[ch]).join(""));
  m = name.match(/倍率\s*[:：]?\s*(\d+(?:\.\d+)?)/);
  if (m) return Number(m[1]);
  // 前缀写法：×2、x0.5（x 前面不能是字母，避免 “vmess-x2ray” 之类）
  m = name.match(/(?:^|[^A-Za-z])(?:×\s*|[xX])(\d+(?:\.\d+)?)/);
  if (m) return Number(m[1]);
  // 后缀写法：2×、0.5倍、3x（x 后面不能是字母，且 x 必须紧贴数字）
  m = name.match(/(\d+(?:\.\d+)?)(?:\s*[×倍]|[xX](?![A-Za-z]))/);
  if (m) return Number(m[1]);
  return null;
}

function detectLines(name) {
  const found = [];
  LINE_TABLE.forEach((line, order) => {
    if (line.patterns.some(re => re.test(name))) found.push(order);
  });
  return found;
}

function detectCustom(name) {
  const found = [];
  CUSTOM_RULES.forEach((rule, order) => {
    if (rule.re.test(name)) found.push(order);
  });
  return found;
}

// ════════════════════════════ 五、倍率区间 ════════════════════════════

function parseRateRange(text) {
  if (!text) return null;
  const num = s => (/^-?\d+(?:\.\d+)?$/.test(s) ? Number(s) : NaN);
  const rules = [];
  for (const rawPart of text.split(",")) {
    const part = rawPart.trim();
    if (!part) continue;
    const negate = part[0] === "!";
    const bounds = (negate ? part.slice(1) : part).split("|").map(s => s.trim());
    if (bounds.length > 2) return badRange(text);
    let lo, hi;
    if (bounds.length === 1) {
      lo = hi = num(bounds[0]);
    } else {
      lo = bounds[0] === "" ? -Infinity : num(bounds[0]);
      hi = bounds[1] === "" ? Infinity : num(bounds[1]);
    }
    if (isNaN(lo) || isNaN(hi) || lo > hi) return badRange(text);
    rules.push({ negate, lo, hi });
  }
  return rules.length ? rules : null;
}

function badRange(text) {
  console.log(`[rename] rateFilter="${text}" 无法解析，已忽略倍率筛选`);
  return null;
}

const RATE_RULES = parseRateRange(OPT.rateFilter);

function rateAllowed(rate) {
  return RATE_RULES.some(r => {
    const inside = rate >= r.lo && rate <= r.hi;
    return r.negate ? !inside : inside;
  });
}

// ════════════════════════════ 六、排序 / 分组 / 编号 ════════════════════════════

// 逐位比较两个数组，短的一方缺位视为 filler（即“没有这一项”排在后面）
function compareSeq(a, b, filler) {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const x = i < a.length ? a[i] : filler;
    const y = i < b.length ? b[i] : filler;
    if (x !== y) return x - y;
  }
  return 0;
}

// 自定义标签排序键：对每条规则，命中记规则序号，未命中记规则总数
function customKey(entry) {
  return CUSTOM_RULES.map((_, i) => (entry.custom.indexOf(i) !== -1 ? i : CUSTOM_RULES.length));
}

function compareEntries(a, b) {
  return (
    a.country.order - b.country.order ||
    (a.rate === null ? Infinity : a.rate) - (b.rate === null ? Infinity : b.rate) ||
    compareSeq(a.lines.length ? a.lines : [LINE_TABLE.length], b.lines.length ? b.lines : [LINE_TABLE.length], LINE_TABLE.length) ||
    compareSeq(customKey(a), customKey(b), CUSTOM_RULES.length) ||
    a.pos - b.pos
  );
}

// 同一国家的节点聚到一起；国家之间按首次出现的先后，国家内部保持原有先后。
function groupByCountry(entries) {
  const buckets = new Map();
  entries.forEach(e => {
    const key = e.country.info.code;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(e);
  });
  return Array.from(buckets.values());
}

function formatIndex(n) {
  return String(n).padStart(OPT.seqWidth, "0");
}

// ════════════════════════════ 七、拼接名称 ════════════════════════════

// 单字符分隔符两边补空格；若分隔符本身是空白则不补。
function spaced(sep) {
  return isBlank(sep) ? sep : ` ${sep} `;
}

function buildAttrLabel(entry) {
  const items = [];
  if (OPT.showRate && entry.rate !== null) items.push(`${entry.rate}×`);
  if (OPT.showLine) {
    const lang = OPT.lang === "zh" ? "zh" : "en";
    entry.lines.forEach(i => items.push(LINE_TABLE[i][lang]));
  }
  entry.custom.forEach(i => {
    const label = CUSTOM_RULES[i].to;
    if (items.indexOf(label) === -1) items.push(label);
  });
  if (items.length === 0) return "";
  const body = items.join(OPT.attrJoin);
  const [l, r] = OPT.attrWrap;
  return r === undefined ? (isBlank(l) ? l : `${l} `) + body : l + body + r;
}

function buildName(entry) {
  const c = entry.country.info;
  let core = c[OPT.lang];
  if (entry.index !== null) {
    const [l, r] = OPT.seqSep;
    core += l + formatIndex(entry.index) + (r === undefined ? "" : r);
  }
  const attr = buildAttrLabel(entry);
  const body = (OPT.flag ? `${c.flag} ` : "") + core + (attr ? ` ${attr}` : "");

  if (!OPT.brand) return body;
  const [l, r] = OPT.brandSep;
  if (OPT.brandAtTail) {
    return r === undefined ? body + spaced(l) + OPT.brand : `${body} ${l}${OPT.brand}${r}`;
  }
  return r === undefined ? OPT.brand + spaced(l) + body : `${l}${OPT.brand}${r} ${body}`;
}

function applyQuic(proxy) {
  if (OPT.noQuic) proxy["block-quic"] = "on";
  else delete proxy["block-quic"];
}

// ════════════════════════════ 八、入口 ════════════════════════════

function operator(proxies) {
  const input = Array.isArray(proxies) ? proxies : [];
  const candidates = OPT.dropJunk ? input.filter(p => !looksInvalid(String((p && p.name) || ""))) : input;

  const recognized = [];
  const unrecognized = [];
  candidates.forEach((proxy, pos) => {
    const name = String((proxy && proxy.name) || "");
    const country = detectCountry(name);
    if (!country) {
      if (!OPT.dropUnknown) unrecognized.push(proxy);
      return;
    }
    recognized.push({
      proxy,
      pos,
      country,
      rate: detectRate(name),
      lines: detectLines(name),
      custom: detectCustom(name),
      index: null,
    });
  });

  let picked = RATE_RULES ? recognized.filter(e => e.rate === null || rateAllowed(e.rate)) : recognized;
  if (OPT.sort) picked = picked.slice().sort(compareEntries);

  const ordered = [];
  groupByCountry(picked).forEach(group => {
    const numbered = !(OPT.seqHideSingle && group.length === 1);
    group.forEach((entry, i) => {
      entry.index = numbered ? i + 1 : null;
      entry.proxy.name = buildName(entry);
      ordered.push(entry.proxy);
    });
  });

  const output = ordered.concat(unrecognized);
  output.forEach(applyQuic);
  return output;
}

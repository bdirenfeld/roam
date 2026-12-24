/**
 * One code per country (24 Dec 2026), so Canada's feed, the State Department's and a trip's own places mean the
 * same country. The State Department's two-letter codes are not the usual ones: AU is Austria, AS is Australia.
 */
const ISO = ("AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CD CF CG CH CI CK CL CM CN CO CR CU CV CW CY CZ "
  + "DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FK FM FR GA GB GD GE GF GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KI KM KN KP KR KW KY KZ "
  + "LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PR PS PT PW PY QA "
  + "RE RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VC VE VG VI VN VU WS XK YE YT ZA ZM ZW").split(" ");

/** The State Department's code → the usual one. */
export const US_CODES: Record<string, string> = Object.fromEntries((
  "A1:BQ A2:GF AA:AW AC:AG AE:AE AF:AF AG:DZ AJ:AZ AL:AL AM:AM AN:AD AO:AO AR:AR AS:AU AU:AT AV:AI AY:AQ BA:BH BB:BB BC:BW BD:BM BE:BE BF:BS BG:BD BH:BZ BK:BA BL:BO BM:MM BN:BJ BO:BY BP:SB BR:BR BT:BT BU:BG BX:BN BY:BI "
  + "CA:CA CB:KH CD:TD CE:LK CF:CG CG:CD CH:CN CI:CL CJ:KY CM:CM CN:KM CO:CO CS:CR CT:CF CU:CU CV:CV CY:CY DA:DK DJ:DJ DO:DM DR:DO EC:EC EG:EG EI:IE EK:GQ EN:EE ER:ER ES:SV ET:ET EZ:CZ FI:FI FJ:FJ FM:FM FP:PF FR:FR "
  + "GA:GM GB:GA GG:GE GH:GH GJ:GD GL:GL GM:DE GP:GP GR:GR GT:GT GV:GN GW:GW GY:GY HA:HT HK:HK HO:HN HR:HR HU:HU IC:IS ID:ID IN:IN IR:IR IS:IL IT:IT IV:CI IZ:IQ JA:JP JM:JM JO:JO KE:KE KG:KG KN:KP KR:KI KS:KR KU:KW KV:XK KZ:KZ "
  + "LA:LA LE:LB LG:LV LH:LT LI:LR LO:SK LS:LI LT:LS LU:LU LY:LY MA:MG MC:MO MD:MD MF:MF MG:MN MH:MS MI:MW MJ:ME MK:MK ML:ML MO:MA MP:MU MQ:MQ MR:MR MT:MT MU:OM MV:MV MX:MX MY:MY MZ:MZ NC:NC NG:NE NH:VU NI:NG NL:NL NN:SX NO:NO NP:NP NR:NR NS:SR NT:BL NU:NI NZ:NZ "
  + "OD:SS PA:PY PE:PE PK:PK PL:PL PM:PA PO:PT PP:PG PS:PW QA:QA RI:RS RM:MH RO:RO RP:PH RS:RU RW:RW SA:SA SC:KN SE:SC SF:ZA SG:SN SI:SI SL:SL SN:SG SO:SO SP:ES SR:CH ST:LC SU:SD SW:SE SY:SY TA:TO TD:TT TH:TH TI:TJ TK:TC TN:TO TO:TG TP:ST TS:TN TT:TL TU:TR TV:TV TW:TW TX:TM TZ:TZ "
  + "UC:CW UG:UG UK:GB UP:UA UV:BF UY:UY UZ:UZ VC:VC VE:VE VI:VG VM:VN WA:NA WS:WS WZ:SZ YM:YE ZA:ZM ZI:ZW").split(" ").map((x) => x.split(":")));

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").replace(/\bst\b\.?/g, "saint").replace(/[^a-z]+/g, " ").trim().replace(/^the /, "");
const names = new Intl.DisplayNames(["en"], { type: "region" });
const OTHER: Record<string, string> = {
  usa: "US", "united states of america": "US", uk: "GB", "great britain": "GB", england: "GB", scotland: "GB", wales: "GB", "northern ireland": "GB", turkey: "TR", turkiye: "TR", "czech republic": "CZ", burma: "MM", myanmar: "MM",
  "hong kong": "HK", macau: "MO", macao: "MO", gaza: "PS", "west bank": "PS", palestine: "PS", bonaire: "BQ", "saba and sint eustatius": "BQ", "french saint martin": "MF", "democratic republic of the congo": "CD", "republic of the congo": "CG", "republic of congo": "CG",
  micronesia: "FM", "federated states of micronesia": "FM", "saint vincent and the grenadines": "VC", "kyrgyz republic": "KG", "cabo verde": "CV", "cape verde": "CV", naoero: "NR", "ivory coast": "CI", "cote d ivoire": "CI", swaziland: "SZ", macedonia: "MK", holland: "NL", "east timor": "TL",
};
const BY_NAME = new Map<string, string>([...ISO.map((c): [string, string] => [plain(names.of(c) ?? c), c]), ...Object.entries(OTHER)]);

/** "Italy", "Türkiye", "USA" → its code; null when it isn't a country (Tuscany, Hawaii). */
export const codeOf = (name: string | null | undefined): string | null => (name ? BY_NAME.get(plain(name)) ?? null : null);

const THE = new Set("AE BS CD CF CG DO GB GM KM KY MH MV NL PH SB SC TC US VG VI".split(" "));
/** "Italy"; "the Netherlands" inside a sentence. */
export function countryName(code: string, inSentence = false): string {
  let n = code;
  try { n = names.of(code) ?? code; } catch { /* a code of Canada's own, like PT-20 */ }
  return inSentence && THE.has(code) ? `the ${n}` : n;
}

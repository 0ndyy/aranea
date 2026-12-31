export const SPEND = ['Food', 'Home', 'Transport', 'Clothes', 'Fun', 'Travel', 'Health', 'Education', 'Shopping', 'Subscriptions', 'Friends and family', 'Gifts', 'Cash from ATM', 'Fees', 'Other'] as const;
export const OWN = 'Own transfer', INVEST = 'Investments', PENSION = 'Pension savings', INCOME = 'Income', INTEREST = 'Dividends and interest', REFUND = 'Refunds', FRIENDS = 'Friends and family', GIFTS = 'Gifts', ATM = 'Cash from ATM', NONE = 'No category';
/** Categories that were called something else before. Saved payments and rules keep the old name, so it's translated when they're read. */
const OLD: Record<string, string> = { Friends: FRIENDS, School: 'Education', 'To investments': INVEST };
export const nowCalled = (cat: string) => OLD[cat] ?? cat;
/** Chart colours, kept calm. Seven that people with colour blindness can tell apart side by side in this order, greys for the rest. */
export const COLORS: Record<string, string> = { Shopping: '#CA7D64', Travel: '#9A88D1', Transport: '#3EA892', Home: '#B99343', Fun: '#BC7399', Food: '#639CD6', [FRIENDS]: '#739E51', [GIFTS]: '#C9CFD8', [ATM]: '#9BA3AF', Subscriptions: '#C9CFD8', Clothes: '#9BA3AF', Health: '#C9CFD8', Education: '#9BA3AF', Fees: '#747C89', Other: '#747C89', [NONE]: '#747C89', [INCOME]: '#7FC4A3', [INTEREST]: '#7FC4A3', [REFUND]: '#7FC4A3', [INVEST]: '#5BB0A0', [PENSION]: '#9A88D1', [OWN]: '#7A828E' };
export const colorOf = (cat: string) => COLORS[cat] ?? '#747C89';
export const PICKS = [...SPEND, OWN, INVEST, PENSION], PICKS_IN = [INCOME, INTEREST, REFUND, ...PICKS];
export const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const GENERIC = new Set(['karta', 'card', 'payment', 'prevod', 'uhrada', 'inkaso', 'vyber', 'bankomat', 'atm', 'transfer']);
/** The part of a payment's name that stays the same each time: "ALBERT 0512 PRAHA 6" and "Albert 0377 Brno" share "albert". */
export const merchantKey = (name: string) => {
  const w = plain(name).replace(/\b(s\.?r\.?o\.?|a\.?s\.?|platba|kartou|nakup|dekujeme|cz|praha|brno|ostrava|plzen|olomouc|liberec|gmbh|inc|ltd|com|www|paypal|sumup|gopay|zettle)\b/g, ' ').replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(x => x.length > 2);
  if (w.length && w.every(x => GENERIC.has(x))) return plain(name).replace(/\s+/g, ' ').trim();
  return w.length ? w.slice(0, 2).join(' ') : plain(name).replace(/\s+/g, ' ').trim();
};
const GUESS: [string, RegExp][] = [
  [ATM, /vyber (hotovosti|z bankomatu|z atm)|bankomat|\batm\b|cash withdrawal/],
  [PENSION, /penzijn|sporiteln\w*\W+penz|\bdps\b|duchodov\w* (sporen|spolecn)/],
  [INVEST, /trading ?212|conseq|degiro|xtb|interactive brokers|portu|patria/],
  ['Food', /albert|billa|lidl|kaufland|tesco|penny|globus|\bdm\b.*potrav|potravin|zabka|rohlik|kosik|coop|makro|restaura|bistro|kavarna|cafe|coffee|pekar|bageter|mcdonald|kfc|burger|pizza|wolt|foodora|bolt ?food|dameja|menza|kantyn|jidel|cukrarn|hospod|sushi|kebab|starbucks|costa/],
  ['Transport', /ceske drahy|\bcd\b|regiojet|student agency|leo ?express|flixbus|dpp|dpmb|pid ?litac|litack|jizden|bolt|uber|liftago|benzin|shell|\bomv\b|orlen|\bmol\b|parkov|nextbike|rekola|idos|arriva/],
  ['Subscriptions', /spotify|netflix|youtube|google one|icloud|apple\.com|disney|hbo|\bmax\b|openai|anthropic|claude|patreon|github|adobe|microsoft|vodafone|t-?mobile|\bo2\b|kaktus|dropbox|notion|playstation plus|xbox/],
  ['Clothes', /zara|h ?& ?m|\bhm\b|c ?& ?a|reserved|zalando|about ?you|decathlon|sportisimo|footshop|nike|adidas|vinted|deichmann|bata|ccc|primark|new yorker|pull ?& ?bear|bershka/],
  ['Health', /lekarn|pilulka|dr\.? ?max|benu|doktor|zubar|nemocnic|optik|dermatolog|fitness|fitko|gym|posilovn|multisport|rossmann|\bdm\b drogerie|teta/],
  ['Fun', /cinema|kino|steam|playstation|nintendo|epic games|ticketmaster|goout|ticketportal|divadlo|koncert|muzeum|zoo|bowling|club|bar\b/],
  ['Travel', /booking|airbnb|hotel|hostel|ryanair|wizz|kiwi|easyjet|letist|smartwings|ceske aerolinie|agoda/],
  ['Education', /univerzit|\bcvut\b|\bvse\b|\bmuni\b|\buk\b|kolej|skripta|knihkupec|luxor|dobrovsky|megaknihy|skoln|udemy|coursera|duolingo|kurz\b/],
  [GIFTS, /\bdar(ek|ky|ku|kov\w*)?\b|kvetin|\bgift/],
  ['Home', /najem|ikea|jysk|obi\b|hornbach|bauhaus|\bcez\b|\bpre\b|innogy|e\.?on|plyn|elektrin|voda|internet|pojist/],
  ['Shopping', /alza|czc|datart|mall\.|amazon|aliexpress|temu|allegro|ebay|electro ?world|action|pepco|tedi|flying tiger/],
  ['Fees', /poplat|uroky z|dan z urok|\bfee\b/],
  [INCOME, /vyplat|mzda|stipend|payroll|salary/],
];
/** Interest or a dividend, from the name, the note or what the bank calls it. Only money coming in is ever asked about. */
export const isPaid = (text: string) => /\burok|\binterest\b|\bdividend/.test(plain(text));
/** Money back from a shop: it says so, or it came to a card. A tax return isn't one, that's money earned. Asked only about money coming in. */
export const isRefund = (text: string, hint = '') => { const t = plain(`${text} ${hint}`), type = plain(hint).split('|')[1] ?? ''; return !/\bdan(e|i|ova|ove|ovy)?\b|financni urad|\btax\b/.test(t) && (/\bvracen|\bvratk|\brefund|\breklamac|\bdobropis|\bstorno/.test(t) || (/\bkart(ou|y|a)\b|\bcard\b/.test(type) && !/vklad|deposit/.test(type))); };
/** A first guess from the name. `sure` leaves out "anything that came in is income". The person's own choices (rules) always win over it. */
export function guess(text: string, amt: number, sure = false): string | undefined {
  const t = plain(text); if (amt > 0 && isPaid(t)) return INTEREST;
  for (const [cat, re] of GUESS) if (re.test(t) && (cat !== INCOME || amt > 0)) return cat;
  return amt > 0 && !sure ? INCOME : undefined;
}

const BANK: [string, RegExp][] = [
  [ATM, /vyber (hotovosti|z bankomatu)|bankomat/], [GIFTS, /\bdar(ek|ky|y)?\b/],
  [PENSION, /penzijn|duchodov\w* spor/],
  [OWN, /mezi (vlastnimi|svymi|mymi|vasimi) ucty|vlastni prevod/], ['Food', /potravin|supermarket|restaurac|jidlo|kavarn|obcerstv/], ['Subscriptions', /predplat|telefon|mobilni tarif|streaming/], ['Home', /bydlen|domacnost|najem|energie|zahrad|nabytek/], ['Transport', /doprav|\bauto(?!mat)|pohonn|benzin|jizdn/], ['Clothes', /oblec|obuv|\bmoda/],
  ['Health', /zdrav|lekar|drogeri|kosmet|krasa|\bsport/], ['Education', /vzdelav|skol|\bkniz|\bknih/], ['Travel', /cestov|dovolen|ubytov/], ['Fun', /zabav|kultur|volny cas|hobby|konic/], ['Shopping', /nakup|elektro/], ['Fees', /poplat/],
];
/** George's "category | type of payment", used only when the name says nothing. The type is trusted only for own transfers, cash and fees: "Nákup kartou" says nothing about what was bought. */
export const fromBank = (hint: string) => { const [cat, type = ''] = plain(hint).split('|'); return BANK.find(([n, re]) => re.test(cat) || ((n === OWN || n === ATM || n === 'Fees') && re.test(type)))?.[0]; };

const FIRM = /\b(s\.? ?r\.? ?o|a\.? ?s|spol|z\.? ?s|v\.? ?o\.? ?s|gmbh|ltd|inc|nadac\w*|urad\w*|fond\w*|obec|mest\w*|klub\w*|skol\w*|univerzit\w*|fakult\w*|kolej\w*|bank\w*|pojist\w*|sporiteln\w*|druzstv\w*|spolecn\w*|sdruzen\w*|ministerstv\w*|financn\w*|sprav\w*|ucet|uctu|platb\w*|uhrad\w*|najem\w*|energi\w*|servis\w*|shop|store|cz|group|praha|brno)\b/;
export const nameKey = (name: string) => plain(name).split(/[\s,]+/).filter(Boolean).sort().join(' ');
/** Money sent to or received from somebody with a first name and a surname, not a shop or a company. */
export const isPerson = (name: string, hint: string) => { const type = plain(hint).split('|')[1] ?? ''; return /uhrad|prevod|platba na/.test(type) && !/kart|inkas|poplat/.test(type) && /^\p{L}[\p{L}'.-]+(,? \p{L}[\p{L}'.-]+){1,2}$/u.test(name.trim()) && !FIRM.test(plain(name)); };

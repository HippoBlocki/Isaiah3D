'use strict';
// Extra "smart" answers for the built-in (free, rule-based) assistant: shopping advice, budgets, 3D-printing know-how, small talk.
// Public information only. Nothing here reads owner/admin data.
const { q, productView, fmtMinutes } = require('./core');
const PUB = "status IN ('published','coming_soon')";
const money = (c) => `$${(c / 100).toFixed(2)}`;
const pool = () => q.all(`SELECT * FROM products WHERE ${PUB} ORDER BY sales DESC, id DESC LIMIT 300`).map((p) => productView(p));
const inStockColors = (p) => p.colors.filter((c) => c.available).map((c) => c.name);

function line(p) {
  const bits = [money(p.price_cents), p.dims || `${p.size_mm} mm`, p.made_to_order ? 'made to order' : 'in stock'];
  const c = inStockColors(p).slice(0, 4); if (c.length) bits.push(c.join('/'));
  return `• ${p.name} — ${bits.join(', ')}`;
}
function listReply(intro, products) { return `${intro}\n${products.map(line).join('\n')}\nTap a card below to see photos and the 3D preview.`; }

const THEMES = [
  { re: /\b(kid|kids|child|children|toddler|boy|girl|nephew|niece|son|daughter|birthday)\b/, cats: /toys|animals|dragon/i, why: 'playful designs' },
  { re: /\b(desk|office|work ?space|workspace|study|school|organi[sz]er|phone)\b/, cats: /desk|office/i, why: 'desk-related designs' },
  { re: /\b(gift|present|surprise|christmas|holiday|anniversary|valentine|mother|father|mom|dad|friend|teacher)\b/, cats: /gift|keychain|dragon|animals|decor/i, why: 'gift-oriented designs' },
  { re: /\b(pet|dog|cat|puppy|kitten|animal)\b/, cats: /animals|pets/i, why: 'animal-themed designs' },
  { re: /\b(decor|decoration|home|room|shelf|vase|lamp|display)\b/, cats: /decor/i, why: 'decor-focused designs' },
  { re: /\b(game|toy|play|fidget)\b/, cats: /toys|games/i, why: 'toy and game designs' },
  { re: /\b(dragon|fantasy|wizard|castle)\b/, cats: /dragon|fantasy/i, why: 'fantasy-themed designs' },
];

const FAQ = [
  [/\b(pla)\b.*\b(petg)\b|\b(petg)\b.*\b(pla)\b|difference between (pla|petg|abs|tpu)|which (material|filament)|pla or petg|best material/, 'PLA is the everyday choice: crisp detail, lots of colors, easy to print, a little brittle, and it softens in a hot car (about 55–60 °C). PETG is tougher and a bit flexible, handles heat and moisture better, and is great for functional parts, with slightly less fine detail. ABS handles more heat but needs an enclosure and smells while printing. TPU is rubbery and flexible, for grips and bumpers. Not sure? Tell me what it will be used for and I will suggest one.'],
  [/\bwarp|curling|lifting (off|from)|corner(s)? lift|not sticking|bed adhesion|first layer/, "Warping happens when plastic cools and contracts unevenly, which can pull the corners away from the build surface. It is affected by first-layer adhesion, the condition of the build surface, drafts, and the material's temperature requirements. Follow the printer manufacturer's guidance for that filament. If an Isaiah 3D print arrived warped, send us a photo so we can review it."],
  [/\bstring(s|ing|y)?\b|\bwhiskers|oozing|hair(s)? on (my )?print/, "Stringing is thin strands of plastic left between parts as the nozzle travels. Common causes include moisture in filament, a nozzle temperature that is too high for that material, and printer-specific travel or retraction settings. Use the filament maker's storage guidance and the correct material preset for your printer rather than copying settings from another machine. Do not use a flame or heat gun to remove strands. If an Isaiah 3D print has stringing, send us a photo so we can check it."],
  [/\bsupport(s)?\b|overhang|bridge/, 'Supports are thin temporary structures that hold up overhangs steeper than about 45°. Our models are designed to print with as few as possible, and we remove and clean them before pickup. If you design something in the Design Studio, the printability check tells you if it needs supports.'],
  [/\binfill|how strong|strong enough|durable|break|sturdy|unbreakable|hold (my )?(phone|weight)|weight limit/, 'Strength depends on material, wall thickness and infill. PETG is tougher than PLA, thicker walls help more than extra infill, and prints are weakest between layers, so they resist pressing down better than bending apart. For something load-bearing like a phone stand, ask for PETG and a thicker wall in a custom order and we will tell you what is realistic.'],
  [/\bfood( |-)?safe|eat (off|from)|dishwasher|microwave|drink(ing)?/, 'We do not recommend 3D prints for food contact. Layer lines can trap bacteria and filament is not certified food-grade. Decor, desk items and toys are fine; for anything that touches food, please use a proper food-safe product.'],
  [/\bwaterproof|outdoor|\brain\b|\bsun(light)?\b|\buv\b|\bheat\b|hot car|melt/, 'PLA is fine indoors but can soften in a hot car or direct summer sun. PETG handles outdoors, moisture and moderate heat much better, so ask for PETG for anything that will sit outside or in a car.'],
  [/\bpaint|sand|glue|finish|smooth|post.?process|clean/, 'Prints can be sanded (start around 220 grit), primed and painted with acrylics. Glue PLA/PETG pieces with CA (super) glue. To clean a print, wash with warm soapy water and a soft brush; do not use hot water on PLA.'],
  [/\blayer height|resolution|how detailed|quality (levels?|options?)|fast|standard|high quality|ultra|master/, 'Print quality sets the layer height: Fast (quickest, visible layers), Standard (the best all-round balance), High Quality (finer layers, slower), and for the Design Studio even finer detail tiers. Higher quality costs more because it takes longer. Tiny details such as text or scales look best at High Quality.'],
  [/\bhow (do|does) (a )?(3d )?print(er|ing)? work|what is 3d print|fdm/, '3D printing here is FDM: a heated nozzle melts plastic filament and draws your model one thin layer at a time, hundreds of layers stacked into the finished object. A typical small figure takes 1–4 hours.'],
  [/\b(how (do|can) i (use|order|buy)|how does (this|it|the (site|website)) work|getting started|how to order)\b/, 'Four steps: 1) pick a ready-made model, or describe your own in the Design Studio. 2) Choose a color we have in stock and a print quality. 3) Check out as a guest with no account, just your name and email. 4) We print it, tell you when it is ready, and you pay in person at pickup.'],
  [/\b(refund|return|cancel|wrong|damaged|broken|defect|problem with my order|(change|modify|edit|update) (my|an|the) order)\b/, 'If an order is wrong or damaged, tell us at pickup and we will make it right. You can ask to change or cancel an order before it starts printing: check it on the Order Status page with your order number and email, and see the Refunds & Cancellations page for the details. I cannot change orders myself.'],
  [/\b(discount|coupon|promo|promo ?code|deal|sale|bundle|bundles|offer|save money|cheaper)\b/, "Current bundle prices and any discounts are shown on the relevant store page and at checkout. I cannot create or promise a discount, sale, or promo code. Check the current store listings for offers that are actually available."],
  [/\b(shipping|ship |deliver(y|ed)?)\b/, 'Orders are handed over in person at pickup, with no shipping and no online payment. Ask about the pickup arrangement on the Payment & Pickup page.'],
  [/\bhow much (for|to make|to print|to get|would|will|do you charge)\b.*\b(custom|name|design|personali[sz]ed|my own)\b|\b(how much (do|does|is|are)|price|pricing|cost) .*\b(custom|design|made|studio)\b|\bhow (is|are) (the )?(price|prices|pricing) (worked out|calculated|set)|how do you (price|charge)/, 'Prices are worked out from the real print: how much filament it uses, how long it takes to print, the material and the quality level you choose. Small simple things start around a couple of dollars. The Design Studio shows an exact price estimate before you order, free.'],
  [/\bcolou?r(s)? (do you|are|can)|what colou?rs\b/, null],
];

const SMALL = [
  [/^(hi|hello|hey|hiya|yo|good (morning|afternoon|evening)|sup)\b[\s!.?]*$/, 'Hi there! I can help you find a model, pick a color or material, answer printing questions, check ordering and pickup, or design something custom. What are you looking for?'],
  [/^(thanks|thank you|thx|ty|cheers|appreciate it)[\s!.?]*$/, 'You are welcome! Anything else I can help you find?'],
  [/^(bye|goodbye|see you|later|cya)[\s!.?]*$/, 'Bye! Come back any time.'],
  [/\b(tell me a joke|joke|make me laugh)\b/, 'Why did the 3D printer break up with the filament? It kept saying it needed more space between layers. 😄 Want me to find you something to print?'],
  [/\b(who|what) are you\b|\bare you\b[^?!.]{0,35}\b(ai|bot|assistant|human|real|generative|chatgpt|llm)\b|\bwhat (?:kind|type|sort) of\b[^?!.]{0,25}\b(ai|bot|assistant|model)\b|\bwhat can you do\b|\bhelp me\b$|^help[\s!?.]*$/, "I am the Isaiah 3D assistant, a built-in rule-based helper—not a connected general-purpose AI model. I use the public store catalog, owner-written knowledge entries, and built-in 3D-printing guidance. I can search and compare products, explain colors, materials, printing and ordering, and help turn a description into a concept for the Design Studio. I can misunderstand unfamiliar requests, and I should say when I do not know instead of pretending I found the right answer."],
  [/\b(are you free|do i pay for (the )?(ai|assistant|chat)|ai cost)\b/, 'Yes, the assistant and the Design Studio are completely free to use. You only pay for prints, in person at pickup.'],
];

function rank(list, kind) {
  const l = list.slice();
  if (kind === 'cheap') l.sort((a, b) => a.price_cents - b.price_cents);
  else if (kind === 'expensive') l.sort((a, b) => b.price_cents - a.price_cents);
  else if (kind === 'new') l.sort((a, b) => b.id - a.id);
  return l;
}

// returns true if it answered
function smart(text, t, res, nums, ctx) {
  for (const [re, ans] of SMALL) if (re.test(t)) { res.reply = ans; return true; }
  for (const [re, ans] of FAQ) if (ans && re.test(t)) {
    res.reply = ans; if (/refund|cancel/.test(t)) res.links.push({ label: 'Refunds & cancellations', url: '#/info/refunds' }); if (/price|cost|charge/.test(t)) res.links.push({ label: 'Open the Design Studio', url: '#/studio' });
    return true;
  }
  if (ctx.product_slug) return false;
  const budget = nums.maxPrice != null ? nums.maxPrice * 100 : null;
  const wantsCheap = /\b(cheapest|least expensive|lowest price|most affordable|budget)\b/.test(t);
  const wantsPricey = /\b(most expensive|priciest|premium|top of the line|best quality)\b/.test(t);
  const wantsNew = /\b(newest|latest|just added|new arrivals?|what'?s new)\b/.test(t);
  const wantsPopular = /\b(popular|best.?sell|best\s+(?:selling\s+)?(?:models?|items?|products?)|top (seller|pick)s?|most (bought|ordered)|trending|favou?rite|what do (you|people) (recommend|suggest|buy)|recommend|suggest|ideas?)\b/.test(t);
  if (/\bcompare\b|\bvs\.?\b|\bversus\b|\bdifference between\b/.test(t)) return false;
  const theme = /\b(something|anything|ideas?|recommend|suggest|good|best|gift|present|for (my|a|an|the)|looking for|what should|need)\b/.test(t) ? THEMES.find((x) => x.re.test(t)) : null;
  if (!(wantsCheap || wantsPricey || wantsNew || wantsPopular || theme)) return false;

  let list = pool().filter((p) => p.status !== 'coming_soon');
  const why = [];
  // An empty catalog is a normal store state, not a reason to dereference an undefined 'cheapest' item.
  if (!list.length) {
    res.reply = "I do not see any published products to recommend right now. Check back later, or open the Design Studio to explore a custom idea.";
    res.links.push({ label: 'Open the Design Studio', url: '#/studio' }, { label: 'Request a model', url: '#/requests' });
    return true;
  }
  if (theme) {
    const inCat = list.filter((p) => theme.cats.test(p.category?.name || '') || theme.cats.test(p.tags || ''));
    // Do not call unrelated products a themed recommendation when no category matches.
    if (!inCat.length) return false;
    list = inCat;
    why.push(theme.why);
  }
  if (budget != null) { const b = list.filter((p) => p.price_cents <= budget); if (!b.length) { const cheapest = rank(list, 'cheap')[0]; res.reply = `Nothing in that group is under $${(budget / 100).toFixed(2)}; the closest is ${cheapest.name} at ${money(cheapest.price_cents)}. Here are the most affordable things in the whole store if that helps.`; res.products = [cheapest, ...rank(pool(), 'cheap').filter((p) => p.id !== cheapest.id).slice(0, 2)]; return true; } list = b; why.push(`under $${(budget / 100).toFixed(2)}`); }
  if (nums.color) { const c = list.filter((p) => p.colors.some((x) => x.available && x.name.toLowerCase() === nums.color.toLowerCase())); if (c.length) { list = c; why.push(`available in ${nums.color}`); } }
  list = rank(list, wantsCheap ? 'cheap' : wantsPricey ? 'expensive' : wantsNew ? 'new' : 'pop');
  const top = list.slice(0, 4); if (!top.length) return false; res.products = top;
  const lead = wantsCheap ? 'Our most affordable options' : wantsPricey ? 'Our top-end pieces' : wantsNew ? 'The newest additions' : theme ? `Good picks (${why.filter((w, i) => i === 0).join('')})` : 'Our popular picks';
  const extra = why.slice(theme ? 1 : 0); res.reply = listReply(`${lead}${extra.length ? ', ' + extra.join(', ') : ''}:`, top);
  if (top.length > 1) res.reply += ` If you tell me a color, budget or size I can narrow it down.`;
  return true;
}
const GENERAL = FAQ.filter(([re, a]) => a && /warp|string|support|infill|food|waterproof|paint|layer height|pla|how \(do\|does\) \(a\)/.test(re.source));
function faq(t, res) { for (const [re, ans] of FAQ) if (ans && re.test(t) && !/refund|cancel|shipping|deliver|how to order|getting started/.test(re.source) && !/discount/.test(re.source)) { res.reply = ans; return true; } return false; }
module.exports = { smart, line, listReply, faq };

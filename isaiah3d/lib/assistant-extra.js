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
  [/\b(pla)\b.*\b(petg)\b|\b(petg)\b.*\b(pla)\b|difference between (pla|petg|abs|tpu)|which (material|filament)|pla or petg|best material/, 'PLA is usually easier to print and can show crisp detail, but it can be brittle and soften in warm conditions. PETG is generally tougher and more flexible, and is often a better starting point for functional parts exposed to moisture. Neither material is automatically waterproof, food-safe, UV-stable, or suitable for a safety-critical part; the exact result depends on the filament, design, print settings, and environment. ABS and other materials have different heat, ventilation, and printer requirements. Tell me what the object will do and where it will be used, and I can help compare the trade-offs.'],
  [/\bwarp|curling|lifting (off|from)|corner(s)? lift|not sticking|bed adhesion|first layer/, "Warping happens when plastic cools and contracts unevenly, which can pull the corners away from the build surface. It is affected by first-layer adhesion, the condition of the build surface, drafts, and the material's temperature requirements. Follow the printer manufacturer's guidance for that filament. If an Isaiah 3D print arrived warped, send us a photo so we can review it."],
  [/\bstring(s|ing|y)?\b|\bwhiskers|oozing|hair(s)? on (my )?print/, "Stringing is thin strands of plastic left between parts as the nozzle travels. Common causes include moisture in filament, a nozzle temperature that is too high for that material, and printer-specific travel or retraction settings. Use the filament maker's storage guidance and the correct material preset for your printer rather than copying settings from another machine. Do not use a flame or heat gun to remove strands. If an Isaiah 3D print has stringing, send us a photo so we can check it."],
  [/\boverhangs?\b|\bbridges?\b|\bsupport structures?\b|\bsupports?\b(?=.{0,80}\b(print|printing|model|slicer|filament)\b)|\b(print|printing|model|slicer|filament)\b(?=.{0,80}\bsupports?\b)/, 'Supports are temporary structures a slicer can add beneath parts that would otherwise print in mid-air. A 45° overhang is only a rough rule of thumb: the real limit depends on the printer, material, cooling, orientation, and shape. The slicer preview and the Design Studio printability check are better guides for a specific model. Supports can leave marks and may need careful removal.'],
  [/\binfill\b|how strong|strong enough|durable|sturdy|unbreakable|hold (my )?(phone|weight)|weight limit/, 'A print’s strength depends on its material, wall thickness, geometry, layer direction, infill, and print quality. PETG is often tougher than PLA, but neither is guaranteed to carry a particular load. Layer bonds can be weaker than the material within a layer, so bending and pulling can cause failure even when a part supports a light downward load. I cannot give a safe weight rating from a chat description; for a stand or bracket, share the dimensions and intended use so the design can be reviewed before printing.'],
  [/\bfood( |-)?safe|eat (off|from)|dishwasher|microwave|drink(ing)?/, 'Do not assume an ordinary FDM print is food-safe, even if the filament package uses that phrase. Layer lines, nozzle condition, additives, and cleaning make food-contact safety difficult to establish. We do not recommend Isaiah 3D prints for food or drink contact, dishwashers, or microwaves. Use a product specifically certified for the intended food-contact use instead.'],
  [/\bwaterproof|outdoor|\brain\b|\bsun(light)?\b|\buv\b|hot car|\bheat[- ]resistant\b|\bheat resistance\b|\bmelt\b/, 'Outdoor suitability depends on sunlight/UV exposure, temperature, water exposure, mechanical load, and the exact filament. PLA can soften in warm conditions; PETG is often a better starting point for moisture and moderate warmth, but it is not a guarantee of waterproofing or long-term UV resistance. A printed part can also leak through layer lines. Tell me the material, dimensions, and environment before relying on it outdoors.'],
  [/\bpaint|sand|glue|finish|smooth|post.?process|clean/, 'Prints can be sanded (start around 220 grit), primed and painted with acrylics. Glue PLA/PETG pieces with CA (super) glue. To clean a print, wash with warm soapy water and a soft brush; do not use hot water on PLA.'],
  [/\blayer height|resolution|how detailed|quality (levels?|options?)|fast|standard|high quality|ultra|master/, 'Print quality is a trade-off between detail, surface finish, strength, and time. Finer layers can improve the appearance of sloped or curved surfaces, but they do not automatically make every feature sharper or stronger. The actual options and estimate shown on the product page or in the Design Studio are the reliable choices for that model. Very tiny text, thin walls, and small gaps may not print clearly at any quality setting.'],
  [/\bhow (do|does) (a )?(3d )?print(er|ing)? work|what is 3d print|fdm/, 'FDM printing feeds a thermoplastic filament through a heated nozzle, which deposits the material in planned paths and builds the object layer by layer. A slicer turns the 3D model into those paths and estimates time and material use. Actual print time depends on the model size, layer height, supports, material, and printer settings, so a generic time estimate is not reliable for a particular item.'],
  [/\b(how (do|can) i (use|order|buy)|how does (this|it|the (site|website)) work|getting started|how to order)\b/, 'Four steps: 1) pick a ready-made model, or describe your own in the Design Studio. 2) Choose a color we have in stock and a print quality. 3) Check out as a guest with no account, just your name and email. 4) We print it, tell you when it is ready, and you pay in person at pickup.'],
  [/\b(refund|return|cancel|wrong|damaged|broken|defect|problem with my order|(change|modify|edit|update) (my|an|the) order)\b/, 'If an order is wrong or damaged, tell us at pickup and we will make it right. You can ask to change or cancel an order before it starts printing: check it on the Order Status page with your order number and email, and see the Refunds & Cancellations page for the details. I cannot change orders myself.'],
  [/\b(discount|coupon|promo|promo ?code|deal|sale|bundle|bundles|offer|save money|cheaper)\b/, "Current bundle prices and any discounts are shown on the relevant store page and at checkout. I cannot create or promise a discount, sale, or promo code. Check the current store listings for offers that are actually available."],
  [/\b(shipping|ship |deliver(y|ed)?)\b/, 'Orders are handed over in person at pickup, with no shipping and no online payment. Ask about the pickup arrangement on the Payment & Pickup page.'],
  [/\bhow much (for|to make|to print|to get|would|will|do you charge)\b.*\b(custom|name|design|personali[sz]ed|my own)\b|\b(how much (do|does|is|are)|price|pricing|cost) .*\b(custom|design|made|studio)\b|\bhow (is|are) (the )?(price|prices|pricing) (worked out|calculated|set)|how do you (price|charge)/, 'The Design Studio calculates an estimate from the current model, material, quality, filament use, and print time. The estimate shown before checkout is the source to trust; I should not guess a price from a short description. You can adjust the design and options to see how the estimate changes before placing an order.'],
  [/\b(?:is|are|do|does)\b.{0,45}\b(?:ai|assistant|design studio|model generator|stl download)\b.{0,25}\bfree\b|\bfree\b.{0,35}\b(?:ai assistant|design studio|model generator|stl download)\b/, 'The Isaiah 3D chat assistant and Design Studio are free to use. Free AI use does not make a physical print free: the current print estimate is shown before checkout, and payment is handled in person at pickup. STL downloads are free where the product page or Studio offers a download.'],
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
  if (faq(t, res, { includePolicy: true })) {
    if (/refund|cancel/.test(t)) res.links.push({ label: 'Refunds & cancellations', url: '#/info/refunds' });
    if (/price|cost|charge/.test(t)) res.links.push({ label: 'Open the Design Studio', url: '#/studio' });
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
const POLICY_FAQ = /refund|cancel|shipping|deliver|how to order|getting started|discount/;
function faq(t, res, options = {}) {
  const text = String(t || '').toLowerCase();
  if (!text.trim()) return false;
  const includePolicy = options.includePolicy === true;
  const matches = FAQ.filter(([re, answer]) => {
    if (!answer || (!includePolicy && POLICY_FAQ.test(re.source))) return false;
    // Order-damage reports belong to order support, not generic material-strength advice.
    if (/\\b(in my|my|the) order\\b|arrived|received|delivery|replacement|refund|return/i.test(text) &&
        /infill|how strong|strong enough|durable|sturdy|unbreakable/i.test(re.source)) return false;
    return re.test(text);
  });
  const answers = [...new Set(matches.map(([, answer]) => answer))].slice(0, 4);
  if (!answers.length) return false;
  res.reply = answers.length === 1
    ? answers[0]
    : 'Here are the relevant parts of your question:\\n\\n' + answers.map((answer, index) => `${index + 1}. ${answer}`).join('\\n\\n');
  return true;
}
function faq(t, res) { for (const [re, ans] of FAQ) if (ans && re.test(t) && !/refund|cancel|shipping|deliver|how to order|getting started/.test(re.source) && !/discount/.test(re.source)) { res.reply = ans; return true; } return false; }
module.exports = { smart, line, listReply, faq };

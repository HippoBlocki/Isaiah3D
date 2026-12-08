'use strict';
// Sample catalog so a fresh store is not empty. Everything marked is_sample=1 and can be removed from Admin > Settings.
const { q, estimate, calcPrice, nowIso, slugify, J, setSetting, getSetting } = require('./core');

function seedIfEmpty() {
  if (q.get('SELECT COUNT(*) c FROM products').c > 0 || getSetting('seeded') === '1') return;
  const cats = [['Dragons & Fantasy', 'Mythical creatures and fantasy figures'], ['Animals & Pets', 'Cute critters, ready to print'], ['Desk & Office', 'Stands, organizers, and desk toys'], ['Home Decor', 'Vases, planters, and decoration'], ['Toys & Games', 'Cars, rockets, robots'], ['Keychains & Gifts', 'Small personal gifts']];
  const cid = {};
  cats.forEach(([name, d], i) => { cid[name] = q.run('INSERT INTO categories(slug,name,description,sort) VALUES(?,?,?,?)', slugify(name), name, d, i).lastInsertRowid; });

  const spools = [['PLA', 'Blue', 900], ['PLA', 'Red', 700], ['PLA', 'Black', 1000], ['PLA', 'White', 800], ['PLA', 'Green', 600], ['PLA', 'Purple', 450], ['PLA', 'Orange', 80], ['PETG', 'Clear', 500], ['PETG', 'Black', 700]];
  spools.forEach(([m, c, g], i) => q.run('INSERT INTO spools(material,color,grams,in_use) VALUES(?,?,?,?)', m, c, g, i < 3 ? 1 : 0));

  const P = [
    ['Mini Articulated Dragon', 'dragon', 'Dragons & Fantasy', 95, 'PLA', ['Blue', 'Purple', 'Green', 'Red', 'Orange'], 'A small dragon with spread wings, horns, and a long tail. A favorite desk guardian.', 'dragon fantasy gift', { featured: 1, stock: 6, sales: 14 }, ['fast', 'standard', 'high']],
    ['Baby Dragon Hatchling', 'dragon', 'Dragons & Fantasy', 60, 'PLA', ['Green', 'Blue', 'White'], 'A smaller, chunkier hatchling. Prints quickly and is great for beginners.', 'dragon small', { made_to_order: 1, sales: 9 }, ['fast', 'standard']],
    ['Cozy Cat Figure', 'animal', 'Animals & Pets', 70, 'PLA', ['Black', 'White', 'Orange'], 'A sitting cat with pointy ears and a curled tail.', 'cat pet animal', { featured: 1, stock: 10, sales: 11 }, ['standard', 'high']],
    ['Puppy Pal', 'animal', 'Animals & Pets', 70, 'PLA', ['White', 'Orange', 'Black'], 'A friendly puppy figure. Pair it with the cat in the Pet Pals bundle.', 'dog puppy pet', { stock: 2, sales: 6 }, ['standard']],
    ['Retro Robot Buddy', 'robot', 'Toys & Games', 85, 'PLA', ['Red', 'Blue', 'Black', 'Green'], 'A boxy robot with antenna and little arms.', 'robot toy', { stock: 8, sales: 7 }, ['fast', 'standard', 'high']],
    ['Phone Stand', 'stand', 'Desk & Office', 80, 'PLA', ['Black', 'White', 'Blue', 'Purple'], 'A sturdy angled stand for phones and small tablets.', 'phone stand desk office', { featured: 1, stock: 15, sales: 21 }, ['fast', 'standard']],
    ['Wave Vase', 'vase', 'Home Decor', 110, 'PETG', ['Clear', 'Black'], 'A rounded decorative vase in tough PETG. For dried flowers and pens.', 'vase decor home', { made_to_order: 1, sales: 4 }, ['standard', 'high']],
    ['Rocket Ship', 'rocket', 'Toys & Games', 100, 'PLA', ['Red', 'White', 'Blue'], 'A classic rocket with four fins. Stands upright on its fins.', 'rocket space toy', { stock: 5, sales: 8 }, ['fast', 'standard']],
    ['Speedy Racer Car', 'car', 'Toys & Games', 70, 'PLA', ['Red', 'Blue', 'Orange', 'Green'], 'A chunky toy racer.', 'car toy', { stock: 12, sales: 10 }, ['fast', 'standard']],
    ['Castle Tower', 'tower', 'Home Decor', 100, 'PLA', ['Grey', 'White', 'Black'], 'A fortress tower with a cone roof. Great for tabletop games.', 'castle tower tabletop', { made_to_order: 1, sales: 3 }, ['standard', 'high']],
    ['Custom Name Keychain', 'keychain', 'Keychains & Gifts', 60, 'PLA', ['Blue', 'Red', 'Black', 'White', 'Purple', 'Green'], 'A keychain with a raised block for your name or initials (tell us in the order notes).', 'keychain name gift custom', { is_custom: 1, made_to_order: 1, sales: 25 }, ['fast', 'standard']],
    ['Founders Edition Dragon', 'dragon', 'Dragons & Fantasy', 120, 'PLA', ['Purple', 'Blue'], 'A numbered, limited run of a large dragon. Only 10 will ever be printed.', 'dragon limited edition', { limited: 1, stock: 10, sales: 2 }, ['high']],
    ['Crystal Castle (Coming Soon)', 'tower', 'Home Decor', 130, 'PETG', ['Clear'], 'A translucent castle that glows with an LED tea light. Arriving soon.', 'castle coming soon', { status: 'coming_soon' }, ['high']],
  ];
  P.forEach(([name, shape, cat, size, material, colors, desc, tags, extra, quals], i) => {
    const est = estimate({ shape, size_mm: size, detail: 'medium', material, quality: 'standard' });
    const price = calcPrice({ grams: est.grams, minutes: est.minutes });
    q.run(`INSERT INTO products(slug,name,description,category_id,price_cents,status,made_to_order,limited,stock,colors,qualities,material,compat_materials,size_mm,shape,detail,dims,weight_g,print_min,filament_g,filament_m,tags,is_custom,is_sample,featured,sales,release_date,created,updated)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      slugify(name.replace(/\(.*\)/, '')), name, desc, cid[cat], price, extra.status || 'published', extra.made_to_order || 0, extra.limited || 0, extra.stock || 0, JSON.stringify(colors), JSON.stringify(quals), material,
      material === 'PLA' ? 'PLA+, PLA Silk' : 'PETG, PETG-CF', size, shape, 'medium', est.dims.join(' × ') + ' mm', est.grams, est.minutes, est.grams, est.length_m, tags, extra.is_custom || 0, 1, extra.featured || 0, extra.sales || 0, extra.status === 'coming_soon' ? '2026-12-20' : '', new Date(Date.now() - i * 3 * 86400000).toISOString(), nowIso());
  });
  // bundle = about 15% off the items bought separately, rounded to a quarter
  const bundlePrice = (names) => Math.round(names.reduce((a, n) => a + q.get('SELECT price_cents c FROM products WHERE name=?', n).c, 0) * 0.85 / 25) * 25;
  const ids = (names) => names.map((n) => q.get('SELECT id FROM products WHERE name=?', n).id);
  q.run('INSERT INTO bundles(slug,name,description,product_ids,price_cents) VALUES(?,?,?,?,?)', 'pet-pals', 'Pet Pals Bundle', 'The Cozy Cat and Puppy Pal together for one price.', JSON.stringify(ids(['Cozy Cat Figure', 'Puppy Pal'])), bundlePrice(['Cozy Cat Figure', 'Puppy Pal']));
  q.run('INSERT INTO bundles(slug,name,description,product_ids,price_cents) VALUES(?,?,?,?,?)', 'desk-starter', 'Desk Starter Pack', 'Phone Stand + Retro Robot Buddy for your desk.', JSON.stringify(ids(['Phone Stand', 'Retro Robot Buddy'])), bundlePrice(['Phone Stand', 'Retro Robot Buddy']));
  q.run("INSERT INTO discounts(code,kind,value) VALUES('WELCOME10','percent',10)");
  q.run("INSERT INTO announcements(text,level,active,created) VALUES(?,?,?,?)", 'Welcome to Isaiah 3D! The catalog you see is sample data — the owner can replace it from the Admin Panel.', 'info', 1, nowIso());
  setSetting('seeded', '1');
}
module.exports = { seedIfEmpty };

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { toEnglishDesignPrompt, detectDesignLanguage, supportedDesignLanguages } = require('../lib/multilingual');

test('Spanish prompts preserve placement, negation and dimensions', () => {
  assert.equal(toEnglishDesignPrompt('Crea un gato sentado encima de un libro de 25 mm, sin cola'),
    'create a cat sitting on top of a book of 25 mm, without tail');
});
test('French prompts translate placement and dimensions', () => {
  assert.equal(toEnglishDesignPrompt("Crée un chat assis à côté d'un château, 40 mm de haut"),
    'create a cat sitting next to a castle, 40 mm tall');
});
test('German prompts translate object interaction and dimensions', () => {
  assert.equal(toEnglishDesignPrompt('Erstelle einen Hund, der eine Kugel hält und 30 mm hoch ist'),
    'create a dog, holding a ball and 30 mm tall');
});
test('Portuguese and Dutch prompts translate model terms', () => {
  assert.match(toEnglishDesignPrompt('Crie um dragão articulado segurando uma espada com asas grandes'),
    /create a dragon articulated holding a sword with large wings/);
  assert.match(toEnglishDesignPrompt('Maak een platte flexibele draak met vleugels'),
    /create a flat flexible dragon with wings/);
});
test('Japanese and Chinese prompts translate subjects and actions', () => {
  assert.match(toEnglishDesignPrompt('ドラゴンが剣を持って飛んでいる'),
    /dragon holding a sword flying/);
  assert.match(toEnglishDesignPrompt('一个逼真的龙拿着剑，带有翅膀'),
    /realistic dragon holding a sword.*with wings/);
});
test('English prompts remain unchanged', () => {
  const prompt = 'Create a large realistic dragon holding a sword with wings';
  assert.equal(toEnglishDesignPrompt(prompt), prompt);
});


test('expanded design lexicon covers detailed Spanish model specifications', () => {
  const prompt = toEnglishDesignPrompt('Crea un dragón de 120 mm de altura, exactamente 2 alas grandes, 4 patas, con hocico, colmillos y escamas, sosteniendo una espada, sin cuernos extra');
  for (const term of ['create', 'dragon', '120 mm tall', 'exactly', '2 large wings', '4 legs', 'muzzle', 'fangs', 'scales', 'holding a sword', 'without', 'horns']) {
    assert.ok(prompt.includes(term), 'Spanish translation missed: ' + term + ' | ' + prompt);
  }
});

test('expanded French lexicon covers characters, clothing, poses and relationships', () => {
  const prompt = toEnglishDesignPrompt('Crée un chevalier agenouillé portant une couronne et une cape, avec des griffes, devant un château, sans queue supplémentaire.');
  for (const term of ['create', 'knight', 'kneeling', 'wearing a crown', 'cape', 'claws', 'in front of', 'castle', 'without', 'tail', 'extra']) {
    assert.ok(prompt.includes(term), 'French translation missed: ' + term + ' | ' + prompt);
  }
});

test('expanded German lexicon keeps geometry details and measurements', () => {
  const prompt = toEnglishDesignPrompt('Erstelle einen Drachen mit Schuppen und Flügeln, der ein Schild hält; ohne Schwanz, 85 mm hoch.');
  for (const term of ['create', 'dragon', 'scales', 'wings', 'holding a shield', 'without', 'tail', '85 mm tall']) {
    assert.ok(prompt.includes(term), 'German translation missed: ' + term + ' | ' + prompt);
  }
});

test('Italian lexicon translates shell, limb count, accessories and camera view', () => {
  const prompt = toEnglishDesignPrompt('Crea una tartaruga con un guscio, quattro zampe e una corona, vista frontale.');
  for (const term of ['create', 'turtle', 'shell', 'four', 'legs', 'crown', 'front view']) {
    assert.ok(prompt.includes(term), 'Italian translation missed: ' + term + ' | ' + prompt);
  }
});

test('Portuguese lexicon translates a knight with equipment and riding pose', () => {
  const prompt = toEnglishDesignPrompt('Crie um cavaleiro segurando um escudo, montado em um cavalo, com armadura e sem pernas extras.');
  for (const term of ['create', 'knight', 'holding a shield', 'riding', 'horse', 'armor', 'without', 'legs', 'extra']) {
    assert.ok(prompt.includes(term), 'Portuguese translation missed: ' + term + ' | ' + prompt);
  }
});

test('Dutch lexicon translates articulated creatures, tail length and segments', () => {
  const prompt = toEnglishDesignPrompt('Maak een flexibele slang met een lange staart en 12 segmenten, zonder extra poten.');
  for (const term of ['create', 'flexible', 'snake', 'long tail', '12', 'segments', 'without', 'extra', 'legs']) {
    assert.ok(prompt.includes(term), 'Dutch translation missed: ' + term + ' | ' + prompt);
  }
});

test('Hindi lexicon translates anatomy and negative constraints', () => {
  const prompt = toEnglishDesignPrompt('बड़ा ड्रैगन 2 पंख 4 पैर, बिना पूंछ');
  for (const term of ['large', 'dragon', '2', 'wings', '4', 'legs', 'without', 'tail']) {
    assert.ok(prompt.includes(term), 'Hindi translation missed: ' + term + ' | ' + prompt);
  }
});

test('Arabic lexicon tolerates inflected forms and translates constraints', () => {
  const prompt = toEnglishDesignPrompt('تنين مع أجنحة كبيرة وأربع أرجل يحمل سيف بدون ذيل إضافي');
  for (const term of ['dragon', 'large wings', 'four legs', 'holding', 'sword', 'without', 'tail', 'extra']) {
    assert.ok(prompt.includes(term), 'Arabic translation missed: ' + term + ' | ' + prompt);
  }
});

test('Korean lexicon translates particles, actions and negation', () => {
  const prompt = toEnglishDesignPrompt('날개가 큰 용이 칼을 들고 서 있는 모습, 꼬리 없이');
  for (const term of ['large wings', 'dragon', 'holding a sword', 'standing', 'without tail']) {
    assert.ok(prompt.includes(term), 'Korean translation missed: ' + term + ' | ' + prompt);
  }
});

test('Japanese lexicon translates compound phrases before individual characters', () => {
  const prompt = toEnglishDesignPrompt('大きな翼を持つドラゴンが剣を持ち、尻尾なしで立っている');
  for (const term of ['large wings', 'dragon', 'holding a sword', 'without tail', 'standing']) {
    assert.ok(prompt.includes(term), 'Japanese translation missed: ' + term + ' | ' + prompt);
  }
});

test('Chinese lexicon translates multi-part equipment and view instructions', () => {
  const prompt = toEnglishDesignPrompt('一个戴着皇冠、拿着盾牌的骑士，穿着盔甲，正面视图');
  for (const term of ['crown', 'holding a shield', 'knight', 'wearing armor', 'front view']) {
    assert.ok(prompt.includes(term), 'Chinese translation missed: ' + term + ' | ' + prompt);
  }
});

test('mixed English and Spanish design prompts translate only the foreign terms', () => {
  const prompt = toEnglishDesignPrompt('Create a komodo dragon with 2 grandes alas and a long tail');
  for (const term of ['Create', 'komodo dragon', '2 large wings', 'long tail']) {
    assert.ok(prompt.includes(term), 'Mixed-language translation lost: ' + term + ' | ' + prompt);
  }
});

test('accented and unaccented spellings both match the offline lexicon', () => {
  assert.match(toEnglishDesignPrompt('Crea un dragon sin cola'), /create a dragon without tail/i);
  assert.match(toEnglishDesignPrompt('Crée un chat sans queue'), /create a cat without tail/i);
});

test('English words shared with other languages do not trigger a false translation', () => {
  const prompt = 'Create a dragon and robot with a chat window; keep the wings wide.';
  assert.equal(detectDesignLanguage(prompt), '');
  assert.equal(toEnglishDesignPrompt(prompt), prompt);
});

test('the offline design lexicon explicitly reports its 11 supported languages', () => {
  assert.deepEqual(supportedDesignLanguages.sort(), ['ar','de','es','fr','hi','it','ja','ko','nl','pt','zh']);
});

test('the shared AI brain passes translated design prompts to the generator', () => {
  const aiBrain = require('../lib/ai-brain');
  const prompt = aiBrain.designPrompt('Crea un dragón con alas grandes y sin cola');
  assert.match(prompt, /create a dragon/i);
  assert.match(prompt, /large wings/i);
  assert.match(prompt, /without tail/i);
});

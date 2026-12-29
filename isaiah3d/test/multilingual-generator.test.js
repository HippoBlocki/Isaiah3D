'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { toEnglishDesignPrompt } = require('../lib/multilingual');

test('Spanish model prompts preserve relationships, negation and dimensions', () => {
  assert.equal(toEnglishDesignPrompt('Crea un gato sentado encima de un libro de 25 mm, sin cola'),
    'create a cat sitting on top of a book of 25 mm, without tail');
});

test('French model prompts translate placement and size', () => {
  assert.equal(toEnglishDesignPrompt("Crée un chat assis à côté d'un château, 40 mm de haut"),
    'create a cat sitting next to a castle, 40 mm de tall');
});

test('German model prompts translate object interactions and dimensions', () => {
  assert.equal(toEnglishDesignPrompt('Erstelle einen Hund, der eine Kugel hält und 30 mm hoch ist'),
    'create a dog, holding a ball and 30 mm tall');
});

test('Portuguese and Dutch design prompts are normalized', () => {
  assert.match(toEnglishDesignPrompt('Crie um dragão articulado segurando uma espada com asas grandes'),
    /create a dragon articulated holding a sword with wings large/);
  assert.match(toEnglishDesignPrompt('Maak een platte flexibele draak met vleugels'),
    /create a flat flexible dragon with wings/);
});

test('Japanese and Chinese design prompts translate without losing the main action', () => {
  assert.match(toEnglishDesignPrompt('ドラゴンが剣を持って飛んでいる'),
    /dragon holding a sword flying/);
  assert.match(toEnglishDesignPrompt('一个逼真的龙拿着剑，带有翅膀'),
    /realistic dragon holding a sword.*with wings/);
});

test('English prompts are not translated or damaged', () => {
  const prompt = 'Create a large realistic dragon holding a sword with wings';
  assert.equal(toEnglishDesignPrompt(prompt), prompt);
});

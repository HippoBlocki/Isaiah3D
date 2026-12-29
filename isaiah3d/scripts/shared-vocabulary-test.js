'use strict';
const assert = require('node:assert/strict');
const language = require('../lib/shared-vocabulary');
const designSafety = require('../lib/design-safety');

async function main() {
  assert.equal(language.definitionTarget('Define bolt'), 'bolt');
  assert.equal(language.definitionTarget('What does a bolt mean?'), 'bolt');
  assert.equal(language.definitionTarget('What is rizz?'), 'rizz');
  assert.equal(language.expandSlang('no cap, fr this is bussin'), 'for real, without exaggerating, for real this is very good');
  assert.ok(language.slangWords().includes('rizz'));
  assert.ok(language.slangWords().includes('no cap'));
  assert.equal(language.expandSlang('What dost thou want?'), 'What do you want?');
  assert.equal(language.expandSlang('Ye olde dragon, prithee show me thy colours.'), 'the old dragon, please show me your colors.');
  assert.equal(language.expandSlang("Howdy y'all, I'm fixin' to head over yonder."), "hello you all, I'm about to head over there.");
  assert.equal(language.expandSlang("G'day! Let's grab brekkie this arvo, mate."), "hello! Let's grab breakfast this afternoon, friend.");
  assert.equal(language.expandSlang('Cheers, that is brilliant.'), 'thanks, that is excellent.');
  assert.equal(language.expandSlang('Prithee, dost thou knowest the answer?'), 'please, do you know the answer?');
  assert.equal(language.expandSlang("G'day mate, let's have brekkie this arvo."), "hello friend, let's have breakfast this afternoon.");
  assert.equal(language.expandSlang("I'm fixin' to head down yonder with all y'all."), 'I\'m about to head down there with all of you.');
  assert.equal(language.expandSlang('I am absolutely knackered but quite chuffed.'), 'I am absolutely very tired but quite pleased.');
  assert.equal(language.expandSlang('My favourite colour is grey; I organise the centre programme.'), 'My favorite color is gray; I organize the center program.');

  const bolt = await language.lookupDefinition('bolt');
  assert.ok(bolt);
  assert.ok(bolt.senses.some((sense) => /metal fastener/i.test(sense.definition)));
  assert.equal(bolt.restrictedForModel, true);

  const filtered = language.sanitizeEntry({
    word: 'sample',
    etymologies: [{
      partsOfSpeech: [{
        partOfSpeech: 'Noun',
        senses: [
          { sense: 'A small metal fastener with a threaded shaft.' },
          { sense: 'An unsafe firearm component.' }
        ]
      }]
    }]
  }, 'sample');
  assert.equal(filtered.restrictedForModel, true);
  assert.ok(filtered.senses.some((sense) => /metal fastener/i.test(sense.definition)));
  assert.ok(!filtered.senses.some((sense) => /firearm/i.test(sense.definition)));

  assert.equal(designSafety.isRestrictedPrompt('Create a bolt'), true);
  assert.equal(designSafety.isRestrictedPrompt('Create a threaded metal bolt fastener with a nut'), false);
  assert.equal(designSafety.isRestrictedPrompt('Create a firearm component'), true);

  const loaded = await language.loadWords();
  assert.ok(loaded.count >= 500000, 'The full word list must be installed.');
  assert.equal(language.hasWord('apple'), true);
  assert.equal(language.hasWord('apples'), true);
  assert.equal(language.hasWord('walking'), true);
  assert.equal(language.hasWord('notarealwordxyz'), false);
  console.log('Shared vocabulary, dictionary safety, slang, and 500K word-list tests passed (' + loaded.count.toLocaleString() + ' words).');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

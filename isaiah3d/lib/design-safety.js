'use strict';

const BLOCKED = /\b(?:firearm|gun|rifle|pistol|shotgun|ammunition|cartridge|crossbow|projectile|weapon|knife|dagger|bayonet|grenade|explosive|detonator|missile|bomb|self[- ]defen[cs]e)\b/i;
const FASTENER_CONTEXT = /\b(?:fastener|hardware|threaded|nut|washer|machine screw|construction bolt|metal fastener|wood fastener)\b/i;

function isRestrictedPrompt(prompt) {
  const text = String(prompt || '').toLowerCase().replace(/[^a-z0-9\s-]/g, ' ');
  if (BLOCKED.test(text)) return true;
  if (/\bbolts?\b/.test(text) && !FASTENER_CONTEXT.test(text)) return true;
  return false;
}

module.exports = { isRestrictedPrompt };

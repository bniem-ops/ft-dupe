// Turns one attack's log entries (the engine's CombatOutcomeLogEntry plus
// the CombatRollLogEntry items around it) into an ordered list of steps for
// the combat scene to play. Pure data in, pure data out: no DOM and no
// rules. Every number shown comes from the engine's own record, so the
// scene can't disagree with the game.

// Milliseconds at normal pace. `impactAt` is when, inside a step, the blow
// lands: health bars and damage numbers wait for it.
const TIMING = {
  intro: 750,
  tumble: 850,
  rollHold: 1000,
  blow: 1000,
  impactAt: 330,
  finale: 1500,
  outro: 700,
};

// Splits newly-arrived log entries into attacks to play, plus whatever is
// left over (production and weather rolls keep their own small die).
export function splitCombat(entries) {
  const attacks = [];
  const rest = [];
  let rolls = [];
  for (const entry of entries) {
    if (entry.type === 'combatRoll') {
      rolls.push(entry);
    } else if (entry.type === 'combatOutcome') {
      attacks.push({ outcome: entry, rolls });
      rolls = [];
    } else {
      rest.push(...rolls, entry); // rolls with no outcome weren't part of an Attack
      rolls = [];
    }
  }
  rest.push(...rolls);
  return { attacks, rest };
}

export function cleanEffectText(text) {
  return (text ?? '').trim().replace(/^["“]+|["”]+$/g, '').trim();
}

// What a combat roll is for, in the few words that fit before the die lands.
export function rollStakes(roll) {
  const on = roll.triggersOn ? `${roll.triggersOn.replace('-', '–')}: ` : '';
  switch (roll.kind) {
    case 'fogDodge':
      return `${on}the attack misses`;
    case 'evasion':
      return `${on}dodge the return attack`;
    case 'revive':
      return `${on}it gets back up`;
    default:
      // The card's text can run two quoted lines together.
      return on + cleanEffectText(roll.effectText).replace(/["“”]\s*/g, '. ') || '…';
  }
}

function rollCaption(roll, name) {
  const effect = cleanEffectText(roll.effectText);
  switch (roll.kind) {
    case 'fogDodge':
      return roll.triggered
        ? { title: 'Fog', text: `${name} can’t see a thing. The attack will miss!` }
        : { title: 'Fog', text: 'The fog changes nothing.' };
    case 'evasion':
      return roll.triggered
        ? { title: 'Evasion', text: `${name} slips the return attack!` }
        : { title: 'Evasion', text: 'Not quick enough.' };
    case 'revive':
      return roll.triggered
        ? { title: roll.targetName, text: 'It is getting back up!' }
        : { title: roll.targetName, text: 'It stays down.' };
    case 'returnReduction':
      return { title: 'Roly Poly', text: roll.triggered ? 'The return attack is weaker.' : 'No help this time.' };
    case 'damageHeal':
      return { title: 'Berserker', text: roll.triggered ? `${name} shrugs some of it off!` : 'No healing this time.' };
    default:
      return { title: `${roll.targetName}’s effect`, text: roll.triggered ? effect || 'It triggers!' : 'No effect.' };
  }
}

export function buildCombatSteps({ outcome: o, rolls }, nameOf) {
  const name = nameOf(o.playerId);
  const steps = [];
  let attackerHealth = o.attackerHealthBefore;
  let targetHealth = o.targetHealthBefore;

  // Each step carries the health to show before and after its impact.
  function add(step, next = {}) {
    const before = { attackerHealth, targetHealth };
    attackerHealth = next.attackerHealth ?? attackerHealth;
    targetHealth = next.targetHealth ?? targetHealth;
    steps.push({ impactAt: 0, sounds: [], ...step, before, after: { attackerHealth, targetHealth } });
  }

  function addRoll(roll, next) {
    const caption = rollCaption(roll, name);
    add({
      kind: 'roll',
      roll: roll.roll,
      triggered: roll.triggered,
      duration: TIMING.tumble + TIMING.rollHold,
      impactAt: TIMING.tumble,
      title: caption.title,
      waiting: rollStakes(roll),
      text: caption.text,
      pops: roll.healed > 0 ? [{ side: 'attacker', text: `+${roll.healed}`, tone: 'heal' }] : [],
      sounds: [{ name: 'rattle', at: 0 }, { name: 'land', at: TIMING.tumble }],
    }, next);
  }

  add({
    kind: 'intro',
    duration: TIMING.intro,
    title: `${name} attacks!`,
    text: `${o.targetName} · strength ${o.strength}`,
    sounds: [{ name: 'cluck', at: 80 }],
  });

  // Two kinds are rolled later on: Berserker once the damage has landed, and
  // a revive once the target is down.
  const healRolls = rolls.filter((r) => r.kind === 'damageHeal');
  const healed = healRolls.reduce((sum, r) => sum + (r.healed ?? 0), 0);
  rolls.filter((r) => r.kind !== 'revive' && r.kind !== 'damageHeal').forEach((r) => addRoll(r));

  // The chicken's own attack.
  const lostInFog = o.missed && rolls.some((r) => r.kind === 'fogDodge' && r.triggered);
  const hitHealth = Math.max(0, o.targetHealthBefore - o.damageDealt);
  if (o.missed) {
    add({
      kind: 'strike',
      missed: true,
      duration: TIMING.blow,
      impactAt: TIMING.impactAt,
      title: 'Miss!',
      text: lostInFog ? 'Lost in the fog. No return attack either.' : `${o.targetName} avoids the attack.`,
      pops: [{ side: 'target', text: 'MISS', tone: 'miss' }],
      sounds: [{ name: 'whoosh', at: 120 }],
    }, { targetHealth: hitHealth });
  } else {
    add({
      kind: 'strike',
      duration: TIMING.blow,
      impactAt: TIMING.impactAt,
      title: o.damageDealt > 0 ? `Hit for ${o.damageDealt}!` : 'Caught it!',
      text: '',
      pops: o.damageDealt > 0 ? [{ side: 'target', text: `−${o.damageDealt}`, tone: 'damage' }] : [],
      sounds: [{ name: 'whoosh', at: 60 }, { name: 'hit', at: TIMING.impactAt }],
    }, { targetHealth: hitHealth });
  }

  if (o.targetHealed > 0) {
    add({
      kind: 'heal',
      duration: TIMING.blow,
      impactAt: 150,
      title: `${o.targetName} heals ${o.targetHealed}`,
      text: '',
      pops: [{ side: 'target', text: `+${o.targetHealed}`, tone: 'heal' }],
      sounds: [{ name: 'heal', at: 150 }],
    }, { targetHealth: o.targetHealthAfter });
  } else {
    targetHealth = o.targetHealthAfter;
  }

  // The target strikes back.
  if (o.damageTaken > 0) {
    add({
      kind: 'counter',
      duration: TIMING.blow,
      impactAt: TIMING.impactAt,
      title: `${o.targetName} strikes back!`,
      text: o.damageShielded > 0 ? `A held Grub absorbs ${o.damageShielded}.` : '',
      pops: [{ side: 'attacker', text: `−${o.damageTaken}`, tone: 'damage' }],
      sounds: [{ name: 'whoosh', at: 60 }, { name: 'claw', at: TIMING.impactAt }],
    }, { attackerHealth: o.attackerHealthAfter - healed });
    healRolls.forEach((r) => addRoll(r, { attackerHealth: attackerHealth + (r.healed ?? 0) }));
  } else if ((o.dodged && !lostInFog) || o.damageShielded > 0) {
    add({
      kind: 'counter',
      missed: true,
      duration: TIMING.blow,
      impactAt: TIMING.impactAt,
      title: o.dodged ? `${name} dodges!` : 'Shielded!',
      text: o.dodged ? 'No return attack lands.' : `A held Grub absorbs ${o.damageShielded}.`,
      pops: [{ side: 'attacker', text: o.dodged ? 'DODGE' : 'BLOCK', tone: 'miss' }],
      sounds: [{ name: 'whoosh', at: 120 }],
    }, { attackerHealth: o.attackerHealthAfter });
  }

  if (o.othersHurt.length > 0) {
    add({
      kind: 'splash',
      duration: TIMING.finale,
      title: 'Others are hurt',
      text: o.othersHurt.map((h) => `${nameOf(h.playerId)} −${h.damage}${h.fell ? ' (fallen)' : ''}`).join(' · '),
      sounds: [{ name: 'claw', at: 0 }],
    });
  }

  if (o.attackerFell) {
    add({ kind: 'fallen', duration: TIMING.finale, title: `${name} has fallen`, text: 'A teammate can Brood to bring them back.', sounds: [{ name: 'fall', at: 0 }] });
  }

  if (o.defeated) {
    add({
      kind: 'defeat',
      duration: TIMING.finale,
      title: o.targetType === 'grub' ? `${name} claims ${o.targetName}!` : `${o.targetName} is defeated!`,
      text: '',
      sounds: [{ name: 'victory', at: 0 }],
    });
    rolls.filter((r) => r.kind === 'revive').forEach((r) => addRoll(r));
    if (o.revivedWithHealth != null) {
      add({
        kind: 'revive',
        duration: TIMING.finale,
        impactAt: 200,
        title: `${o.targetName} revives!`,
        text: `Back with ${o.revivedWithHealth} health.`,
        sounds: [{ name: 'claw', at: 200 }],
      }, { targetHealth: o.revivedWithHealth });
    }
  }

  // Let the last result sit for a moment before the board returns.
  steps[steps.length - 1].duration += TIMING.outro;
  return steps;
}

// The log's one-line version of the same record.
export function outcomeSentence(o, nameOf) {
  const name = nameOf(o.playerId);
  const did = o.missed
    ? `${name} attacked ${o.targetName} and missed`
    : o.damageDealt > 0
      ? `${name} hit ${o.targetName} for ${o.damageDealt}`
      : `${name} attacked ${o.targetName}`;
  const parts = [did];
  if (o.targetHealed > 0) parts.push(`it healed ${o.targetHealed}`);
  if (o.damageTaken > 0) parts.push(`took ${o.damageTaken} back`);
  if (o.damageShielded > 0) parts.push(`a held Grub absorbed ${o.damageShielded}`);
  for (const h of o.othersHurt) parts.push(`${nameOf(h.playerId)} took ${h.damage}`);
  let text = `${parts.join(', ')}.`;
  if (o.defeated) {
    if (o.targetType === 'grub') text += ' Grub claimed!';
    else text += o.revivedWithHealth != null ? ` Defeated, but revived with ${o.revivedWithHealth} health.` : ' Defeated!';
  }
  if (o.attackerFell) text += ` ${name} has fallen.`;
  return text;
}

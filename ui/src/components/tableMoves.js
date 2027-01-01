// Moves the pieces on the table: tokens walk, eggs drop into the nest, food
// hops from place to bowl, cards slide off the deck, Grubs turn over, the
// everyday dice roll. smallMoves.js says what moved; this decides how it
// looks and sounds.
//
// It draws over the board and never takes a tap or holds up a turn. The
// board underneath is already up to date, so stopping early, for whatever
// reason, only means the pieces arrive at once.
//
// Pieces find where to go by the data-spot names in board.js, playerPanel.js
// and mobilePlay.js, so the same moves work on a computer and a phone.
import { html } from 'htm/preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { playSound } from '../effects.js';
import { release } from '../shownCounts.js';
import { dieCaption, pendingGains, productionResult } from '../smallMoves.js';
import { grubImagePath } from '../grubArt.js';
import { useMotion } from './opening.js';
import { RollingDie } from './combatScene.js';
import { iconMarkup } from './icons.js';

// Milliseconds at normal speed.
const DIE_TUMBLE = 850;
const DIE_READ = 350; // time to read the result before anything comes of it
const DIE_STAYS = 1500;
const LAST_DIE_READ = 1000; // before a scene may cover the last one
const CARD_FIRST = 1200; // a played card is seen before the dice it rolls
const FLIGHT = 480;
const GAP = 95; // between one egg and the next
const MOST_PIECES = 5; // a bigger gain shares itself out between these
const MOST_WAITING = 3; // batches still worth showing once the board is back

// --- Finding things on the board ---

// Both layouts are always on the page, one of them hidden, so a name can
// match twice. Returns the one that can be seen, or null.
function find(name) {
  return [...document.querySelectorAll(`[data-spot="${CSS.escape(name)}"]`)].find((el) => el.getClientRects().length > 0) ?? null;
}

// The middle of a spot, kept inside whatever it's scrolled or cropped by: a
// card on its way to a hand that's out of view heads for the nearest edge.
function middle(el) {
  const r = el.getBoundingClientRect();
  let x = r.left + r.width / 2;
  let y = r.top + r.height / 2;
  for (let box = el.parentElement; box && box !== document.body; box = box.parentElement) {
    if (getComputedStyle(box).overflowY === 'visible') continue;
    const b = box.getBoundingClientRect();
    x = Math.min(Math.max(x, b.left), b.right);
    y = Math.min(Math.max(y, b.top), b.bottom);
  }
  return { x, y };
}

// A player's bowl, nest and hand are on screen for some players and not for
// others. Anything missing is stood in for by their token.
const findOf = (what, playerId) => find(`${what}:${playerId}`) ?? find(`chicken:${playerId}`);

// --- Pieces ---

function piece(className, inner = '') {
  const el = document.createElement('div');
  el.className = `piece ${className}`;
  el.innerHTML = inner;
  return el;
}
const eggPiece = () => piece('is-egg', '<svg viewBox="0 0 100 130"><use href="#egg"/></svg>');
const foodPiece = () => piece('is-food', `<svg class="food-piece"><use href="#food-${Math.floor(Math.random() * 4)}"></use></svg>`);

// Always two-sided. `name` null leaves the front blank, for a card whose
// face isn't this player's business.
function cardPiece(deck, name) {
  const el = piece(`is-card kind-${deck} ${name?.length > 26 ? 'is-wordy' : ''}`, '<div class="piece-card"><div class="piece-back"></div><div class="piece-front"><span></span></div></div>');
  const front = el.querySelector('.piece-front');
  front.querySelector('span').textContent = name ?? '';
  const art = deck === 'grub' && name ? grubImagePath(name) : null;
  if (art) {
    const img = document.createElement('img');
    img.alt = '';
    img.onerror = () => img.remove();
    img.src = art;
    front.prepend(img);
  }
  return el;
}

// A thrown path from a to b, as keyframes.
function arc(a, b, height, { spin = 0, fromScale = 1, toScale = 1 } = {}) {
  return Array.from({ length: 13 }, (_, i) => {
    const t = i / 12;
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t - height * 4 * t * (1 - t);
    return { transform: `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${spin * t}deg) scale(${fromScale + (toScale - fromScale) * t})` };
  });
}

// --- One batch of moves ---

// Starts playing and returns { finish }. finish() can be called at any time,
// and puts everything where it ends up.
function play(batch, { layer, state, myPlayerId, factor, still, resting, setDice, onEnd }) {
  const timers = [];
  const animations = [];
  const tidyUp = [];
  const owed = pendingGains(batch.moves);
  let ended = false;
  // This batch's dice as they should be on screen: the first `thrown` of
  // them, the first `landed` of those showing their result.
  const dice = batch.moves.filter((m) => m.kind === 'die');
  let allLanded = dice.length === 0;
  const showDice = (thrown, landed) => {
    if (allLanded) return; // and by now perhaps cleared away
    const mine = dice.slice(0, thrown).map((d, i) => ({ key: `${batch.key}-${i}`, batch, entry: d.entry, landed: i < landed || d.settled }));
    allLanded = landed === dice.length;
    const group = { batch, dice: mine, done: allLanded };
    setDice((groups) => (groups.some((g) => g.batch === batch) ? groups.map((g) => (g.batch === batch ? group : g)) : [...groups, group]));
  };
  let underway = 1; // timers and animations still to come; the batch ends at none

  const settle = () => {
    underway--;
    if (underway === 0) finish();
  };
  const at = (ms, run) => {
    underway++;
    timers.push(
      setTimeout(() => {
        run();
        settle();
      }, ms * factor),
    );
  };
  const animate = (el, frames, { duration, delay = 0, ...options }) => {
    underway++;
    const animation = el.animate(frames, { duration: duration * factor, delay: delay * factor, fill: 'both', ...options });
    animations.push(animation);
    animation.finished.then(settle, () => {}); // rejects when finish() cancels it
  };
  const put = (el, appears) => {
    layer.append(el);
    tidyUp.push(() => el.remove());
    animate(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 60, delay: appears });
    return el;
  };
  const hide = (el) => {
    el.style.visibility = 'hidden';
    const show = () => {
      el.style.visibility = '';
    };
    tidyUp.push(show);
    return show;
  };
  const deliver = (playerId, what, amount) => {
    const debt = owed.find((o) => o[0] === playerId && o[1] === what);
    if (!debt) return;
    const paid = Math.min(amount, debt[2]);
    debt[2] -= paid;
    if (paid > 0) release(playerId, what, paid);
  };
  function finish() {
    if (ended) return;
    ended = true;
    timers.forEach(clearTimeout);
    animations.forEach((a) => a.cancel());
    tidyUp.forEach((run) => run());
    owed.forEach(([playerId, what, amount]) => amount > 0 && release(playerId, what, amount));
    // Cut short, every die still shows what it came to.
    showDice(dice.length, dice.length);
    onEnd();
  }

  // The thing something lands in gives a little.
  function bump(el, delay) {
    if (el.getBoundingClientRect().width < 4) return;
    animate(el, [{ transform: 'scale(1)' }, { transform: 'scale(1.14, 0.9)' }, { transform: 'scale(0.96, 1.05)' }, { transform: 'scale(1)' }], {
      duration: 260,
      delay,
      fill: 'none',
      composite: 'add',
    });
  }

  // `icon` is a name from icons.js, shown after the text.
  function pop(el, text, tone, when, icon) {
    const spot = middle(el);
    const label = piece(`is-pop is-${tone}`);
    label.textContent = text;
    if (icon) label.insertAdjacentHTML('beforeend', iconMarkup(icon));
    layer.append(label);
    tidyUp.push(() => label.remove());
    const y = Math.max(30, spot.y - 14);
    const x = Math.min(Math.max(spot.x, 24), window.innerWidth - 24);
    animate(label, [
      { opacity: 0, transform: `translate(${x}px, ${y + 8}px) translate(-50%, -50%) scale(0.5)` },
      { opacity: 1, transform: `translate(${x}px, ${y - 12}px) translate(-50%, -50%) scale(1.2)`, offset: 0.22 },
      { opacity: 1, transform: `translate(${x}px, ${y - 18}px) translate(-50%, -50%) scale(1)`, offset: 0.7 },
      { opacity: 0, transform: `translate(${x}px, ${y - 28}px) translate(-50%, -50%) scale(1)` },
    ], { duration: 900, delay: when });
  }

  // Throws `count` pieces from one spot to another, a beat apart, and calls
  // `landed(share, isLast)` as each arrives.
  function toss(count, make, fromEl, toEl, start, { sound, height = 70, spin = 0, landed }) {
    const from = middle(fromEl);
    const to = middle(toEl);
    const pieces = Math.min(count, MOST_PIECES);
    for (let i = 0; i < pieces; i++) {
      const share = Math.floor(((i + 1) * count) / pieces) - Math.floor((i * count) / pieces);
      const leaves = start + i * GAP;
      const lands = leaves + FLIGHT;
      const el = put(make(), leaves);
      const spread = { x: from.x + (Math.random() - 0.5) * 18, y: from.y + (Math.random() - 0.5) * 10 };
      animate(el, arc(spread, to, height + Math.random() * 20, { spin: spin * (Math.random() < 0.5 ? -1 : 1), toScale: 0.8 }), { duration: FLIGHT, delay: leaves, easing: 'cubic-bezier(0.45, 0.1, 0.75, 0.9)' });
      bump(toEl, lands);
      at(lands, () => {
        el.remove();
        playSound(sound);
        landed?.(share, i === pieces - 1);
      });
    }
    return start + (pieces - 1) * GAP + FLIGHT;
  }

  // A teammate's token bends down and pecks at the ground.
  function peck(playerId, start) {
    const el = find(`chicken:${playerId}`);
    if (!el) return;
    const down = { transform: 'rotate(16deg) translateY(12%)' };
    const up = { transform: 'rotate(0deg) translateY(0)' };
    animate(el, [up, down, up, down, up], { duration: 420, delay: start, fill: 'none' });
    at(start + 105, () => playSound('peck'));
    at(start + 315, () => playSound('peck'));
  }

  const MOVES = {
    // Handled first, below: everything else waits for the die.
    die() {},

    walk({ playerId, from, to }, start) {
      const peg = find(`chicken:${playerId}`);
      const ground = peg?.closest('[data-spot="board"]')?.querySelector('[data-walking-ground]');
      const fromEl = find(`place:${from}`);
      if (!peg || !ground || !fromEl) return;
      const origin = ground.getBoundingClientRect();
      const oval = fromEl.getBoundingClientRect();
      const box = peg.getBoundingClientRect();
      const stood = resting.get(`${playerId}|${from}`) ?? { x: 0, y: 0 };
      const a = { x: oval.left + oval.width * (0.5 + stood.x) - origin.left, y: oval.top + oval.height * (0.5 + stood.y) - origin.top };
      const b = { x: box.left + box.width / 2 - origin.left, y: box.top + box.height / 2 - origin.top };

      const far = Math.hypot(b.x - a.x, b.y - a.y) / origin.width;
      const steps = Math.min(8, Math.max(4, Math.round(far * 12)));
      const duration = steps * 125;
      const walker = peg.cloneNode(true);
      walker.removeAttribute('data-spot');
      walker.classList.add('is-walking');
      walker.style.width = `${box.width}px`;
      ground.append(walker);
      tidyUp.push(() => walker.remove());
      const show = hide(peg);

      const hop = box.height * 0.3;
      const frames = [];
      for (let i = 0; i <= steps; i++) {
        const spot = (t) => `translate(${a.x + (b.x - a.x) * t}px, ${a.y + (b.y - a.y) * t}px) translate(-50%, -50%)`;
        const lean = (i % 2 ? 1 : -1) * 7;
        frames.push({ transform: `${spot(i / steps)} rotate(0deg) scale(1.04, 0.95)`, easing: 'ease-out' });
        if (i < steps) frames.push({ transform: `${spot((i + 0.5) / steps)} translateY(${-hop}px) rotate(${lean}deg) scale(0.98, 1.04)`, easing: 'ease-in' });
      }
      animate(walker, frames, { duration, delay: start });
      for (let i = 1; i <= steps; i++) at(start + i * 125, () => playSound('step'));
      at(start + duration, () => {
        walker.remove();
        show();
      });
      const toEl = find(`place:${to}`);
      if (toEl) animate(toEl, [{ boxShadow: '0 0 0 0 rgba(240, 227, 196, 0.8)' }, { boxShadow: '0 0 0 14px rgba(240, 227, 196, 0)' }], { duration: 420, delay: start + duration, fill: 'none' });
    },

    arrive({ playerId }, start) {
      const peg = find(`chicken:${playerId}`);
      if (!peg) return;
      animate(peg, [{ opacity: 0, transform: 'translateY(-60%) scale(0.5)' }, { opacity: 1, transform: 'translateY(0) scale(1.12, 0.88)', offset: 0.7 }, { opacity: 1, transform: 'scale(1)' }], { duration: 520, delay: start, fill: 'backwards' });
      at(start + 360, () => playSound('peep'));
    },

    gain({ playerId, what, amount, from }, start) {
      const token = find(`chicken:${playerId}`);
      const toEl = findOf(what, playerId);
      const source = {
        die: () => find('die'),
        place: () => find(`place:${state.players.find((p) => p.id === playerId).location}`),
        card: () => find('board'),
        chicken: () => token,
      }[from];
      const giver = from.startsWith('food:') ? findOf('food', from.slice(5)) : null;
      const fromEl = giver ?? source?.() ?? token ?? find('board');
      if (!toEl || !fromEl) return;
      let leaves = start;
      if (what === 'eggs' && from === 'chicken' && token) {
        // Settle, strain, and out it comes.
        animate(token, [{ transform: 'scale(1)' }, { transform: 'scale(1.16, 0.82)' }, { transform: 'scale(1.12, 0.86) rotate(-3deg)' }, { transform: 'scale(1.16, 0.82) rotate(3deg)' }, { transform: 'scale(0.92, 1.12)' }, { transform: 'scale(1)' }], { duration: 520, delay: start, fill: 'none' });
        leaves += 380;
        at(leaves, () => playSound('pop'));
      } else if (from === 'place' && what !== 'eggs') {
        peck(playerId, start);
        leaves += 260;
      }
      const isEgg = what === 'eggs';
      const icon = { eggs: 'egg', food: 'food', meals: 'meal' }[what];
      const done = toss(amount, isEgg ? eggPiece : foodPiece, fromEl, toEl, leaves, {
        sound: isEgg ? 'egg' : 'grain',
        spin: isEgg ? 40 : 300,
        landed: (share) => deliver(playerId, what, share),
      });
      pop(toEl, `+${amount}`, 'good', done, icon);
    },

    spend({ playerId, what, amount, to, buys, heals }, start) {
      const fromEl = findOf(what, playerId);
      const toEl = to === 'bonusDeck' ? find('bonusDeck') : findOf(to, playerId);
      if (!fromEl || !toEl) return;
      const make = what === 'eggs' ? eggPiece : foodPiece;
      if (fromEl === toEl) {
        // A teammate with no bowl on this screen: just show them eating.
        if (what === 'food') peck(playerId, start);
      } else if (buys) {
        // Eggs go to the middle of the board and come back as food.
        const market = find('board');
        const there = toss(amount, make, fromEl, market, start, { sound: 'egg', spin: 40 });
        const back = toss(buys, foodPiece, market, toEl, there + 80, { sound: 'grain', spin: 300, landed: (share) => deliver(playerId, 'food', share) });
        pop(toEl, `+${buys}`, 'good', back, 'food');
        return;
      }
      const done = fromEl === toEl ? start + 420 : toss(amount, make, fromEl, toEl, start, { sound: to === 'bonusDeck' ? 'egg' : 'peck', spin: 200, height: 40 });
      if (heals) MOVES.health({ playerId, amount: heals }, done);
      else if (to === 'meals') pop(toEl, `+${amount}`, 'good', done, 'meal');
    },

    health({ playerId, amount }, start) {
      const el = findOf('hearts', playerId);
      if (!el) return;
      const good = amount > 0;
      at(start, () => {
        if (good) deliver(playerId, 'health', amount);
        playSound(good ? 'mend' : 'ouch');
      });
      if (good) bump(el, start);
      else shake(el, start);
      pop(el, `${good ? '+' : '−'}${Math.abs(amount)}`, good ? 'good' : 'bad', start, 'heart');
    },

    hurt({ spot, amount }, start) {
      const el = find(spot);
      if (!el) return;
      shake(el, start);
      at(start, () => playSound('hit'));
      pop(el, `−${amount}`, 'bad', start);
    },

    draw({ playerId, name, slot }, start) {
      const deck = find('bonusDeck');
      const tile = find(`card:${playerId}:${slot}`);
      const hand = tile ?? findOf('hand', playerId);
      if (!deck || !hand) return;
      const mine = playerId === myPlayerId;
      const el = put(cardPiece('bonus', mine ? name : null), start);
      const from = middle(deck);
      const to = middle(hand);
      at(start, () => playSound('deal'));
      if (!mine) {
        animate(el, arc(from, to, 40, { spin: 8, toScale: 0.45 }), { duration: 620, delay: start, easing: 'ease-in-out' });
        at(start + 620, () => el.remove());
        return;
      }
      // Your own card comes up close and turns over before it joins the hand.
      const show = tile ? hide(tile) : () => {};
      const board = middle(find('board') ?? deck);
      const near = { x: from.x + (board.x - from.x) * 0.45, y: from.y + (board.y - from.y) * 0.45 };
      animate(el, arc(from, near, 20, { toScale: 1.5 }), { duration: 300, delay: start, easing: 'ease-out' });
      turnUp(el, start + 180);
      at(start + 220, () => playSound('page'));
      at(start + 1050, () => playSound('whoosh'));
      after(start + 1050, el, arc(near, to, 40, { fromScale: 1.5, toScale: 0.4 }), 380);
      bump(hand, start + 1430);
      at(start + 1430, () => {
        el.remove();
        show();
      });
    },

    // Shown to the whole table: hand, up to the middle, onto the pile.
    play({ playerId, deck, name }, start) {
      const hand = findOf('hand', playerId);
      const board = find('board');
      const pile = find(deck === 'bonus' ? 'bonusDiscard' : 'grubDiscard');
      if (!hand || !board) return;
      const el = put(cardPiece(deck, name), start);
      const mid = middle(board);
      animate(el, arc(middle(hand), mid, 30, { fromScale: 0.4, toScale: 1.7 }), { duration: 320, delay: start, easing: 'ease-out' });
      turnUp(el, start + 60);
      at(start, () => playSound('deal'));
      at(start + 330, () => playSound('stamp'));
      // A Grub card stays in the hand once its reward is used.
      const goes = deck === 'bonus' && pile ? middle(pile) : middle(hand);
      after(start + 1150, el, arc(mid, goes, 30, { fromScale: 1.7, toScale: 0.5 }), 340);
      at(start + 1490, () => el.remove());
    },

    discard({ playerId, name }, start) {
      const hand = findOf('hand', playerId);
      const pile = find('bonusDiscard');
      if (!hand || !pile) return;
      const el = put(cardPiece('bonus', name), start);
      el.classList.add('is-face-up');
      animate(el, arc(middle(hand), middle(pile), 50, { spin: -14, fromScale: 0.5, toScale: 0.9 }), { duration: 520, delay: start, easing: 'ease-in-out' });
      at(start, () => playSound('deal'));
      at(start + 520, () => el.remove());
    },

    claim({ playerId, side, name }, start) {
      const fromEl = side ? find(`grub:${side}`) : find('grubDiscard');
      const hand = findOf('hand', playerId);
      if (!fromEl || !hand) return;
      const el = put(cardPiece('grub', name), start);
      el.classList.add('is-face-up');
      animate(el, arc(middle(fromEl), middle(hand), 60, { spin: -10, fromScale: 1.2, toScale: 0.45 }), { duration: 620, delay: start, easing: 'ease-in-out' });
      at(start, () => playSound('deal'));
      bump(hand, start + 620);
      at(start + 620, () => el.remove());
    },

    // Yesterday's Grub slides to the discard pile and the next turns over.
    grub({ side, gone, turnsUp }, start) {
      const slot = find(`grub:${side}`);
      if (!slot) return;
      const pile = find('grubDiscard');
      if (gone && pile) {
        const el = put(cardPiece('grub', gone), start);
        el.classList.add('is-face-up');
        animate(el, arc(middle(slot), middle(pile), 40, { spin: 12, fromScale: 1.2, toScale: 0.8 }), { duration: 460, delay: start, easing: 'ease-in-out' });
        at(start, () => playSound('deal'));
        at(start + 460, () => el.remove());
      }
      if (!turnsUp || slot.getBoundingClientRect().width < 4) return;
      const back = piece('is-grub-back');
      slot.append(back);
      tidyUp.push(() => back.remove());
      const card = slot.firstElementChild;
      const turns = start + 420;
      const show = hide(card);
      animate(back, [{ transform: 'perspective(600px) rotateY(0deg)' }, { transform: 'perspective(600px) rotateY(90deg)' }], { duration: 170, delay: turns, easing: 'ease-in' });
      at(turns, () => playSound('page'));
      at(turns + 170, () => {
        back.remove();
        show();
      });
      animate(card, [{ transform: 'perspective(600px) rotateY(-90deg)' }, { transform: 'perspective(600px) rotateY(0deg)' }], { duration: 230, delay: turns + 170, easing: 'ease-out', fill: 'none' });
    },
  };

  function shake(el, start) {
    if (el.getBoundingClientRect().width < 4) return;
    animate(el, [0, -6, 5, -3, 2, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 340, delay: start, fill: 'none', composite: 'add' });
  }
  function turnUp(el, start) {
    animate(el.firstElementChild, [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(180deg)' }], { duration: 260, delay: start, easing: 'ease-in-out' });
  }
  // A second leg for a piece that has stopped somewhere on the way.
  function after(start, el, frames, duration) {
    at(start, () => animate(el, frames, { duration, easing: 'ease-in' }));
  }

  // With animations off, the numbers change at once and one sound says what
  // happened. The dice still show their results.
  if (still) {
    showDice(dice.length, dice.length);
    const quiet = { walk: 'step', gain: 'grain', spend: 'peck', draw: 'deal', play: 'deal', discard: 'deal', claim: 'deal', grub: 'page', hurt: 'hit', arrive: 'peep' };
    const first = batch.moves.find((m) => m.kind !== 'die');
    if (first?.kind === 'health') playSound(first.amount > 0 ? 'mend' : 'ouch');
    else if (first) playSound(first.what === 'eggs' && first.kind === 'gain' ? 'egg' : quiet[first.kind]);
    if (dice.length > 0) {
      // Whatever comes next waits until they've been read.
      owed.forEach((o) => {
        release(...o);
        o[2] = 0;
      });
      at(DIE_STAYS, () => {});
      settle();
    } else {
      finish();
    }
    return { finish };
  }

  const card = batch.moves.find((m) => m.kind === 'play');
  // One at a time, each staying up beside the next. What a player's roll
  // brings them follows their own last die, not everyone's.
  let start = card && dice.length > 0 ? CARD_FIRST : 0;
  const readBy = new Map();
  dice.forEach((die, i) => {
    const lands = start + (die.settled ? 0 : DIE_TUMBLE);
    if (start === 0) showDice(i + 1, i);
    else at(start, () => showDice(i + 1, i));
    if (!die.settled) {
      if (start === 0) playSound('rattle');
      else at(start, () => playSound('rattle'));
      at(lands, () => playSound('land'));
    }
    at(lands, () => showDice(i + 1, i + 1));
    start = lands + DIE_READ;
    readBy.set(die.entry.playerId, start);
  });
  // Long enough to read the last one, before any scene takes over.
  if (dice.length > 0) at(start - DIE_READ + LAST_DIE_READ, () => {});
  // Whatever a played card gives comes out of it once it's on the table.
  let draws = 0;
  for (const move of batch.moves) {
    let when = readBy.get(move.playerId) ?? start;
    if (card && move === card) when = 0;
    else if (card && dice.length === 0) when += 700;
    if (move.kind === 'draw') when += draws++ * 260;
    // The die isn't on the page yet, so what comes out of it has to wait to
    // find it. The rest sets up now: a token about to walk mustn't be seen
    // already standing where it's going.
    if (move.from === 'die') at(when, () => MOVES.gain(move, 0));
    else MOVES[move.kind](move, when);
  }
  settle();
  return { finish };
}

// One roll and what it's for. High Producer's two production dice count as
// one roll, so they share a label.
function TableDie({ entry, landed, factor, who }) {
  const { title, waiting, result, good } = dieCaption(entry);
  const isProduction = entry.type === 'productionRoll';
  const faces = isProduction ? productionResult(entry).dice : (entry.dice ?? [{ rolled: entry.roll }]).map((d, i) => ({ roll: d.rolled, hit: good && i === (entry.kept ?? 0) }));
  return html`
    <div class=${`table-die ${landed ? 'has-landed' : ''}`}>
      <div class="table-die-dice" data-spot=${isProduction ? 'die' : null}>
        ${faces.map(({ roll, hit }, i) => html`<${RollingDie} key=${i} roll=${roll} triggered=${hit} landed=${landed} factor=${factor} />`)}
      </div>
      <div class="table-die-label" role="status">
        <b>${title}</b> <span>${landed ? result : waiting}</span>
        ${who && html`<small>${who}</small>`}
      </div>
    </div>
  `;
}

// Over the middle of the board, which isn't the middle of the window.
function dieLeft() {
  const board = find('board');
  return board ? middle(board).x : window.innerWidth / 2;
}

// Where each token stands on its place, so that it sets off from there and
// not from the middle. Kept per place: by the time a token is known to have
// moved, it has already been drawn at the new one.
function noteStanding(state, resting) {
  for (const player of state.players) {
    const token = find(`chicken:${player.id}`);
    const place = find(`place:${player.location}`);
    if (!token || !place) continue;
    const t = token.getBoundingClientRect();
    const p = place.getBoundingClientRect();
    resting.set(`${player.id}|${player.location}`, {
      x: (t.left + t.width / 2 - p.left) / p.width - 0.5,
      y: (t.top + t.height / 2 - p.top) / p.height - 0.5,
    });
  }
}

const actors = (batch) => new Set(batch.moves.map((m) => m.playerId ?? m.entry?.playerId).filter(Boolean));

// batches: [{ key, moves }], oldest first. waiting: true while something
// covers the board, so there's nobody to see them. onDone(batch) takes one
// off the list; taking one off from outside stops it.
export function TableMoves({ batches, waiting, state, myPlayerId, playerNames, onDone }) {
  const { still, factor } = useMotion();
  const layerRef = useRef(null);
  const running = useRef(new Map()).current; // batch -> what play() returned
  const resting = useRef(new Map()).current;
  const [diceGroups, setDice] = useState([]); // one per batch: { batch, dice, done }
  const clearing = useRef(new Map()).current; // batch -> timer that takes its dice away

  // Before the browser paints, so nothing is seen at its destination before
  // it has set off.
  useLayoutEffect(() => {
    for (const [batch, playing] of [...running]) {
      if (waiting || !batches.includes(batch)) playing.finish();
    }
    if (waiting) return;
    const next = batches.filter((b) => !running.has(b));
    next.splice(0, next.length - MOST_WAITING).forEach((batch) => {
      pendingGains(batch.moves).forEach((gain) => release(...gain));
      onDone(batch);
    });
    for (const batch of next) {
      // Someone quicker than their own pieces gets the last ones put down.
      const who = actors(batch);
      for (const [other, playing] of [...running]) {
        if ([...actors(other)].some((id) => who.has(id))) playing.finish();
      }
      // Marked first: with animations off it's over before play() returns.
      running.set(batch, { finish() {} });
      const playing = play(batch, {
        layer: layerRef.current,
        state,
        myPlayerId,
        factor,
        still,
        resting,
        setDice,
        onEnd() {
          running.delete(batch);
          onDone(batch);
        },
      });
      if (running.has(batch)) running.set(batch, playing);
    }
  }, [batches, waiting]);
  useEffect(() => () => [...running.values()].forEach((playing) => playing.finish()), []);

  useEffect(() => noteStanding(state, resting), [state]);

  // Dice stay up for a moment after a batch's last one lands, even if the
  // next batch has started: a quick player still gets to read them.
  useEffect(() => {
    for (const { batch, done } of diceGroups) {
      if (!done || clearing.has(batch)) continue;
      const clear = () => {
        clearing.delete(batch);
        setDice((groups) => groups.filter((g) => g.batch !== batch));
      };
      clearing.set(batch, setTimeout(clear, DIE_STAYS * (still ? 1.4 : Math.max(factor, 0.7))));
    }
  }, [diceGroups]);
  useEffect(() => () => clearing.forEach(clearTimeout), []);

  const dice = diceGroups.flatMap((g) => g.dice);
  const together = state.players.length > 1; // so say whose roll it was

  return html`
    <div class="table-moves" style=${{ '--pace': factor }}>
      ${dice.length > 0 &&
      !waiting &&
      html`<div class="table-dice" style=${{ left: `${dieLeft()}px` }}>
        ${dice.map(
          (d) => html`<${TableDie} key=${d.key} entry=${d.entry} landed=${d.landed} factor=${factor} who=${together && (playerNames?.[d.entry.playerId] ?? d.entry.playerId)} />`,
        )}
      </div>`}
      <div ref=${layerRef} aria-hidden="true"></div>
    </div>
  `;
}

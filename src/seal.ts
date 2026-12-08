// The tour guide follows the active driver.js popover, including when it enters the browser’s top layer.

const FISH = `<svg viewBox="0 0 24 14" aria-hidden="true"><path d="M2 7 C 6 1 14 1 18 7 C 14 13 6 13 2 7 Z M 18 7 L 23 2 L 23 12 Z" fill="#1aa6d8"/><circle cx="7" cy="6" r="1.2" fill="#0e2052"/></svg>`;
const PAPERS = ['#fff2a6', '#ffd3df', '#cde7ff', '#d4f1c5', '#ffd9b3', '#e4daff', '#c6efe4', '#ffcfc7', '#e7f5b3'];
export type Mood = 'idle' | 'talk' | 'point' | 'cheer' | 'wave';
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const done = (a: Animation) =>
  a.finished.then(
    () => undefined,
    () => undefined,
  );
const frame = () => new Promise(r => requestAnimationFrame(() => r(undefined)));

/** A stage in the top layer for exits and confetti, raised above driver.js each time it is used. */
function stage() {
  let el = document.querySelector<HTMLElement>('.seal-stage');
  if (!el) {
    el = document.createElement('div');
    el.className = 'seal-stage';
    el.setAttribute('aria-hidden', 'true');
    el.setAttribute('popover', 'manual');
    document.body.append(el);
  }
  try {
    if (el.matches(':popover-open')) el.hidePopover();
    el.showPopover();
  } catch {
    /* No popover support: the stage is still a fixed layer. */
  }
  return el;
}
function clearStage(el: HTMLElement) {
  if (el.childElementCount) return;
  try {
    el.hidePopover();
  } catch {
    /* Already hidden. */
  }
  el.remove();
}

/** Mini sticky notes (and, for big moments, fish) thrown up and falling with gravity. */
export function burst(x: number, y: number, count: number, fish = false) {
  if (calm()) return;
  const layer = stage();
  const pieces: Promise<void>[] = [];
  for (let i = 0; i < count; i++) {
    const bit = document.createElement('i');
    const isFish = fish && i % 4 === 0;
    bit.className = isFish ? 'seal-bit fish' : 'seal-bit';
    if (isFish) bit.innerHTML = FISH;
    else bit.style.background = PAPERS[i % PAPERS.length];
    layer.append(bit);
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.2;
    const speed = 280 + Math.random() * (fish ? 420 : 260);
    const vx = Math.cos(angle) * speed,
      vy = Math.sin(angle) * speed,
      g = 980,
      life = 0.9 + Math.random() * 0.7,
      spin = (Math.random() - 0.5) * 1080,
      wobble = Math.random() * 6;
    const frames: Keyframe[] = [];
    for (let k = 0; k <= 12; k++) {
      const t = (k / 12) * life;
      frames.push({
        transform: `translate(${x + vx * t + Math.sin(t * 9) * wobble}px, ${y + vy * t + 0.5 * g * t * t}px) rotate(${spin * t}deg) scale(${k === 0 ? 0.3 : 1})`,
        opacity: k > 8 ? 1 - (k - 8) / 4 : 1,
      });
    }
    pieces.push(done(bit.animate(frames, { duration: life * 1000, easing: 'linear', fill: 'forwards' })).then(() => bit.remove()));
  }
  void Promise.all(pieces).then(() => clearStage(layer));
}

type Side = 'left' | 'right' | 'below' | 'above';
export class SealGuide {
  readonly el: HTMLDivElement;
  private squash: HTMLElement;
  private last: DOMRect | null = null;
  private busy = false;
  private ticket = 0;
  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'seal seal-guide';
    this.el.setAttribute('aria-hidden', 'true');
    this.el.dataset.mood = 'idle';
    this.el.innerHTML = `<div class="seal-turn"><div class="seal-squash"><span class="seal-art"></span></div></div>`;
    this.squash = this.el.querySelector('.seal-squash')!;
  }
  mood(mood: Mood) {
    this.el.dataset.mood = mood;
  }
  /** Sit beside the popover, facing and pointing at the step's target, hopping over from the last spot. */
  async join(popover: HTMLElement, target?: Element) {
    // A newer step's join supersedes this one; the watchdog leaves Ceal alone meanwhile.
    const ticket = ++this.ticket;
    this.busy = true;
    try {
      await this.travel(ticket, popover, target);
    } finally {
      if (ticket === this.ticket) this.busy = false;
    }
  }
  /** When a step change begins, wait where Ceal is (above driver.js) instead of vanishing with the old bubble. */
  hold() {
    if (calm() || !this.last || !this.el.isConnected || this.el.parentElement?.classList.contains('seal-stage')) return;
    stage().append(this.el);
    this.el.style.left = `${this.last.left}px`;
    this.el.style.top = `${this.last.top}px`;
  }
  private async travel(ticket: number, popover: HTMLElement, target?: Element) {
    this.hold();
    if (!this.last) popover.append(this.el);
    // driver.js parks the bubble at 0,0 while it moves the spotlight; wait until it is placed and still.
    let p = popover.getBoundingClientRect();
    for (let i = 0; i < 60; i++) {
      await frame();
      const q = popover.getBoundingClientRect();
      const still = Math.abs(q.left - p.left) < 0.5 && Math.abs(q.top - p.top) < 0.5;
      p = q;
      if (q.width > 0 && (q.left > 0 || q.top > 0) && still) break;
    }
    if (ticket !== this.ticket || !popover.isConnected) return;
    const waiting = this.el.parentElement?.classList.contains('seal-stage') ? this.el.parentElement : null;
    popover.append(this.el);
    if (waiting) clearStage(waiting);
    const now = this.place(popover, target);
    const from = this.last;
    this.last = now;
    if (calm()) return;
    if (!from) await this.arrive(now);
    else if (Math.hypot(from.left - now.left, from.top - now.top) > 6) await this.hop(from, now);
  }
  /** Beside the bubble, away from what it points at, and always inside the window. */
  private place(popover: HTMLElement, target?: Element) {
    const size = this.el.offsetWidth || 108;
    const p = popover.getBoundingClientRect();
    const t = target?.getBoundingClientRect();
    const offsets: Record<Side, [number, number]> = {
      left: [-size + 18, p.height - size + 10],
      right: [p.width - 18, p.height - size + 10],
      below: [14, p.height - 8],
      above: [14, -size + 8],
    };
    const inView = (x: number, y: number) => x > 6 && y > 6 && x + size < innerWidth - 6 && y + size < innerHeight - 6;
    const clear = (x: number, y: number) => !t || x > t.right + 8 || x + size < t.left - 8 || y > t.bottom + 8 || y + size < t.top - 8;
    const away: Side[] = t && t.left + t.width / 2 < p.left ? ['right', 'below', 'above', 'left'] : ['left', 'right', 'below', 'above'];
    const at = (s: Side) => [p.left + offsets[s][0], p.top + offsets[s][1]] as const;
    const side = away.find(s => inView(...at(s)) && clear(...at(s))) ?? away.find(s => inView(...at(s))) ?? away[0];
    const [x, y] = at(side);
    const cx = Math.min(Math.max(x, 6), innerWidth - size - 6),
      cy = Math.min(Math.max(y, 6), innerHeight - size - 6);
    this.el.style.left = `${cx - p.left}px`;
    this.el.style.top = `${cy - p.top}px`;
    const now = this.el.getBoundingClientRect();
    if (t) this.aim(now, t);
    return now;
  }
  /** A safety net while the tour runs: re-join a replaced bubble, and come back if pushed off screen. */
  keepUp(popover: HTMLElement | null, target?: Element) {
    if (!popover || this.busy || !popover.getBoundingClientRect().width) return;
    if (!popover.contains(this.el)) return void this.join(popover, target);
    const r = this.el.getBoundingClientRect();
    if (r.width && r.left > 2 && r.top > 2 && r.right < innerWidth - 2 && r.bottom < innerHeight - 2) return;
    this.last = this.place(popover, target);
  }
  private aim(me: DOMRect, t: DOMRect) {
    this.el.dataset.facing = t.left + t.width / 2 > me.left + me.width / 2 ? 'right' : 'left';
  }
  /** First appearance: a belly slide in from the right edge, a pop up, and a wave. */
  private async arrive(now: DOMRect) {
    const dx = innerWidth + 40 - now.left;
    const slide = this.el.animate(
      [{ transform: `translate(${dx}px, 8px)` }, { transform: 'translate(-10px, 8px)', offset: 0.72 }, { transform: 'translate(0, 0)' }],
      { duration: 1000, easing: 'cubic-bezier(.15,.75,.3,1)' },
    );
    this.squash.animate(
      [
        { transform: 'rotate(-78deg) scale(1.05, 0.92)' },
        { transform: 'rotate(-74deg) scale(1.08, 0.9)', offset: 0.62 },
        { transform: 'rotate(12deg) scale(0.88, 1.16)', offset: 0.8 },
        { transform: 'rotate(-4deg) scale(1.1, 0.9)', offset: 0.9 },
        { transform: 'rotate(0) scale(1, 1)' },
      ],
      { duration: 1000, easing: 'ease-out' },
    );
    await sleep(700);
    this.spray(now);
    await done(slide);
    this.mood('wave');
    await sleep(900);
    if (this.el.dataset.mood === 'wave') this.mood('point');
  }
  /** Hop along an arc from the last spot, with anticipation, stretch and a squashy landing. */
  private async hop(from: DOMRect, to: DOMRect) {
    const dx = from.left - to.left,
      dy = from.top - to.top,
      dist = Math.hypot(dx, dy),
      // High enough to read as a hop, never so high the arc leaves the window.
      lift = Math.max(24, Math.min(170, 46 + dist * 0.28, Math.min(from.top, to.top) - 8)),
      spin = dx > 0 ? -1 : 1,
      duration = 560 + Math.min(420, dist * 0.55);
    const path: Keyframe[] = [{ transform: `translate(${dx}px, ${dy}px)`, offset: 0 }];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      path.push({
        transform: `translate(${dx * (1 - t)}px, ${dy * (1 - t) - lift * 4 * t * (1 - t)}px) rotate(${spin * Math.sin(t * Math.PI) * 16}deg)`,
        offset: 0.18 + t * 0.64,
      });
    }
    path.push({ transform: 'translate(0, 0)', offset: 1 });
    this.squash.animate(
      [
        { transform: 'scale(1, 1)', offset: 0 },
        { transform: 'scale(1.2, 0.76)', offset: 0.16 },
        { transform: 'scale(0.84, 1.22)', offset: 0.26 },
        { transform: 'scale(1, 1)', offset: 0.5 },
        { transform: 'scale(0.92, 1.1)', offset: 0.78 },
        { transform: 'scale(1.24, 0.74)', offset: 0.86 },
        { transform: 'scale(0.96, 1.06)', offset: 0.94 },
        { transform: 'scale(1, 1)', offset: 1 },
      ],
      { duration, easing: 'linear' },
    );
    await done(this.el.animate(path, { duration, easing: 'linear' }));
    this.dust(to);
  }
  /** Claps and throws stickies; the finale adds a backflip and fish. */
  async cheer(big = false) {
    if (calm() || !this.el.isConnected) return;
    const previous = this.el.dataset.mood as Mood;
    this.mood('cheer');
    const r = this.el.getBoundingClientRect();
    burst(r.left + r.width / 2, r.top + r.height * 0.35, big ? 46 : 14, big);
    const height = big ? 130 : 38,
      flip = big ? (this.el.dataset.facing === 'right' ? 360 : -360) : 0,
      duration = big ? 1250 : 620;
    this.squash.animate(
      [
        { transform: 'scale(1, 1)' },
        { transform: 'scale(1.18, 0.8)', offset: 0.14 },
        { transform: 'scale(0.86, 1.18)', offset: 0.3 },
        { transform: 'scale(1, 1)', offset: 0.6 },
        { transform: 'scale(1.2, 0.8)', offset: 0.86 },
        { transform: 'scale(1, 1)' },
      ],
      { duration },
    );
    await done(
      this.el.animate(
        [
          { transform: 'translate(0, 0) rotate(0deg)' },
          { transform: 'translate(0, 6px) rotate(0deg)', offset: 0.14 },
          { transform: `translate(0, ${-height}px) rotate(${flip / 2}deg)`, offset: 0.5 },
          { transform: `translate(0, 0) rotate(${flip}deg)`, offset: 0.84 },
          { transform: `translate(0, 0) rotate(${flip}deg)` },
        ],
        { duration, easing: 'cubic-bezier(.3,.7,.4,1)' },
      ),
    );
    if (this.el.dataset.mood === 'cheer') this.mood(previous === 'cheer' ? 'point' : previous);
  }
  /** Leaves the closing tour: waves and slides off when skipped, dives off with a splash when finished. */
  async leave(finished: boolean) {
    this.ticket++;
    const r = this.last && this.el.isConnected ? this.el.getBoundingClientRect() : this.last;
    // Stop any slide or hop in progress so the goodbye starts from where Ceal is on screen.
    for (const a of [...this.el.getAnimations(), ...this.squash.getAnimations()]) if (!(a instanceof CSSAnimation)) a.cancel();
    if (!r || calm()) return this.el.remove();
    const layer = stage();
    layer.append(this.el);
    Object.assign(this.el.style, { left: `${r.left}px`, top: `${r.top}px` });
    if (finished) {
      this.mood('cheer');
      const fall = innerHeight - r.top + 40;
      this.squash.animate(
        [{ transform: 'scale(1.2, 0.8)' }, { transform: 'scale(0.85, 1.2)', offset: 0.25 }, { transform: 'scale(1, 1)' }],
        { duration: 900 },
      );
      await done(
        this.el.animate(
          [
            { transform: 'translate(0, 0) rotate(0deg)' },
            { transform: 'translate(0, -110px) rotate(-90deg)', offset: 0.35 },
            { transform: `translate(30px, ${fall}px) rotate(-190deg)` },
          ],
          { duration: 950, easing: 'cubic-bezier(.4,0,.8,.6)', fill: 'forwards' },
        ),
      );
      this.splash(r.left + r.width / 2);
    } else {
      this.mood('wave');
      await sleep(650);
      await done(
        this.el.animate(
          [
            { transform: 'translate(0, 0)', opacity: 1 },
            { transform: `translate(0, ${innerHeight - r.top + 40}px)`, opacity: 1 },
          ],
          {
            duration: 650,
            easing: 'cubic-bezier(.5,0,.9,.5)',
            fill: 'forwards',
          },
        ),
      );
    }
    this.el.remove();
    clearStage(layer);
  }
  /** Spray of ice where the belly slide stops. */
  private spray(at: DOMRect) {
    const layer = stage();
    for (let i = 0; i < 10; i++) {
      const drop = document.createElement('i');
      drop.className = 'seal-drop';
      layer.append(drop);
      const x = at.left + at.width * 0.25,
        y = at.bottom - 8,
        vx = 60 + Math.random() * 140,
        vy = -(80 + Math.random() * 160);
      void done(
        drop.animate(
          [
            { transform: `translate(${x}px, ${y}px) scale(1)`, opacity: 0.9 },
            { transform: `translate(${x + vx * 0.5}px, ${y + vy * 0.5 + 60}px) scale(0.4)`, opacity: 0 },
          ],
          { duration: 550 + Math.random() * 250, easing: 'ease-out', fill: 'forwards' },
        ),
      ).then(() => {
        drop.remove();
        clearStage(layer);
      });
    }
  }
  /** A puff of dust on landing. */
  private dust(at: DOMRect) {
    const layer = stage();
    for (const side of [-1, 1]) {
      const puff = document.createElement('i');
      puff.className = 'seal-puff';
      layer.append(puff);
      const x = at.left + at.width / 2 + side * 18,
        y = at.bottom - 10;
      void done(
        puff.animate(
          [
            { transform: `translate(${x}px, ${y}px) scale(0.4)`, opacity: 0.7 },
            { transform: `translate(${x + side * 30}px, ${y - 6}px) scale(1.3)`, opacity: 0 },
          ],
          { duration: 420, easing: 'ease-out', fill: 'forwards' },
        ),
      ).then(() => {
        puff.remove();
        clearStage(layer);
      });
    }
  }
  /** Rings and droplets where Ceal dives out of view. */
  private splash(x: number) {
    const layer = stage();
    for (let i = 0; i < 14; i++) {
      const drop = document.createElement('i');
      drop.className = 'seal-drop';
      layer.append(drop);
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.6,
        speed = 240 + Math.random() * 260,
        y = innerHeight - 6;
      void done(
        drop.animate(
          [
            { transform: `translate(${x}px, ${y}px)`, opacity: 1 },
            { transform: `translate(${x + Math.cos(angle) * speed * 0.6}px, ${y + Math.sin(angle) * speed * 0.6 + 120}px)`, opacity: 0 },
          ],
          { duration: 700, easing: 'cubic-bezier(.2,.7,.6,1)', fill: 'forwards' },
        ),
      ).then(() => {
        drop.remove();
        clearStage(layer);
      });
    }
  }
}

/** Types the step text into place while Ceal talks; screen readers get the whole sentence at once. */
export function typeOut(el: HTMLElement, guide: SealGuide) {
  const text = el.textContent ?? '';
  if (calm() || !text) {
    guide.mood('point');
    return () => undefined;
  }
  const typed = document.createElement('span'),
    rest = document.createElement('span'),
    whole = document.createElement('span');
  typed.setAttribute('aria-hidden', 'true');
  rest.setAttribute('aria-hidden', 'true');
  rest.className = 'seal-untyped';
  whole.className = 'sr-only';
  whole.textContent = text;
  rest.textContent = text;
  el.replaceChildren(typed, rest, whole);
  guide.mood('talk');
  let i = 0;
  const timer = setInterval(
    () => {
      i = Math.min(text.length, i + (text[i] === ' ' ? 2 : 1));
      typed.textContent = text.slice(0, i);
      rest.textContent = text.slice(i);
      if (i >= text.length) {
        clearInterval(timer);
        guide.mood('point');
      }
    },
    Math.max(14, Math.min(32, 1100 / text.length)),
  );
  return () => clearInterval(timer);
}

// Menus, overlays and the glue between screens and matches.

import {
  createElement,
  Bot as BotIcon,
  Users,
  Globe,
  BookOpen,
  Sparkles,
  Settings,
  Languages,
  Maximize,
  ArrowLeft,
  Copy,
  LoaderCircle,
  Play,
  Pause,
  LogOut,
  RotateCcw,
  House,
  Music,
  Volume2,
  Vibrate,
  Smartphone,
  Plus,
  LogIn,
  Trophy,
  X,
  Rows3,
  HandGrab,
  Swords,
  Zap,
  Dumbbell,
  Pencil,
  Dices,
  UserRound,
  type IconNode,
} from 'lucide';
import changelogMd from '../../CHANGELOG.md?raw';
import { audio } from '../audio/audio';
import type { BotLevel } from '../game/bot';
import { Game, type Mode } from '../game/game';
import type { Side } from '../game/sim';
import { UNIT_DEFS, UNIT_TYPES } from '../game/units';
import type { ViewState } from '../game/view';
import { getLang, setLang, t, unitText } from '../i18n';
import { NetClient, cleanCode, randomCode } from '../net/online';
import { NICK_MAX, getNickname, randomNickname, safeRemoteNickname, setNickname, type NickSlot } from '../nickname';
import { drawCritter } from '../render/critters';
import type { Renderer } from '../render/renderer';
import { TEAM } from '../render/renderer';
import { inlineMd, parseChangelog, sectionTitle, versionGt } from './whatsnew';

const VERSION = __APP_VERSION__;
const releases = parseChangelog(changelogMd);

function icon(node: IconNode, cls = '') {
  const el = createElement(node);
  if (cls) el.setAttribute('class', cls);
  return el.outerHTML;
}

function h(html: string): HTMLElement {
  const d = document.createElement('div');
  d.innerHTML = html.trim();
  return d.firstElementChild as HTMLElement;
}

export class App {
  game: Game;
  private ui = document.getElementById('ui')!;
  private hud = document.getElementById('hud')!;
  private toastEl = document.getElementById('toast')!;
  private toastTimer = 0;
  private net: NetClient | null = null;
  private lastMode: Mode = 'bot';
  /** Opponent nickname received before an online match starts. */
  private remoteName: string | null = null;
  private lastLevel: BotLevel = 'normal';
  inMenu = true;

  constructor(private r: Renderer) {
    this.game = new Game(r, { mode: 'demo' });
    document.documentElement.lang = getLang();
    document.getElementById('version')!.textContent = `v${VERSION}`;
    document.body.insertAdjacentHTML('beforeend', `<div class="rotate-hint">${icon(Smartphone)}<div>${t('rotate')}</div><button class="btn sun" data-ok>${icon(Play)} ${t('play')}</button></div>`);
    document.querySelector('.rotate-hint [data-ok]')!.addEventListener('click', () => document.body.classList.add('portrait-ok'));
    const params = new URLSearchParams(location.search);
    const room = params.get('room');
    if (room) {
      history.replaceState(null, '', location.pathname);
      this.showJoin(cleanCode(room));
    } else this.showTitle();
  }

  // ---------- helpers ----------
  /** Closes the open pop-up (Esc, tap outside, or the floating X). Null when nothing can be dismissed. */
  dismiss: (() => void) | null = null;

  private show(el: HTMLElement) {
    this.ui.innerHTML = '';
    this.ui.appendChild(el);
    // The screen's own "back" style button decides what closing means.
    const back = el.querySelector<HTMLButtonElement>('[data-back], [data-skip], [data-resume]');
    this.dismiss = back ? () => back.click() : null;
    const panel = el.querySelector<HTMLElement>('.panel');
    if (back && panel) {
      // Wrap the scrollable panel so the X stays pinned to its corner while the content scrolls.
      const wrap = document.createElement('div');
      wrap.className = 'panel-wrap';
      panel.replaceWith(wrap);
      wrap.appendChild(panel);
      const x = h(`<button class="btn ghost close-x" aria-label="${t('close')}" title="${t('close')}">${icon(X)}</button>`);
      x.addEventListener('click', () => back.click());
      wrap.appendChild(x);
    }
    el.addEventListener('click', (e) => {
      if (e.target === el) this.dismiss?.();
    });
    el.querySelectorAll('button').forEach((b) => b.addEventListener('pointerdown', () => audio.click()));
  }
  private clearUi() {
    this.ui.innerHTML = '';
    this.dismiss = null;
  }
  toast(msg: string) {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), 2600);
  }
  private on(el: HTMLElement, sel: string, fn: () => void) {
    el.querySelector(sel)?.addEventListener('click', fn);
  }

  private startDemo() {
    this.inMenu = true;
    this.hud.innerHTML = '';
    this.game = new Game(this.r, { mode: 'demo' });
    audio.playMusic('menu');
  }

  // ---------- title ----------
  showTitle() {
    if (!this.game.isDemo) this.startDemo();
    this.inMenu = true;
    const seen = localStorage.getItem('hh.seenVersion');
    const isNew = !seen || versionGt(VERSION, seen);
    const el = h(`
      <div class="screen">
        <div class="corner">
          <button class="btn ghost icon-btn" data-lang title="${t('language')}">${icon(Languages)}</button>
          <button class="btn ghost icon-btn" data-full title="Fullscreen">${icon(Maximize)}</button>
        </div>
        <h1 class="logo">${'HERD'.split('').map((c, i) => `<span style="animation-delay:${i * 0.1}s">${c}</span>`).join('')} <br>${'HAVOC'
          .split('')
          .map((c, i) => `<span class="w2" style="animation-delay:${0.4 + i * 0.1}s">${c}</span>`)
          .join('')}</h1>
        <p class="tagline">${t('tagline')}</p>
        <button class="nick-chip" data-nick title="${t('nickname')}">${icon(UserRound)}<span>${t('playingAs')} <b>${esc(getNickname('p1', getLang()))}</b></span>${icon(Pencil)}</button>
        <div class="menu">
          <button class="btn big sun" data-bot>${icon(BotIcon)} ${t('vsBot')}</button>
          <button class="btn big pink" data-local>${icon(Users)} ${t('local2p')}</button>
          <button class="btn big" data-online>${icon(Globe)} ${t('online')}</button>
          <button class="btn big green" data-how>${icon(BookOpen)} ${t('howTo')}</button>
          <button class="btn purple" data-new>${icon(Sparkles)} ${t('whatsNew')}${isNew ? `<span class="badge">${t('newBadge')}</span>` : ''}</button>
          <button class="btn ghost" data-settings>${icon(Settings)} ${t('settings')}</button>
        </div>
      </div>`);
    this.on(el, '[data-bot]', () => this.showBotLevels());
    this.on(el, '[data-local]', () => this.startMatch('local'));
    this.on(el, '[data-online]', () => this.showOnline());
    this.on(el, '[data-how]', () => this.showHowTo());
    this.on(el, '[data-new]', () => this.showWhatsNew());
    this.on(el, '[data-settings]', () => this.showSettings(() => this.showTitle()));
    this.on(el, '[data-nick]', () => this.showSettings(() => this.showTitle(), true));
    this.on(el, '[data-lang]', () => {
      setLang(getLang() === 'en' ? 'id' : 'en');
      this.toast(getLang() === 'en' ? 'English' : 'Bahasa Indonesia');
      this.showTitle();
    });
    this.on(el, '[data-full]', () => toggleFullscreen());
    this.show(el);
    // Pop What's New once when a returning player gets a new version.
    if (seen && isNew && !sessionStorage.getItem('hh.autoNew')) {
      sessionStorage.setItem('hh.autoNew', '1');
      this.showWhatsNew();
    }
  }

  private back() {
    return `<button class="btn ghost" data-back>${icon(ArrowLeft)} ${t('back')}</button>`;
  }

  private showBotLevels() {
    const el = h(`
      <div class="screen">
        <h2 class="logo" style="font-size:64px">${t('chooseLevel')}</h2>
        <div class="menu one">
          <button class="btn big green" data-l="easy">${t('easy')}</button>
          <button class="btn big sun" data-l="normal">${t('normal')}</button>
          <button class="btn big pink" data-l="hard">${t('hard')}</button>
          ${this.back()}
        </div>
      </div>`);
    el.querySelectorAll<HTMLElement>('[data-l]').forEach((b) =>
      b.addEventListener('click', () => {
        this.lastLevel = b.dataset.l as BotLevel;
        this.startMatch('bot');
      }),
    );
    this.on(el, '[data-back]', () => this.showTitle());
    this.show(el);
  }

  // ---------- how to ----------
  private showHowTo() {
    const el = h(`
      <div class="screen">
        <div class="panel">
          <h2>${icon(BookOpen)} ${t('howTo')}</h2>
          <h3>${t('rulesTitle')}</h3>
          <ul>${t('rules').map((r) => `<li>${r}</li>`).join('')}</ul>
          ${this.legendHtml()}
          <h3>${t('controlsTitle')}</h3>
          <ul>${t('controls').map((r) => `<li>${r}</li>`).join('')}</ul>
          <h3>Critters</h3>
          <div class="roster">
            ${UNIT_TYPES.map((u) => {
              const d = UNIT_DEFS[u];
              const tx = unitText(u);
              return `<div class="critter-card"><canvas width="152" height="152" data-c="${u}"></canvas><div>
                <b>${tx.name}</b> <span class="skill">· ${tx.skill}</span>
                <div class="stats">${t('cost')} ${d.cost} · ${t('weight')} ${d.weight}</div>
                <small>${tx.desc}</small></div></div>`;
            }).join('')}
          </div>
          <div class="row" style="margin-top:16px">${this.back()}</div>
        </div>
      </div>`);
    el.querySelectorAll<HTMLCanvasElement>('canvas[data-c]').forEach((c) => {
      const ctx = c.getContext('2d')!;
      ctx.translate(76, 120);
      const type = c.dataset.c as (typeof UNIT_TYPES)[number];
      const s = type === 'cow' ? 1.25 : type === 'llama' ? 1.2 : type === 'chick' ? 2 : 1.6;
      ctx.scale(s, s);
      if (type === 'llama') ctx.translate(-6, 0);
      ctx.fillStyle = UNIT_DEFS[type].color;
      drawCritter(ctx, type, { t: 0, walk: 0, moving: false, pushing: false, stunned: false, dizzy: false, puff: false, blink: false, hurt: false, team: TEAM[0] });
    });
    this.on(el, '[data-back]', () => this.showTitle());
    this.show(el);
  }

  // ---------- what's new ----------
  showWhatsNew() {
    localStorage.setItem('hh.seenVersion', VERSION);
    const lang = getLang();
    const el = h(`
      <div class="screen">
        <div class="panel">
          <h2>${icon(Sparkles)} ${t('whatsNew')}</h2>
          ${releases
            .map(
              (r) => `<div class="release"><span class="ver">v${r.version}</span>${r.date ? `<span class="date">${r.date}</span>` : ''}
              ${r.sections
                .map((s) => `<h4>${sectionTitle(s.title, lang)}</h4><ul>${s.items.map((i) => `<li>${inlineMd(lang === 'id' && i.id ? i.id : i.en)}</li>`).join('')}</ul>`)
                .join('')}</div>`,
            )
            .join('')}
          <div class="row" style="margin-top:16px">${this.back()}</div>
        </div>
      </div>`);
    this.on(el, '[data-back]', () => this.showTitle());
    this.show(el);
  }

  // ---------- settings ----------
  private settingsHtml() {
    const seg = (key: string, on: boolean) =>
      `<div class="seg" data-seg="${key}"><button class="${on ? 'on' : ''}" data-v="on">${t('on')}</button><button class="${!on ? 'on' : ''}" data-v="off">${t('off')}</button></div>`;
    const lang = getLang();
    return `
      <div class="toggle"><span>${icon(Music)} ${t('music')}</span>${seg('music', audio.musicOn)}</div>
      <div class="toggle"><span>${icon(Volume2)} ${t('sfx')}</span>${seg('sfx', audio.sfxOn)}</div>
      <div class="toggle"><span>${icon(Vibrate)} ${t('shake')}</span>${seg('shake', this.r.fx.shakeEnabled)}</div>
      <div class="toggle"><span>${icon(Languages)} ${t('language')}</span>
        <div class="seg" data-seg="lang"><button class="${lang === 'en' ? 'on' : ''}" data-v="en">English</button><button class="${lang === 'id' ? 'on' : ''}" data-v="id">Indonesia</button></div></div>`;
  }

  private wireSettings(el: HTMLElement, rerender: () => void) {
    el.querySelectorAll<HTMLElement>('[data-seg]').forEach((seg) => {
      seg.querySelectorAll<HTMLButtonElement>('button').forEach((b) =>
        b.addEventListener('click', () => {
          const key = seg.dataset.seg;
          const v = b.dataset.v!;
          if (key === 'music') audio.setMusic(v === 'on');
          if (key === 'sfx') audio.setSfx(v === 'on');
          if (key === 'shake') {
            this.r.fx.shakeEnabled = v === 'on';
            localStorage.setItem('hh.shake', v);
          }
          if (key === 'lang') setLang(v as 'en' | 'id');
          rerender();
        }),
      );
    });
  }

  private nickHtml() {
    const field = (slot: NickSlot, label: string) => `
      <label class="nick-field"><span>${label}</span>
        <div class="nick-row">
          <input data-nick-in="${slot}" maxlength="${NICK_MAX}" autocomplete="off" spellcheck="false" value="${esc(getNickname(slot, getLang()))}" />
          <button class="btn ghost icon-btn" data-dice="${slot}" title="${t('nickRandom')}">${icon(Dices)}</button>
        </div>
        <small class="nick-msg" data-nick-msg="${slot}"></small>
      </label>`;
    return `<div class="nick-box"><h3>${icon(UserRound)} ${t('nickname')}</h3>${field('p1', t('nickP1'))}${field('p2', t('nickP2'))}</div>`;
  }

  private wireNick(el: HTMLElement) {
    el.querySelectorAll<HTMLInputElement>('[data-nick-in]').forEach((input) => {
      const slot = input.dataset.nickIn as NickSlot;
      const msg = el.querySelector<HTMLElement>(`[data-nick-msg="${slot}"]`)!;
      const save = (quiet = false) => {
        const res = setNickname(slot, input.value);
        msg.textContent = res.ok ? (quiet ? '' : t('nickSaved')) : res.reason === 'rude' ? t('nickRude') : t('nickEmpty');
        msg.classList.toggle('bad', !res.ok);
        if (res.ok && input.value !== res.name) input.value = res.name;
        return res.ok;
      };
      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') input.blur();
        if (e.key === 'Escape') {
          input.value = getNickname(slot, getLang());
          input.blur();
        }
      });
      input.addEventListener('change', () => save());
      el.querySelector(`[data-dice="${slot}"]`)?.addEventListener('click', () => {
        audio.unlock();
        audio.click();
        input.value = randomNickname(Math.random, getLang());
        save(true);
      });
    });
  }

  private showSettings(onBack: () => void, focusNick = false) {
    const el = h(`
      <div class="screen">
        <div class="panel" style="width:min(560px,94vw)">
          <h2>${icon(Settings)} ${t('settings')}</h2>
          ${this.nickHtml()}
          ${this.settingsHtml()}
          <div class="row" style="margin-top:16px">${this.back()}</div>
        </div>
      </div>`);
    this.wireNick(el);
    this.wireSettings(el, () => this.showSettings(onBack));
    this.on(el, '[data-back]', onBack);
    this.show(el);
    if (focusNick) {
      const input = el.querySelector<HTMLInputElement>('[data-nick-in="p1"]')!;
      input.focus();
      input.select();
    }
  }

  // ---------- online ----------
  private showOnline(error = '') {
    if (this.needsTutorial()) return this.showTutorial(() => this.showOnline(error));
    const el = h(`
      <div class="screen">
        <div class="panel" style="width:min(560px,94vw);text-align:center">
          <h2 style="justify-content:center">${icon(Globe)} ${t('online')}</h2>
          <div class="row"><button class="btn big sun" data-create>${icon(Plus)} ${t('createRoom')}</button></div>
          <p class="muted">— ${t('roomCode')} —</p>
          <div class="row">
            <input class="code-in" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD" />
            <button class="btn big" data-join>${icon(LogIn)} ${t('joinRoom')}</button>
          </div>
          ${error ? `<p class="error">${error}</p>` : ''}
          <div class="row" style="margin-top:16px">${this.back()}</div>
        </div>
      </div>`);
    const input = el.querySelector<HTMLInputElement>('input')!;
    input.addEventListener('input', () => (input.value = cleanCode(input.value)));
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') el.querySelector<HTMLButtonElement>('[data-join]')!.click();
    });
    this.on(el, '[data-create]', () => this.createRoom());
    this.on(el, '[data-join]', () => {
      const code = cleanCode(input.value);
      if (code.length === 4) this.showJoin(code);
    });
    this.on(el, '[data-back]', () => this.showTitle());
    this.show(el);
  }

  private closeNet() {
    this.net?.close();
    this.net = null;
  }

  private async createRoom(attempt = 0) {
    this.closeNet();
    const code = randomCode();
    const net = new NetClient(code, 'host');
    this.net = net;
    const link = `${location.origin}/?room=${code}`;
    const el = h(`
      <div class="screen">
        <div class="panel" style="width:min(560px,94vw);text-align:center">
          <h2 style="justify-content:center">${icon(Globe)} ${t('online')}</h2>
          <p class="muted">${t('shareLink')}</p>
          <div class="code">${code}</div>
          <div class="row"><button class="btn sun" data-copy>${icon(Copy)} ${t('copyLink')}</button></div>
          <p class="muted" data-status>${icon(LoaderCircle, 'spin')} ${t('connecting')}</p>
          <div class="row">${this.back()}</div>
        </div>
      </div>`);
    const status = el.querySelector<HTMLElement>('[data-status]')!;
    this.on(el, '[data-copy]', async () => {
      try {
        if (navigator.share && matchMedia('(hover: none)').matches) await navigator.share({ title: 'Herd Havoc', url: link });
        else await navigator.clipboard.writeText(link);
        this.toast(t('copied'));
      } catch {
        /* user cancelled */
      }
    });
    this.on(el, '[data-back]', () => {
      this.closeNet();
      this.showOnline();
    });
    this.show(el);
    net.onMessage = (m) => {
      if (m.t === 'error' && m.code === 'full' && attempt < 3) return void this.createRoom(attempt + 1);
      if (m.t === 'error') return this.showOnline(t('netError'));
      if (m.t === 'joined') status.innerHTML = `${icon(LoaderCircle, 'spin')} ${t('waiting')}`;
      if (m.t === 'hello') this.remoteName = safeRemoteNickname(m.name, t('rival'));
      if (m.t === 'peer' && m.present) {
        this.sendHello(net);
        net.send({ t: 'start', at: Date.now() });
        this.startMatch('host', net);
      }
    };
    net.onClose = () => this.netLost();
    try {
      await net.connect();
    } catch {
      this.showOnline(t('netError'));
    }
  }

  private async showJoin(code: string) {
    if (this.needsTutorial()) return this.showTutorial(() => void this.showJoin(code));
    this.closeNet();
    const net = new NetClient(code, 'guest');
    this.net = net;
    const el = h(`
      <div class="screen">
        <div class="panel" style="width:min(560px,94vw);text-align:center">
          <h2 style="justify-content:center">${icon(Globe)} ${t('online')}</h2>
          <div class="code">${code}</div>
          <p class="muted">${icon(LoaderCircle, 'spin')} ${t('connecting')}</p>
          <div class="row">${this.back()}</div>
        </div>
      </div>`);
    this.on(el, '[data-back]', () => {
      this.closeNet();
      this.showOnline();
    });
    this.show(el);
    net.onMessage = (m) => {
      if (m.t === 'error') {
        this.closeNet();
        return this.showOnline(m.code === 'full' ? t('roomFull') : t('roomMissing'));
      }
      if (m.t === 'joined') this.sendHello(net);
      if (m.t === 'hello') this.remoteName = safeRemoteNickname(m.name, t('rival'));
      if (m.t === 'start') this.startMatch('guest', net);
    };
    net.onClose = () => this.netLost();
    try {
      await net.connect();
    } catch {
      this.showOnline(t('netError'));
    }
  }

  private sendHello(net: NetClient) {
    net.send({ t: 'hello', name: getNickname('p1', getLang()) });
  }

  private netLost() {
    this.closeNet();
    this.toast(t('netError'));
    this.showTitle();
  }

  // ---------- first-match tutorial ----------
  private legendHtml() {
    return `<div class="legend">
      <div><span class="pill sun">${icon(Zap)} 3</span> ${t('legendEnergy')}</div>
      <div><span class="pill purple">${icon(Dumbbell)} 3</span> ${t('legendPower')}</div>
    </div>`;
  }

  private needsTutorial() {
    return !localStorage.getItem('hh.tutorialDone');
  }

  /** Three quick steps shown once, before the very first match. */
  private showTutorial(onDone: () => void) {
    const step = (ic: IconNode, title: string, body: string, color: string) =>
      `<div class="tut-step"><div class="tut-icon" style="background:${color}">${icon(ic)}</div><b>${title}</b><small>${body}</small></div>`;
    const el = h(`
      <div class="screen">
        <div class="panel tut" style="width:min(900px,96vw)">
          <h2>${t('tutTitle')}</h2>
          <div class="tut-steps">
            ${step(Rows3, t('tut1Title'), t('tut1'), 'var(--blue)')}
            ${step(HandGrab, t('tut2Title'), t('tut2'), 'var(--sun)')}
            ${step(Swords, t('tut3Title'), t('tut3'), 'var(--pink)')}
          </div>
          ${this.legendHtml()}
          <div class="row" style="margin-top:14px">
            <button class="btn big sun" data-go>${icon(Play)} ${t('tutGo')}</button>
            <button class="btn ghost" data-skip>${t('tutSkip')}</button>
          </div>
        </div>
      </div>`);
    const done = () => {
      localStorage.setItem('hh.tutorialDone', '1');
      this.clearUi();
      onDone();
    };
    this.on(el, '[data-go]', done);
    this.on(el, '[data-skip]', done);
    this.show(el);
  }

  // ---------- match ----------
  startMatch(mode: Mode, net?: NetClient) {
    audio.unlock();
    this.lastMode = mode;
    this.inMenu = false;
    this.clearUi();
    const me = getNickname('p1', getLang());
    const other = this.remoteName ?? undefined;
    this.remoteName = null;
    const names: Partial<Record<Mode, [string?, string?]>> = {
      bot: [me, undefined],
      local: [me, getNickname('p2', getLang())],
      host: [me, other],
      guest: [other, me],
    };
    this.game = new Game(this.r, {
      mode,
      botLevel: this.lastLevel,
      net,
      names: names[mode],
      onOver: (w, v) => this.showResults(w, v),
      onNetOther: (m) => {
        if (m.t === 'peer' && !m.present) {
          this.toast(t('oppLeft'));
          this.closeNet();
          this.showTitle();
        }
      },
    });
    if (net) net.onClose = () => this.netLost();
    audio.playMusic('battle');
    this.renderHud();
    if (!net && this.needsTutorial()) {
      this.game.hold = true;
      const g = this.game;
      this.showTutorial(() => (g.hold = false));
    }
  }

  private renderHud() {
    const size = Math.round(Math.max(34, Math.min(48, 60 * this.r.scale)));
    const el = h(
      `<button class="btn ghost pause-btn" style="top:${this.r.offY + 94 * this.r.scale}px;width:${size}px;height:${size}px;border-width:3px" title="${t('paused')}">${icon(this.net ? LogOut : Pause)}</button>`,
    );
    el.addEventListener('click', () => this.showPause());
    this.hud.innerHTML = '';
    this.hud.appendChild(el);
  }

  layoutChanged() {
    if (!this.inMenu) this.renderHud();
  }

  showPause() {
    if (this.inMenu || this.game.state === 'over') return;
    this.game.pause();
    const online = !!this.net;
    const el = h(`
      <div class="screen">
        <div class="panel" style="width:min(560px,94vw)">
          <h2>${icon(Pause)} ${t('paused')}</h2>
          ${this.settingsHtml()}
          <div class="row" style="margin-top:16px">
            <button class="btn big sun" data-resume>${icon(Play)} ${t('resume')}</button>
            <button class="btn big pink" data-quit>${icon(LogOut)} ${t('quit')}</button>
          </div>
          ${online ? `<p class="muted">${t('online')}</p>` : ''}
        </div>
      </div>`);
    this.wireSettings(el, () => this.showPause());
    this.on(el, '[data-resume]', () => {
      this.clearUi();
      this.game.resume();
    });
    this.on(el, '[data-quit]', () => {
      this.closeNet();
      this.showTitle();
    });
    this.show(el);
  }

  togglePause() {
    if (this.inMenu) return;
    if (this.game.state === 'paused') {
      this.clearUi();
      this.game.resume();
    } else this.showPause();
  }

  private showResults(winner: Side, v: ViewState) {
    const g = this.game;
    const anyLocal = g.labels.local[0] !== g.labels.local[1];
    const iWon = anyLocal ? g.labels.local[winner] : true;
    const title = anyLocal ? (iWon ? t('youWin') : t('youLose')) : `${esc(g.labels.names[winner])} ${t('wins')}`;
    const left: Side = this.r.leftSide;
    const right: Side = left === 0 ? 1 : 0;
    const el = h(`
      <div class="screen results">
        <h1 class="big-title">${icon(Trophy)} ${title}</h1>
        <div class="panel" style="width:min(520px,94vw)">
          <div class="stat-grid">
            <span></span><span class="hd" style="color:${TEAM[left]}">${esc(g.labels.names[left])}</span><span class="hd" style="color:${TEAM[right]}">${esc(g.labels.names[right])}</span>
            <span>HP</span><span>${v.players[left].hp}</span><span>${v.players[right].hp}</span>
            <span>${t('sent')}</span><span>${v.players[left].sent}</span><span>${v.players[right].sent}</span>
            <span>${t('breaks')}</span><span>${v.players[left].breaks}</span><span>${v.players[right].breaks}</span>
          </div>
        </div>
        <div class="row">
          <button class="btn big sun" data-again>${icon(RotateCcw)} ${t('rematch')}</button>
          <button class="btn big ghost" data-menu>${icon(House)} ${t('menu')}</button>
        </div>
        <p class="muted" style="color:#fff" data-wait></p>
      </div>`);
    this.on(el, '[data-again]', () => {
      if (this.net) {
        g.vote('me');
        el.querySelector('[data-wait]')!.innerHTML = `${icon(LoaderCircle, 'spin')} ${t('waiting')}`;
        const poll = window.setInterval(() => {
          if (g.state !== 'over') {
            clearInterval(poll);
            this.clearUi();
          }
        }, 100);
      } else this.startMatch(this.lastMode);
    });
    this.on(el, '[data-menu]', () => {
      this.closeNet();
      this.showTitle();
    });
    this.show(el);
  }
}

function toggleFullscreen() {
  const d = document as Document & { webkitFullscreenElement?: Element };
  if (document.fullscreenElement || d.webkitFullscreenElement) void document.exitFullscreen?.();
  else {
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    const p = el.requestFullscreen?.() ?? el.webkitRequestFullscreen?.();
    Promise.resolve(p)
      .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape'))
      .catch(() => {});
  }
}

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

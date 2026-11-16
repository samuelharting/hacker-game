import type { Action, ForumPost, GameState } from '../contract';
import { ACHIEVEMENTS, SHOP, TITLES, titleFor } from '../contract';
import { button, el, icon, type View } from './dom';
import { favoriteCommand, fmtDuration } from '../engine/stats';
import { trustLabel } from '../engine/ghostMemory';

/** Why a contract is still locked: the rep gate and/or which story job has to come first. */
export function lockedWhy(post: ForumPost, s: GameState): string {
  const need: string[] = [];
  if (post.minRep !== undefined && s.rep < post.minRep) need.push(`at rep ${post.minRep} (you have ${s.rep})`);
  const todo = (post.after ?? []).map((id) => s.forum.find((p) => p.id === id)).filter((p): p is ForumPost => !!p && p.status !== 'done');
  if (todo.length) need.push(`after ${todo.map((p) => p.title.split('//')[0].trim()).join(', ')}`);
  return need.length ? `unlocks ${need.join(', ')}.` : 'unlocks soon.';
}

export function createForum(dispatch: (action: Action) => void): View<GameState> {
  const element = el('div', 'forum-view');
  const masthead = el('div', 'forum-masthead');
  const banner = el('div', 'bbs-banner');
  banner.append(el('div', 'forum-wordmark', '≡ THE UNDERCITY BBS ≡'), el('div', 'bbs-sub', 'est. 1999 · best viewed in 800x600 · 23 users online · NO NARCS'));
  const marquee = el('div', 'bbs-marquee');
  marquee.append(el('span', '', '*** new contracts posted nightly *** read the rules *** no names no questions *** pay in XMR only ***'));
  const tabs = el('nav', 'bbs-tabs');
  let tab: 'contracts' | 'market' | 'profile' = 'contracts';
  const tabBtns = (['contracts', 'market', 'profile'] as const).map((id) => {
    const b = button(id === 'market' ? 'black market' : id === 'profile' ? 'my profile' : 'contracts', 'bbs-tab', () => { tab = id; selected = null; render(); });
    b.dataset.tab = id;
    return b;
  });
  tabs.append(...tabBtns);
  masthead.append(banner, marquee, tabs);
  let state: GameState | null = null;
  const content = el('div', 'forum-content');
  const footer = el('div', 'panel-footer');
  const count = el('span');
  footer.append(count, el('span', '', 'no names. no questions.'));
  element.append(masthead, content, footer);
  let posts: ForumPost[] = [];
  let selected: string | null = null;

  function difficulty(post: ForumPost): HTMLElement {
    const node = el('span', 'difficulty');
    node.setAttribute('aria-label', `Difficulty ${post.difficulty} out of 5`);
    for (let i = 0; i < 5; i++) node.append(el('span', i < post.difficulty ? 'filled' : '', '●'));
    return node;
  }
  const hash = (str: string) => [...str].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const postCount = (handle: string) => 12 + (hash(handle) % 940);
  const replies = (post: ForumPost) => 1 + (hash(post.id) % 37);
  function renderMarket(s: GameState): void {
    const wrap = el('div', 'bbs-market');
    wrap.append(el('p', 'bbs-note', `wallet: ${s.xmr.toFixed(3)} XMR  ·  all sales final  ·  no refunds  ·  no feds`));
    for (const item of SHOP) {
      const owned = s.upgrades.includes(item.id);
      const row = el('div', `market-row${owned ? ' owned' : ''}`);
      const info = el('div', 'market-info');
      info.append(el('strong', '', item.name), el('span', '', item.blurb));
      const buy = button(owned ? 'owned' : `buy · ${item.price.toFixed(2)} XMR`, 'market-buy', () => dispatch({ type: 'buy', id: item.id }));
      buy.disabled = owned || s.xmr < item.price;
      row.append(info, buy);
      wrap.append(row);
    }
    content.append(wrap);
  }
  function renderProfile(s: GameState): void {
    const wrap = el('div', 'bbs-profile');
    const next = TITLES.find((t) => t.min > s.rep);
    const card = el('div', 'profile-card');
    card.append(el('div', 'profile-name', `@${s.handle}`), el('div', 'profile-title', titleFor(s.rep)));
    const bar = el('div', 'rep-bar');
    const fill = el('div', 'rep-fill');
    const prev = [...TITLES].reverse().find((t) => t.min <= s.rep)!.min;
    fill.style.width = next ? `${((s.rep - prev) / (next.min - prev)) * 100}%` : '100%';
    bar.append(fill);
    card.append(bar, el('div', 'profile-sub', next ? `rep ${s.rep} · ${next.min - s.rep} more to "${next.title}"` : `rep ${s.rep} · max title`));
    card.append(el('div', 'profile-sub', `side gigs solved: ${s.gigsSolved}`));
    const gig = button(s.gig ? 'gig running: check the terminal' : 'grab a side gig (cipher puzzle)', 'market-buy', () => dispatch({ type: 'term', input: 'gig' }));
    gig.disabled = !!s.gig;
    card.append(gig);
    wrap.append(card, el('h3', 'bbs-h3', 'stats'), statsGrid(s), el('h3', 'bbs-h3', `achievements ${s.achievements.length}/${ACHIEVEMENTS.length}`));
    const grid = el('div', 'ach-grid');
    for (const a of ACHIEVEMENTS) {
      const got = s.achievements.includes(a.id);
      const cell = el('div', `ach${got ? ' got' : ''}`);
      cell.append(el('strong', '', got ? a.name : '???'), el('span', '', a.text));
      grid.append(cell);
    }
    wrap.append(grid);
    content.append(wrap);
  }
  function statsGrid(s: GameState): HTMLElement {
    const st = s.stats;
    const fav = favoriteCommand(st);
    const grid = el('dl', 'stat-grid');
    const row = (k: string, v: string, sub?: string) => {
      const cell = el('div', 'stat');
      cell.append(el('dt', '', k), el('dd', '', v));
      if (sub) cell.append(el('small', '', sub));
      grid.append(cell);
    };
    row('jobs closed', String(st.jobsClosed));
    row('burns', String(st.burns));
    row('time played', fmtDuration(st.playT));
    row('commands typed', String(st.commands));
    row('ghost slips caught', `${s.ghost.caught}/${s.ghost.slips}`, trustLabel(s.ghost));
    row('favorite command', fav ? fav.verb : '-', fav ? `typed ${fav.count}x` : undefined);
    const runs = el('div', 'stat stat-runs');
    runs.append(el('dt', '', 'fastest clean run (closed without a burn)'));
    const list = el('ul', 'stat-run-list');
    const done = s.forum.filter((p) => st.fastest[p.id] !== undefined);
    for (const p of done) {
      const li = el('li');
      li.append(el('span', '', p.title.split('//')[0].trim()), el('strong', '', fmtDuration(st.fastest[p.id])));
      list.append(li);
    }
    if (!done.length) list.append(el('li', 'stat-empty', 'close a contract to set a time.'));
    runs.append(list);
    grid.append(runs);
    return grid;
  }
  function render(): void {
    content.replaceChildren();
    tabBtns.forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    if (state && tab === 'market') { count.textContent = `${SHOP.length} items for sale`; renderMarket(state); return; }
    if (state && tab === 'profile') { count.textContent = titleFor(state.rep); renderProfile(state); return; }
    count.textContent = `${posts.filter(post => post.status === 'open').length.toString().padStart(2, '0')} contracts available`;
    const post = posts.find(item => item.id === selected);
    if (post) {
      const detail = el('article', `contract-detail status-${post.status}`);
      detail.append(button('← all contracts', 'text-button back-button', () => { selected = null; render(); }));
      const meta = el('div', 'contract-meta');
      meta.append(el('span', 'contract-handle', `@${post.handle.replace(/^@/, '')}`), difficulty(post), el('span', 'payout', `${post.payoutXmr.toFixed(3)} XMR`));
      detail.append(meta, el('h2', '', post.title), el('p', 'contract-body', post.body));
      const take = button(post.status === 'open' ? 'take contract' : post.status === 'taken' ? 'contract active' : post.status === 'done' ? 'contract complete' : 'access locked', 'primary-button', () => dispatch({ type: 'takeJob', id: post.id }));
      take.disabled = post.status !== 'open';
      take.append(icon(post.status === 'locked' ? 'lock' : post.status === 'done' ? 'check' : 'arrow'));
      detail.append(take);
      if (post.status === 'locked' && state) detail.append(el('p', 'locked-why', lockedWhy(post, state)));
      if (post.id === 'neon-gym' && post.status === 'taken') {
        const onsite = button('go on site  (walk into the gym)', 'primary-button onsite-button', () => window.dispatchEvent(new Event('undercity:onsite')));
        onsite.append(icon('arrow'));
        detail.append(onsite);
      }
      content.append(detail);
      return;
    }
    if (!posts.length) content.append(el('div', 'empty-state', 'The board is quiet. Check back in a moment.'));
    const list = el('div', 'contract-list');
    const head = el('div', 'bbs-head');
    head.append(el('span', '', '#'), el('span', '', 'thread'), el('span', '', 'posted by'), el('span', '', 'reward'), el('span', '', 'status'));
    list.append(head);
    for (const item of posts) {
      const row = button('', `contract-row status-${item.status}`, () => { selected = item.id; render(); });
      const leading = el('span', 'contract-number', item.status === 'locked' ? '×' : String(posts.indexOf(item) + 1).padStart(2, '0'));
      const title = el('span', 'contract-title-group');
      title.append(el('span', 'contract-title', item.title), el('span', 'contract-handle', `${replies(item)} replies · last post ${item.status === 'open' ? 'today' : '2 days ago'}`));
      const by = el('span', 'bbs-by');
      by.append(el('span', 'bbs-user', item.handle.replace(/^@/, '')), el('span', 'bbs-posts', `${postCount(item.handle)} posts`));
      const right = el('span', 'contract-reward');
      right.append(el('span', 'payout', `${item.payoutXmr.toFixed(3)} XMR`), difficulty(item));
      row.append(leading, title, by, right, el('span', 'contract-status', item.status === 'taken' ? 'ACTIVE' : item.status.toUpperCase()));
      row.setAttribute('aria-label', `${item.title}, ${item.status}, ${item.payoutXmr.toFixed(3)} XMR`);
      list.append(row);
    }
    content.append(list);
  }
  return {
    element,
    update(next) {
      // the contract you were looking at just closed: go back to the list so the newly opened one shows
      const was = posts.find((p) => p.id === selected)?.status;
      if (was === 'taken' && next.forum.find((p) => p.id === selected)?.status === 'done') selected = null;
      posts = next.forum;
      state = next;
      render();
    },
  };
}

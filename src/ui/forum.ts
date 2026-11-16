import type { Action, ForumPost, GameState } from '../contract';
import { button, el, icon, type View } from './dom';

export function createForum(dispatch: (action: Action) => void): View<GameState> {
  const element = el('div', 'forum-view');
  const masthead = el('div', 'forum-masthead');
  masthead.append(el('div', 'forum-wordmark', 'the undercity'), el('span', 'micro-label', '// CONTRACTS'));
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
  function render(): void {
    content.replaceChildren();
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
    for (const item of posts) {
      const row = button('', `contract-row status-${item.status}`, () => { selected = item.id; render(); });
      const leading = el('span', 'contract-number', item.status === 'locked' ? '×' : String(posts.indexOf(item) + 1).padStart(2, '0'));
      const title = el('span', 'contract-title-group');
      title.append(el('span', 'contract-title', item.title), el('span', 'contract-handle', `@${item.handle.replace(/^@/, '')}`));
      const right = el('span', 'contract-reward');
      right.append(el('span', 'payout', `${item.payoutXmr.toFixed(3)} XMR`), difficulty(item));
      row.append(leading, title, right, el('span', 'contract-status', item.status === 'taken' ? 'ACTIVE' : item.status.toUpperCase()));
      row.setAttribute('aria-label', `${item.title}, ${item.status}, ${item.payoutXmr.toFixed(3)} XMR`);
      list.append(row);
    }
    content.append(list);
  }
  return {
    element,
    update(state) {
      posts = state.forum;
      render();
    },
  };
}

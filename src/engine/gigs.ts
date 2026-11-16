// Side gigs: harmless Caesar-cipher word puzzles found on the in-game board.
// Teaches the classic substitution cipher (and why it's weak: only 25 keys).

const PHRASES = [
  { plain: 'the owl flies at midnight', hint: 'the first word is "the"' },
  { plain: 'pizza is the real payment', hint: 'it is about food' },
  { plain: 'never trust a free usb stick', hint: 'it is advice' },
  { plain: 'the password is still password', hint: 'someone never changed it' },
  { plain: 'meet me behind the arcade', hint: 'it is a meeting spot' },
  { plain: 'ghost says hi', hint: 'three short words' },
  { plain: 'patch your printers', hint: 'it is advice for admins' },
  { plain: 'the cake was a decoy', hint: 'it is about dessert' },
];

export function caesar(text: string, shift: number): string {
  const k = ((shift % 26) + 26) % 26;
  return text.replace(/[a-z]/gi, (c) => {
    const base = c <= 'Z' ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - base + k) % 26) + base);
  });
}

export interface Gig { cipher: string; plain: string; shift: number; hint: string; reward: number }

export function newGig(solved: number, rand: () => number = Math.random): Gig {
  const p = PHRASES[(solved + Math.floor(rand() * PHRASES.length)) % PHRASES.length];
  const shift = 1 + Math.floor(rand() * 25);
  return {
    plain: p.plain,
    shift,
    cipher: caesar(p.plain, shift).toUpperCase(),
    hint: `${p.hint}. shift is between 1 and 25`,
    reward: +(0.03 + Math.min(solved, 5) * 0.01).toFixed(2),
  };
}

// Mission 3: MoonDaddy. A fake "send 0.1 get 0.2 back" giveaway account is
// scamming undercity forum users. OSINT across made-up profiles, a base64 bio,
// a leaked MD5 that links two accounts, and a wallet address that ties it together.
// Lesson: phishing red flags, verify before you trust, password reuse links identities.
import type { Investigation } from './types';
import type { Row, VFS } from '../shell';
import { md5, toB64 } from '../shell';

const ID = 'moondaddy';
export const SCAM_WALLET = '84MoonQxGRmPa7dTzz9LAMBOs00n';
export const SHARED_PW = 'tothemoon1';
export const SHARED_HASH = md5(SHARED_PW);
export const BIO_B64 = toB64('giveaway bot by @lil_satoshi | 3 XMR/month | no refunds lol');

function caseFiles(): VFS {
  const base = `/home/n0body/cases/${ID}`;
  return {
    [`${base}/brief.txt`]: { content: [
      'from: the_undercity_mods',
      're: MoonDaddy',
      '',
      'an account called MoonDaddy posts "GIVEAWAY: send 0.1 XMR, get 0.2 back, 10 MINUTES ONLY" every night.',
      'eleven users sent money. zero got anything back. one of them sent it twice "to be sure".',
      'we need the real person behind it, not just the sock puppet. banning a puppet is like cutting a hydra\'s hair.',
      '',
      'attached: reports.txt (user complaints), profiles.txt (public profile dump of everyone involved).',
      'mod panel box: undercity-mod (10.66.0.5), user modbot / BanHammer!  (yes we know.)',
      'warning: some of our junior mods can see the panel query log. keep queries tight.',
    ].join('\n') },
    [`${base}/reports.txt`]: { content: [
      'report  user          says',
      '#101    pizza_wizard  "moondaddy said send 0.1 to ' + SCAM_WALLET + ' and i get 0.2. i got 0. pls help"',
      '#102    n00b_n00dle   "it was 10 minutes only so i HAD to. wallet ' + SCAM_WALLET + '"',
      '#103    vexx          "everyone is saying it is me because i am loud. i am loud because i am INNOCENT"',
      '#104    pizza_wizard  "sent it again in case the first one got lost. ' + SCAM_WALLET + '"',
      '#105    granny_byte   "the profile pic is a stock photo of a lambo. lambos are not real"',
      '#106    crypto_clara  "moondaddy DMed me a vip giveaway link. did not click. i am not new"',
      '#107    lil_satoshi   "not me. i just sell bots. what people do with bots is their business"',
      '#108    n00b_n00dle   "update: still 0"',
    ].join('\n') },
    [`${base}/profiles.txt`]: { content: [
      'MoonDaddy     | joined: 2026-11-01 | bio: *** daily giveaways *** ' + BIO_B64,
      'MoonDaddy     | tipjar: ' + SCAM_WALLET,
      'vexx          | joined: 2019-03-14 | bio: i post a lot. deal with it.',
      'vexx          | tipjar: 84VexxLoudButBroke00000000000',
      'crypto_clara  | joined: 2021-06-02 | bio: not your keys not your coins. not your business either.',
      'crypto_clara  | tipjar: 84ClaraColdWalletOnly000000000',
      'lil_satoshi   | joined: 2024-01-20 | bio: bots for sale. giveaway bots, trading bots, birthday bots.',
      'lil_satoshi   | tipjar: 84SatoshiBotShop111111111111',
      'grandpa_gains | joined: 2018-08-08 | bio: retired. 3 grandkids. "patience is the real alpha" (junior mod since nov)',
      'grandpa_gains | tipjar: ' + SCAM_WALLET,
    ].join('\n') },
    [`${base}/crypto-words.txt`]: { content: ['hodl', 'lambo', 'wagmi', 'moon', 'tothemoon', 'tothemoon1', 'diamondhands', 'bagholder', 'satoshi', 'alpha'].join('\n') },
  };
}

function users(): Row[] {
  return [
    { id: 1, handle: 'vexx', joined: '2019-03-14', posts: 9120, last_ip: '10.66.4.9', pw_hash: md5('ILoveCaps!!') },
    { id: 2, handle: 'crypto_clara', joined: '2021-06-02', posts: 1402, last_ip: '10.66.7.2', pw_hash: md5('c0ld-st0rage-only') },
    { id: 3, handle: 'lil_satoshi', joined: '2024-01-20', posts: 310, last_ip: '10.66.2.44', pw_hash: md5('botsbotsbots') },
    { id: 4, handle: 'grandpa_gains', joined: '2018-08-08', posts: 2210, last_ip: '10.66.9.17', pw_hash: SHARED_HASH },
    { id: 5, handle: 'pizza_wizard', joined: '2025-02-11', posts: 88, last_ip: '10.66.3.3', pw_hash: md5('pepperoni') },
    { id: 6, handle: 'MoonDaddy', joined: '2026-11-01', posts: 31, last_ip: '10.66.250.1', pw_hash: SHARED_HASH },
    { id: 7, handle: 'n00b_n00dle', joined: '2026-10-30', posts: 6, last_ip: '10.66.3.8', pw_hash: md5('password') },
  ];
}

const analysed = (line: string) => /\b(grep|sql|sort|uniq|awk|cut|base64|hashid|crack)\b/.test(line);

export const moonDaddy: Investigation = {
  id: ID,
  post: {
    handle: 'the_undercity_mods',
    title: 'moondaddy // a fake giveaway account is robbing our users',
    body: [
      'official mod post. yes, mods hire too.',
      'MoonDaddy runs a "double your XMR" giveaway every night. it doubles nothing.',
      'we want the human behind it. evidence, not vibes. vexx is loud but loud is not a crime.',
      'you get read access to the mod panel. do not ban anyone yourself, you are not a mod, sit down.',
      '0.9 XMR + a shiny "trusted" badge nobody respects.',
    ].join('\n'),
    payoutXmr: 0.9,
    difficulty: 3,
    minRep: 5, // one under the guaranteed rep so the gate never sits razor-thin
    after: ['arcade-kingpin'], // story order: carla vouches for you to the undercity mods
  },
  intro: [
    'the mods dropped a case folder on your relay: ~/cases/moondaddy/  (brief.txt, reports.txt, profiles.txt, crypto-words.txt)',
    'mod panel box: undercity-mod 10.66.0.5 (creds in the brief). trace = the scammer noticing the mods are onto him.',
    'tip: big `SELECT *` queries show up in the panel query log. ask for exactly what you need.',
  ],
  ghostIntro: 'giveaway scam. classic. start with the profiles. that bio has a weird blob at the end, want me to decode it?',
  subnet: '10.66.0.0/24',
  hosts: () => [
    {
      ip: '10.66.0.5', id: 'mod', name: 'undercity-mod', kind: 'server', access: 'login', user: 'modbot', pass: 'BanHammer!',
      ports: [{ port: '22/tcp', service: 'ssh', version: 'OpenSSH 9.3' }, { port: '443/tcp', service: 'https', version: 'undercity mod panel 4.2' }, { port: '5432/tcp', service: 'postgresql', version: 'PostgreSQL 15 (forum users)' }],
      files: [
        { name: 'mod_rules.txt', body: ['1. no doxxing', '2. no banning people you just do not like (vexx)', '3. junior mods get read access to the panel query log so they "learn"', '4. whoever keeps changing the forum font to comic sans: we will find you'].join('\n') },
      ],
      fs: {
        '/var/log/panel/queries.log': { content: ['2026-11-14 22:01 grandpa_gains  SELECT handle FROM users WHERE handle = \'MoonDaddy\'', '2026-11-14 22:02 grandpa_gains  SELECT * FROM reports WHERE handle = \'MoonDaddy\'', '2026-11-14 22:05 grandpa_gains  DELETE FROM reports WHERE id = 99   -- (denied: junior mods are read-only)', '2026-11-15 09:12 crypto_clara  (not a mod. tried anyway. denied.)'].join('\n') },
      },
      tables: { users: users() },
      banner: 'undercity mod panel :: be nice, be fair, be read-only',
    },
  ],
  caseFiles,
  objectives: [
    { id: 'bio', text: 'decode what is hidden in the MoonDaddy bio' },
    { id: 'reuse', text: 'link MoonDaddy to a real account' },
    { id: 'wallet', text: 'follow the money (the scam wallet)' },
  ],
  clues: [
    { id: 'bio', note: 'the bio blob decodes to an ad: "giveaway bot by @lil_satoshi". he sells the bot. that makes him a vendor, not the operator.', match: (e) => /giveaway bot by @lil_satoshi/.test(e.out) },
    { id: 'hashtype', note: `MoonDaddy's password hash is plain unsalted MD5.`, match: (e) => /^hashid\b/.test(e.line) && e.line.includes(SHARED_HASH) && /MD5/.test(e.out) },
    { id: 'reuse', note: 'MoonDaddy and grandpa_gains have the exact same password hash. same password, same person (or very close).', match: (e) => e.host === 'mod' && /^sql\b/.test(e.line) && /MoonDaddy/.test(e.out) && /grandpa_gains/.test(e.out) && (e.out + e.line).includes(SHARED_HASH) },
    { id: 'cracked', note: `the shared password is "${SHARED_PW}". somebody really believes.`, match: (e) => e.out.includes(`: ${SHARED_PW}`) },
    { id: 'wallet', note: 'the scam wallet is also grandpa_gains\' tip jar. he sends victims to his own wallet.', match: (e) => analysed(e.line) && e.out.includes(SCAM_WALLET) && /grandpa_gains/.test(e.out) },
    { id: 'insider', note: 'grandpa_gains has been checking the MoonDaddy reports in the mod panel and tried to delete one.', match: (e) => /grandpa_gains\s+DELETE/.test(e.out) },
  ],
  required: ['reuse', 'wallet'],
  suspects: ['grandpa_gains', 'vexx', 'lil_satoshi', 'crypto_clara'],
  culprit: 'grandpa_gains',
  traceInside: 0.7, // balance: fewer steps on the mod box, so each second there costs more
  noisy: (line, host) => (host === 'mod' && /^sql\b/.test(line) && /select\s+\*\s+from\s+users\b(?!.*where)/i.test(line) ? 5 : /^crack\b/.test(line) ? 2 : 0),
  payout: 0.9,
  rep: 3,
  hint(found) {
    if (!found.has('bio')) return "MoonDaddy's bio ends in a base64 blob. decode it (or ask me to). then think about what it does and doesn't prove.";
    if (!found.has('reuse')) return 'log into undercity-mod. the users table has password hashes. find MoonDaddy\'s, run hashid on it, then ask: does anyone else have the same hash?';
    if (!found.has('wallet')) return 'follow the money. reports.txt has the wallet victims paid. grep that address across profiles.txt.';
    return "a hash match and a wallet match. that's two independent links to one handle. when you're sure: accuse <handle>.";
  },
  winText: [
    'the_undercity_mods: confirmed. grandpa_gains is MoonDaddy. the "3 grandkids" were 3 more sock puppets.',
    'the_undercity_mods: he is banned, the wallet is flagged, and his motivational quote is now a warning sign pinned to the front page.',
    'pizza_wizard: "does this mean i get my 0.2 back" (no.)',
  ],
  wrongText: (name) => [
    `you posted your evidence naming ${name}. the mods banned ${name} within the hour.`,
    name === 'vexx' ? 'vexx: "I TOLD YOU I WAS INNOCENT" (in caps, which did not help his case originally either).' : name === 'lil_satoshi' ? 'lil_satoshi: "i sell bots. i sell bots to EVERYONE." (true, sadly.)' : `${name} has receipts. they are very angry receipts.`,
    'MoonDaddy posted a new giveaway that night. "STILL HERE". the real one is laughing.',
  ],
  burnText: [
    '!!! grandpa_gains saw your queries in the panel log.',
    'MoonDaddy deleted itself, the wallet emptied, and "grandpa" posted a quote about patience. trail gone.',
  ],
  debrief({ found, win, accused, ghostSlips, caughtSlips }) {
    const items = [
      { topic: 'Phishing red flags', whatHappened: 'the giveaway had every classic sign: too good to be true, a countdown ("10 minutes only"), a brand-new account, a stock photo.', realWorld: 'urgency + free money + new account = scam. real giveaways never ask you to send first.', good: true },
      { topic: 'Encoding is not hiding', whatHappened: found.has('bio') ? 'the base64 in the bio was just an ad for the bot. one decode.' : 'you never decoded the bio blob.', realWorld: 'base64 is for transport, not secrecy. anyone can read it.', good: found.has('bio') },
      { topic: 'Tools are not culprits', whatHappened: accused === 'lil_satoshi' ? 'you blamed the guy who sold the bot. he sells it to everyone.' : found.has('bio') ? 'the bio pointed at the bot vendor. you kept digging past it.' : 'you did not chase the bot vendor.', realWorld: 'attribution needs independent evidence. a tool showing up does not name the person using it.', good: accused !== 'lil_satoshi' },
      { topic: 'Password reuse links identities', whatHappened: found.has('reuse') ? 'MoonDaddy and grandpa_gains shared one unsalted MD5 hash. same password, same hash, linked accounts.' : 'you never compared password hashes.', realWorld: 'unique passwords per account, and salted slow hashes (bcrypt/argon2) so identical passwords do not produce identical hashes.', good: found.has('reuse') },
      { topic: 'Follow the money', whatHappened: found.has('wallet') ? 'the scam wallet was his own tip jar.' : 'you never traced the wallet.', realWorld: 'payment details are often the strongest link in fraud cases. verify the receiver before you pay anyone.', good: found.has('wallet') },
      { topic: 'Insider access', whatHappened: found.has('insider') ? 'the scammer was a junior mod reading the reports about himself.' : 'the scammer was also a junior mod who could watch the investigation.', realWorld: 'least privilege and access reviews: the people being investigated should not see the investigation.', good: found.has('insider') },
    ];
    if (ghostSlips) items.push({ topic: 'Check your AI', whatHappened: caughtSlips ? `ghost slipped ${ghostSlips}x and you made it re-check.` : `ghost slipped ${ghostSlips}x and you never asked it to re-check.`, realWorld: 'AI triage is fast, not right. re-run the query yourself before you act on it.', good: caughtSlips > 0 });
    if (!win && !accused) items.push({ topic: 'Stay quiet', whatHappened: 'grandpa_gains saw the queries and ran.', realWorld: 'in insider cases, keep the investigation off systems the insider can see.', good: false });
    return items;
  },
};

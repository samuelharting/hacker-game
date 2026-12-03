// `help <command>`: what each puzzle verb does, with examples. All of it works
// only on the game's in-memory story data.
export interface HelpTopic {
  usage: string;
  what: string;
  examples: string[];
}

export const HELP: Record<string, HelpTopic> = {
  // ---- toolkit (works on the files of whatever box you're on) ----
  ls: { usage: 'ls [-la] [dir]', what: 'list files. -la shows owners and permissions (look for world-readable stuff).', examples: ['ls', 'ls -la /srv/playout/backup'] },
  cd: { usage: 'cd <dir>', what: 'change directory. `cd` alone goes home.', examples: ['cd cases/moondaddy', 'cd ..'] },
  pwd: { usage: 'pwd', what: 'print where you are.', examples: ['pwd'] },
  cat: { usage: 'cat <file>', what: 'print a whole file. fine for notes, loud on big logs: grep those instead.', examples: ['cat notes.txt', 'cat brief.txt'] },
  head: { usage: 'head -n N [file]', what: 'first N lines of a file or a pipe.', examples: ['head -n 5 scores.log', 'sort -n scores.log | head -n 3'] },
  tail: { usage: 'tail -n N [file]', what: 'last N lines. logs grow at the bottom, so this is the newest stuff.', examples: ['tail -n 20 /var/log/auth.log'] },
  wc: { usage: 'wc -l [file]', what: 'count lines (how many hits did that grep get?).', examples: ['grep FAILED auth.log | wc -l'] },
  grep: { usage: 'grep [-i -v -c -n] <pattern> [file]', what: 'find lines containing a pattern. -i ignore case, -v invert, -c count, -n line numbers.', examples: ['grep KNG scores.log', 'grep -i failed /var/log/auth.log', 'grep -c 10.0.42.23 admin-api.log'] },
  sort: { usage: 'sort [-n -r -k N -t C] [file]', what: 'sort lines. -n numeric, -r reverse, -k column, -t separator.', examples: ['sort -n -r -k 3 scores.log | head -n 5'] },
  uniq: { usage: 'uniq [-c]', what: 'collapse repeated lines (sort first). -c counts them: great for "who shows up the most".', examples: ["awk '{print $3}' auth.log | sort | uniq -c"] },
  cut: { usage: 'cut -d C -f N', what: 'pull one field out of each line, split on character C.', examples: ['grep hex app.conf | cut -d= -f2'] },
  awk: { usage: "awk '{print $N}'", what: 'print column N of each line (split on spaces).', examples: ["awk '{print $2}' scores.log"] },
  find: { usage: "find <dir> -name '<glob>'", what: 'search the box for files by name.', examples: ["find / -name '*.log'", "find / -name '*.bak'"] },
  file: { usage: 'file <path>', what: 'guess what kind of file something is.', examples: ['file busstop.pcap'] },
  strings: { usage: 'strings <file>', what: 'pull readable text out of a binary-ish file.', examples: ['strings firmware.bin | grep -i pass'] },
  echo: { usage: 'echo <text>', what: 'print text, mostly to pipe it into a decoder.', examples: ['echo aGVsbG8= | base64 -d'] },
  base64: { usage: 'base64 [-d] [file]', what: 'encode, or -d decode. base64 is encoding, not encryption: anyone can reverse it.', examples: ['echo a2V2OmFyY2FkZWtpbmch | base64 -d'] },
  xxd: { usage: 'xxd [-p | -r -p] [file]', what: 'hex dump, or -r -p to turn hex back into text.', examples: ['echo 68656c6c6f | xxd -r -p'] },
  hashid: { usage: 'hashid <hash>', what: 'guess a hash type from its length and shape (32 hex chars = probably MD5).', examples: ['hashid 5f4dcc3b5aa765d61d8327deb882cf99'] },
  crack: { usage: 'crack <hash> <wordlist>  |  crack <host>', what: 'with a hash + wordlist: try every word against the hash (quiet, offline). with a host: brute-force its login (works, but very LOUD).', examples: ['crack 5f4dcc3b5aa765d61d8327deb882cf99 wordlists/common.txt', 'crack signage-ctl'] },
  sql: { usage: 'sql "SELECT ... FROM <table> [WHERE ...]"', what: 'query the fake database tables on the box you are on. read-only.', examples: [`sql "SELECT * FROM scores WHERE initials = 'KNG'"`, `sql "SELECT handle, COUNT(*) FROM users GROUP BY pw_hash"`] },
  pcap: { usage: 'pcap read <file> | pcap follow <file> <n> | pcap filter <expr> | pcap close', what: 'open a packet capture in the sharkfin viewer, follow one conversation, or filter the list.', examples: ['pcap read captures/neonguest-lot.pcap', 'pcap filter http', 'pcap follow 3'] },
  // ---- game verbs ----
  scan: { usage: 'scan [-sV] [-p 22,80] [host]', what: 'nmap-style scan of the hosts you can reach. -sV asks every service its version (louder).', examples: ['scan', 'scan -sV signage-ctl', 'scan -p 22,23 10.0.7.40'] },
  nmap: { usage: 'nmap ...', what: 'same as scan.', examples: ['nmap -sV 10.0.7.40'] },
  connect: { usage: 'connect <host|ip>', what: 'open a session on a host you have found. trace builds while you are connected.', examples: ['connect frontdesk-pc', 'connect 10.0.7.40'] },
  ssh: { usage: 'ssh <user>@<host>', what: 'open a real login session. it prompts for the password (typing it costs nothing; a wrong one is logged).', examples: ['ssh signage@10.0.7.40', 'ssh admin@signage-ctl'] },
  curl: { usage: 'curl [-s -i -L -u user:pass -X METHOD -d DATA -H "K: v" -o FILE] URL', what: 'talk HTTP to a web service. -i shows headers/status, -L follows redirects, -o saves the body to a file.', examples: ['curl -s http://10.0.7.12/Public/notes.txt', 'curl -i http://10.0.7.40:8080/api/displays', 'curl -u signage:Pump1tUp! -d "msg=hi" http://10.0.7.40:8080/api/playlist'] },
  wget: { usage: 'wget URL [-O file]', what: 'download a URL to your current directory (quiet curl -o).', examples: ['wget http://10.0.7.12/Public/notes.txt -O loot.txt'] },
  gobuster: { usage: 'gobuster dir -u URL -w WORDLIST', what: 'brute-force web paths from a wordlist. finds hidden admin panels and APIs.', examples: ['gobuster dir -u http://10.0.7.40:8080/ -w wordlists/common.txt'] },
  hydra: { usage: 'hydra -l user|-L users -p pass|-P list ssh://host', what: 'online password brute force against a login service. fast, but every attempt is a log line.', examples: ['hydra -l signage -P wordlists/short.txt ssh://10.0.7.40', 'hydra -L wordlists/users.txt -P wordlists/short.txt ssh://10.0.7.40'] },
  sqlmap: { usage: 'sqlmap -u "URL?param=1" [--tables] [--dump]', what: 'detect SQL injection in a web parameter, then dump the table behind it.', examples: ['sqlmap -u "http://10.0.7.40:8080/item?id=1"', 'sqlmap -u "http://10.0.7.40:8080/item?id=1" --dump'] },
  sudo: { usage: 'sudo -l | sudo -i | sudo <cmd>', what: 'check what you may run as root, become root, or run one command as root.', examples: ['sudo -l', 'sudo -i'] },
  id: { usage: 'id', what: 'your uid, gid and groups on this box.', examples: ['id'] },
  uname: { usage: 'uname -a', what: 'kernel and architecture. kernel version feeds searchsploit.', examples: ['uname -a'] },
  ps: { usage: 'ps aux', what: 'running processes and which user owns them.', examples: ['ps aux'] },
  md5sum: { usage: 'md5sum FILE', what: 'hash a file (compare a downloaded copy with the original).', examples: ['md5sum exploit.py'] },
  scp: { usage: 'scp user@host:/path .', what: 'copy a file off a box you have a session on.', examples: ['scp carla@10.0.42.10:/var/log/leaderboard/admin-api.log .'] },
  searchsploit: { usage: 'searchsploit <term>', what: 'search the exploit database by product/version (feed it scan -sV output).', examples: ['searchsploit openssh 8.9'] },
  exploit: { usage: 'exploit <CVE>', what: 'run a staged exploit against the box you are on. some return root.', examples: ['exploit CVE-2024-6387'] },
  login: { usage: 'login <user> <pass>', what: 'log into the host you are connected to. wrong passwords are logged and add trace.', examples: ['login signage <password from the note>'] },
  tv: { usage: 'tv list | tv set "msg"', what: 'signage only: list the displays, or put your message on them.', examples: ['tv list', 'tv set "pay your dues"'] },
  logs: { usage: 'logs', what: 'show your own entries in this host\'s logs.', examples: ['logs'] },
  cleanup: { usage: 'cleanup', what: 'truncate the logs that matter on this host (gym job: needs root).', examples: ['cleanup'] },
  disconnect: { usage: 'disconnect', what: 'close the session. on the gym job the contract closes once the TVs are done AND you have the flag.', examples: ['disconnect'] },
  wireshark: { usage: 'wireshark <file.pcap>', what: 'open a capture in the sharkfin viewer (same as pcap read).', examples: ['wireshark captures/neonguest-lot.pcap'] },
  evidence: { usage: 'evidence', what: 'case notes: which clues you have found so far, and the suspect list.', examples: ['evidence'] },
  accuse: { usage: 'accuse <name>', what: 'close an investigation by naming who did it. wrong name = case blown.', examples: ['accuse kev'] },
  gig: { usage: 'gig', what: 'start a side gig: a caesar cipher dead drop. pays XMR and +1 rep.', examples: ['gig'] },
  shift: { usage: 'shift <n>', what: 'try shifting the gig cipher back by n letters.', examples: ['shift 3'] },
  solve: { usage: 'solve <plain text>', what: 'turn in the decoded gig message.', examples: ['solve meet at the docks'] },
  shop: { usage: 'shop', what: 'the black market list.', examples: ['shop'] },
  buy: { usage: 'buy <id>', what: 'buy an upgrade from the black market.', examples: ['buy relay'] },
  status: { usage: 'status', what: 'current job, phase and trace.', examples: ['status'] },
  whoami: { usage: 'whoami', what: 'your handle, title, rep and wallet.', examples: ['whoami'] },
  rep: { usage: 'rep', what: 'same as whoami.', examples: ['rep'] },
  achievements: { usage: 'achievements', what: 'what you have unlocked.', examples: ['achievements'] },
  clear: { usage: 'clear', what: 'clear the terminal.', examples: ['clear'] },
  retry: { usage: 'retry', what: 'after you got burned: new relay, the contract goes back on the board.', examples: ['retry'] },
  reset: { usage: 'reset', what: 'new identity: wipes your save and starts the whole game over.', examples: ['reset'] },
  tutorial: { usage: 'tutorial [off|on]', what: 'turn ghost\'s first-job walkthrough off or back on.', examples: ['tutorial off', 'tutorial on'] },
  help: { usage: 'help [command]', what: 'the command list, or details + examples for one command.', examples: ['help', 'help grep'] },
};
const ALIAS: Record<string, string> = { exit: 'disconnect', wipe: 'cleanup', case: 'evidence', notes: 'evidence', sharkfin: 'wireshark' };

export function helpFor(cmd: string): string | null {
  const key = cmd.trim().toLowerCase();
  const t = HELP[ALIAS[key] ?? key];
  if (!t) return null;
  return [`${t.usage}`, `  ${t.what}`, '  examples:', ...t.examples.map((e) => `    ${e}`)].join('\n');
}

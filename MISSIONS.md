# Missions design (story game)

Every mission is a fictional story job solved with **technical CTF-style puzzles** (TryHackMe/picoCTF level) run on in-memory game data with a fake shell toolkit. Targets are cartoon villains or harmless pranks. Every debrief ends with a short real-world lesson for defenders.

| # | Contract | Client | Technical puzzle (CTF style, fake in-memory data) | Debrief lesson |
|---|----------|--------|-----------------|----------------|
| 1 | Neon Gym TVs (done) | leglday_larry | scan, open share, read creds in notes, trace meter, on-site sticky note | default passwords, guest network isolation, logging |
| 2 | Pirate Radio: get the song on KZAP 99.1 at midnight | dj_static | read scan output (ports, services, fictional versions) to pick the right box; `base64 -d` / hex-decode a config to get the stream key | change management, secrets in config files |
| 3 | Arcade Kingpin: Pixel Palace owner fakes high scores | coin_op_carla | log forensics with `grep`, `sort`, `uniq -c`, `awk`-lite on score logs; a `SELECT` on the fake scores DB to find impossible rows (posted while closed, inhuman combos) | audit logs, data integrity, tamper evidence |
| 4 | Festival Lights: make the rig spell a message on the drop | glowstick_gang | find default creds in a fake device manual (`strings`, `find`); read a fake packet capture of a cleartext console protocol to pull the password | default creds on OT/stage gear, cleartext protocols |
| 5 | MoonDaddy Scam: fake crypto giveaway on the forum | the_undercity_mods | OSINT pivots across fake profiles; identify a hash type; build a wordlist from clues and run the game-side cracker | phishing red flags, password reuse, hash strength |
| 6 | Parking Garage: car locked in, gate closes at 2am | late_night_lena | on-site 3D: piece together the keypad code from clues; avoid the guard's flashlight | physical security |
| 7 | Rival's Hideout: "r" | ??? | cipher chain (XOR, Vigenere); permissions puzzle on a fake filesystem (`ls -la`, sudo-style rules) to reach his notes | least privilege, defense in depth |
| 8 | Finale: The Agency | the client who set you up | multi-stage heist reusing every tool under one long trace meter | incident response |

## Fake-shell toolkit (engine, in-memory files only)
`grep`, `sort`, `uniq -c`, `head`/`tail`, `wc`, `base64 -d`, `xxd`/hex decode, `strings`, `file`, `hashid` (identify hash type), `crack <hash> <wordlist>` (game-side, against in-memory wordlists), `find`, `ls -la` with permissions, `sql "<SELECT ...>"` (SQL-lite on fake tables), `pcap read` (fake capture viewer), pipes `|`.

## Realistic tool look (simulated)
- `nmap`-style scanner: output formatted like the real tool (PORT / STATE / SERVICE / VERSION, host up lines, `-sV`/`-p` flags, timing), run against fictional in-game hosts only.
- Wireshark-style packet viewer window: a packet list (No., Time, Source, Destination, Protocol, Info), a detail pane and a hex pane, display filters like `http`, `tcp.port == 23`, plus "follow stream". It reads fake captures stored in game data.
- Mostly driven through ghost: "scan the box" makes ghost run the scanner, and "check the capture for creds" makes ghost open the viewer, apply a filter and point out the line. The player can run them by hand too.

## Ghost (AI-first)
The player prompts ghost in plain words. Ghost runs the real toolkit commands, shows the exact command it ran, and explains it. Sometimes it uses the wrong flag or misreads the output, so the player has to verify. Some jobs take ghost offline, and the player types it all by hand.

## Guardrails
Targets are fictional villains or pranks only. No private homes, cameras or locks, and no grade or money fraud. Use story bugs instead of real CVE steps. Every debrief keeps its defensive lesson.

## Endings (finale choice)
- **Expose**: publish the evidence that the client set you up. Your rep maxes out, and the board calls you a legend.
- **Go dark**: wipe everything and disappear. The quiet ending shows your empty room.
- **Flip**: take the agency's offer to work defense. A new-game+ hook where you defend the gym against a new kid.

## Rules
- Each mission is its own mini-game window (or a 3D on-site scene) launched from the contract. The terminal and ghost stay useful: ghost gives hints and sometimes gets it wrong.
- Every mission has a trace or suspicion pressure, a payout, rep, and a debrief case file.
- Missions unlock in order by rep. Side gigs and the shop fill the gaps.

## AI-era cyber (what matters now)
Jobs and tools should reflect how cyber works today, with AI on both sides:
- **Prompt injection mission**: a villain company's AI support bot guards a discount/admin function. The player crafts inputs that get the bot to ignore its instructions (classic OWASP LLM01), all against an in-game simulated bot. The lesson covers input/output filtering and least privilege for AI agents.
- **Leaked secrets**: an API key committed to a fake public code repo history (`git log -p` style viewer). The lesson covers secret scanning and key rotation.
- **Cloud misconfig**: an open storage bucket listing on a fictional cloud. The lesson covers bucket policies and least privilege.
- **MFA fatigue / deepfake voice awareness**: a story beat where the player is the target (the rival tries it on you). You spot the signs. The lesson covers number-matching MFA and verifying callers.
- **AI-assisted triage**: ghost summarizes huge logs or captures, and the player must verify (ghost can hallucinate).

## Real AI ghost (optional)
- Ghost can run on a real LLM: DeepSeek's OpenAI-compatible API (`deepseek-chat`), with the key in a local gitignored `.env` (`DEEPSEEK_API_KEY`) and called through the Vite dev server proxy so the key never reaches the browser.
- System prompt: ghost's persona plus the current game state (job, discovered hosts, files seen) plus the allowed toolkit commands. The model replies with an explanation plus a list of commands. The engine only executes commands from the in-game toolkit against in-memory data, and anything else is rejected.
- If there's no key or an error, it falls back to the simulated ghost. A settings toggle switches between simulated and real AI. Add a token/cost counter so Sam sees usage.

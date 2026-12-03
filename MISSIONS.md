# Missions design (story game)

Every mission is a fictional story job solved with **technical CTF-style puzzles** (TryHackMe/picoCTF level) run on in-memory game data with a fake shell toolkit. Targets are cartoon villains or harmless pranks. Every debrief ends with a short real-world lesson for defenders.

## Mission style: real-semantics hacking (2026-12-03)
Commands speak to simulated services the way the real tools do, and every mission is an actual chain: recon -> foothold -> exploit -> privilege escalation -> objective -> cleanup. HTTP apps have real routes, status codes, auth and SQLi; SSH has password prompts and accounts; `nmap`, `hydra`, `gobuster`, `sqlmap`, `curl`, `sudo`, SUID and `searchsploit`/`exploit` compute from host state. Each login host hides a `/root/flag.txt` the player must exfiltrate. Infrastructure is still fictional and in-memory: no Docker, no real network.

## Mission style: investigations (2026-11-15 night redesign)
After the gym job, missions are **investigations**. The client is the owner or the victim of a system, and the player digs through evidence with the real toolkit (grep, sort, uniq, sql, pcap, hashid, base64), with ghost as the AI copilot doing triage. This is how AI really gets used in security work (SOC triage, forensics, threat hunting). The underground vibe stays: the board, XMR payouts, the rival watching, and trace = the culprit noticing you digging.

| # | Contract | Client | Investigation | Lesson |
|---|----------|--------|---------------|--------|
| 1 | Neon Gym TVs (done) | leglday_larry | (original job, unchanged) | default passwords, guest isolation, logging |
| 2 | Arcade Kingpin (built) | coin_op_carla (owner) | score-log analysis, `gobuster` the admin API, SQLi the scores endpoint, decode the Basic token from `/debug`, root via sudo | audit logs, data integrity, Basic auth |
| 3 | MoonDaddy (built) | the_undercity_mods | OSINT on the public forum, base64 bio, panel login + SQLi'd user search, hash match, wallet trace, root on the panel box | phishing red flags, password reuse |
| 4 | Dead Air (built) | dj_static (station) | `pcap read`/`follow` to the rogue SOURCE, decode the hex config backup, auth-log attribution, then prove it by POSTing to the live stream with the leaked key, root via exploit | secrets in configs, change control |
| 5 | Festival Glitch: the light rig glitches before the drop (built) | glowstick_gang (crew) | `gobuster` the rig panel, default admin/admin, push the DROP scene, confirm on the DMX bridge, root via default ssh, grab the flag | default creds on stage/OT gear |
| 6 | Parking Garage (on-site 3D, built) | late_night_lena | deduce the keypad code from clues and avoid the guard's flashlight | physical security |
| 7 | Who Set You Up (finale, built) | you | your own case: relay key, capture, hash and payment trail, then re-run the bus-screen upload yourself with the cracked creds, root the replica. Endings: Expose / Go dark / Flip | incident response |

Parked for later: break-in style jobs and the prompt-injection job.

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
- Missions unlock in story order (each main job waits for the one before it) plus a rep gate. Side gigs and the shop fill the gaps. Reloading mid-contract resumes it (save keeps the job snapshot).

## AI-era cyber (what matters now)
Jobs and tools should reflect how cyber works today, with AI on both sides:
- **Prompt injection mission**: a villain company's AI support bot guards a discount/admin function. The player crafts inputs that get the bot to ignore its instructions (classic OWASP LLM01), all against an in-game simulated bot. The lesson covers input/output filtering and least privilege for AI agents.
- **Leaked secrets**: an API key committed to a fake public code repo history (`git log -p` style viewer). The lesson covers secret scanning and key rotation.
- **Cloud misconfig**: an open storage bucket listing on a fictional cloud. The lesson covers bucket policies and least privilege.
- **MFA fatigue / deepfake voice awareness**: a story beat where the player is the target (the rival tries it on you). You spot the signs. The lesson covers number-matching MFA and verifying callers.
- **AI-assisted triage**: ghost summarizes huge logs or captures, and the player must verify (ghost can hallucinate).

## Real AI ghost (optional)
- Ghost can run on a real LLM through OpenRouter (`OPENROUTER_MODEL`, default `deepseek/deepseek-chat`), with the key in a local gitignored `.env` (`OPENROUTER_API_KEY`, see `.env.example`) and called through the Vite dev server middleware `/api/ghost` so the key never reaches the browser. Caps: max_tokens 400, 30 requests per page session, no retries. Built (2026-11-15).
- System prompt: ghost's persona plus the current game state (job, discovered hosts, files seen) plus the allowed toolkit commands. The model replies with an explanation plus a list of commands. The engine only executes commands from the in-game toolkit against in-memory data, and anything else is rejected.
- If there's no key or an error, it falls back to the simulated ghost. A settings toggle switches between simulated and real AI. Add a token/cost counter so Sam sees usage.

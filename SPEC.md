# Hacker Game (working title) - SPEC

A single-player browser puzzle game in the "hacker fiction" genre (think Hacknet, Uplink, Mr. Robot). It is a story game: every network, machine, file and person is made up and lives in in-memory game data. The game never makes network requests to anything outside itself and contains no real attack code. Game commands are puzzle verbs that act on fictional story data.

## Vibe
- Moody techno-thriller look: dark terminal, green/red glow, Linux-style fake desktop, lo-fi music.
- Story setting: you're a freelance hacker character in a fictional city, taking jobs from mysterious clients on an in-game message board. You get paid in fictional in-game currency.
- Tension: an in-game "trace" meter, a fictional agency closing in, a rival character who taunts you, creepy story beats (your in-game webcam light flickers, strange files appear on your in-game desktop).

## Core loop (career sim)
- In-game job board -> pick a contract -> solve the target's puzzle -> get paid -> buy upgrades -> harder contracts.
- Trace meter fills while you're "connected" to a target. Finish and tidy up before it fills, or the run fails.
- Story arc: one of your clients is setting you up.

## AI sidekick ("the model")
- The player has an in-game AI sidekick in a chat window. The player types plain requests and the sidekick runs in-game puzzle commands for them.
- The puzzle skill is choosing the right in-game tool at the right moment and phrasing requests well. Vague requests waste time and raise the trace meter.
- The sidekick is a character: it can be wrong, pick the wrong tool, or make up a fake answer, so the player has to double-check it.
- The player can also type the in-game commands directly in the fake terminal (`scan`, `connect`, `ls`, `cat`, `crack`, `cleanup`, etc.). These are game verbs that read/change the fictional game state only.
- Later: sidekick upgrades, rival characters with their own sidekicks, smarter in-game defenders.
- v1: the sidekick is simulated in-game (keyword/intent matching + scripted replies). No external AI API calls.

## Learning layer (high level, like a museum placard, not a tutorial for real attacks)
- After each in-game action the sidekick gives a one-line plain-English note on the real-world concept it's loosely based on (e.g. "weak default passwords are a common problem; this is why admins change them").
- Debrief screen after each job: what you did, what raised the trace, and a short defensive takeaway (how a real admin would have stopped you). Ties to Security+ style topics: weak passwords, unpatched devices, logging, phishing awareness.
- Some story jobs knock the sidekick offline, so the player solves the puzzle with terminal commands alone.
- New in-game tools unlock after the player shows they understand the concept (short in-game quiz or puzzle).

## Contract ideas (all fictional places and characters)
- Neon Gym's guest network (first job; payoff: change the gym's in-game TV screens to a funny message).
- A smart-home story job, a school records puzzle, a rival hacker's hideout, a city traffic-light chase sequence, and an agency trap job late in the story. Plus a moral-choice story job where you can turn the client down.

## Setup / tech
- Browser, Vite + TypeScript. Mostly 2D fake desktop: terminal, sidekick chat, network map, files, fake in-game web pages, job board, trace meter.
- Every window can pop out to its own monitor (Sam has 2-3 monitors): window.open + BroadcastChannel sync.
- 3D only for the hub: your character's room/desk (three.js) that changes as you progress.

## MVP / first milestone
- Fake desktop with terminal + sidekick chat + job board + trace meter, pop-out windows working.
- One full playable job end to end: Neon Gym's guest network, including payout and debrief.

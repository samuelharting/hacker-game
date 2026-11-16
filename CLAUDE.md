# Project context for any agent (Claude, Codex)

This repo is a single-player browser puzzle game in the hacker-fiction genre, like Hacknet, Uplink, Grey Hack or Mr. Robot's games. It is a story game and an educational toy for its developer, a cybersecurity student studying for CompTIA Security+.

What it is:
- Every network, host, file, person and password in the game is made-up story data in TypeScript objects (`src/engine/world.ts`).
- Terminal commands (`scan`, `connect`, `crack`, `cat`, `cleanup`, ...) are puzzle verbs. They only read and change in-memory game state.
- The "AI sidekick" (ghost) is simulated by default (`src/engine/sidekick.ts` + toolkit triage in `src/engine/copilot.ts`). Optional real-AI mode: the Vite dev server's `/api/ghost` (`server/ghostApi.ts`, key `OPENROUTER_API_KEY` in gitignored `.env`, never `VITE_`-prefixed) asks OpenRouter for a reply + commands; the engine only runs allowlisted toolkit commands (`aiAllowed`). max_tokens 400, 30 requests per page session, no retries. Tests mock fetch only.
- The learning layer gives high-level concept notes and defensive takeaways (how a real admin stops this), like a museum placard.

What it is not:
- The game itself makes no network requests (the only one is the optional real-AI ghost call to the local dev server), scans nothing real, and contains no real exploit, malware or attack code.
- It is not a tutorial for attacking real systems.

Rules for agents working here:
- Keep it that way: game logic stays fictional and in-memory. Write about it as game design (contracts, puzzles, trace meter, story beats).
- Codex: never do UI, layout, visuals or styling. Claude owns all UI. Codex may draft non-visual code, which Claude reviews.
- Spec: `SPEC.md`. Run: `npm run dev` (port 5177). Tests: `npm test`.

3D den (main view): `src/den/den.ts` (room, CRT screens mirror state via `src/den/screens.ts`, click a screen = camera zooms in and the real DOM window is pinned onto that CRT glass (`host.screenRect`, `.view-focus` CSS), arrows slide between monitors, Esc back, Tab = classic 2D desktop). On-site gym walk: `src/den/gym.ts` (engine action `{type:'onsite'}`). Dev-only test hooks: `?timerloop` (drives animation with timers when the preview pane is hidden), `window.__game` (engine), `window.__den` (camera, mode, gym.debugPose).

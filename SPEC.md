# Hacker Game (working title) - SPEC

Solo browser game for Sam. All targets are fictional and simulated in-game. Nothing touches real networks.

## Vibe
- Dark web / Kali Linux feel. Underground, scary, illegal mood. Not "corporate cyber training".
- 3am on a beat-up laptop. Anonymous clients on a sketchy forum. Paid in crypto. Feds' trace getting closer.
- Paranoia: webcam light flicker, files you didn't make, a rival hacker messaging "i see you".

## Core loop (career sim)
- Contract board on a dark forum -> take job -> hack target -> get paid -> buy tools/rig -> harder jobs.
- Trace meter fills while inside a target. Wipe logs and get out, or get traced.
- Story: one client is setting you up.

## AI-first hacker
- You have your own "cyber model" AI in a chat window. You prompt it ("scan this network and find a way in") and it runs tools.
- Skill = knowing which tool to use when, and prompting well. Bad prompts waste time and raise trace.
- Model can hallucinate, run the wrong exploit, or get flagged. You must check its work.
- You can always type commands yourself in a real-feeling terminal (scan, connect, crack, ls, cat, rm logs, scripts, chained exploits).
- Later: upgrade/jailbreak your model, rival hackers' AIs, AI defenders on big targets.
- v1: the model is simulated in-game (intent parsing + scripted responses). No paid API calls unless Sam OKs it.

## Learning built in
- Model explains what it ran and why (mentor).
- Some jobs knock the AI offline: do it by hand.
- Tools unlock only after you show you understand them.
- Debrief after every job: what worked, what got you caught.
- Skill tree maps to real topics: recon, web attacks, passwords, priv-esc, covering tracks (Security+ adjacent).

## Job variety (examples)
Gym Wi-Fi (fave: then mess with the TVs / pull member list), ex's Instagram via old leaks, smart home takeover, school grades DB, crypto exchange drain, traffic lights for a getaway, hospital ransomware (moral choice), hack back the rival, fed honeypot trap.

## Setup / tech
- Browser. Mostly 2D fake hacker OS: terminal, AI chat, network map, files, fake web browser, dark forum, trace meter.
- Every window can pop out to its own monitor (Sam has 2-3 monitors): window.open + BroadcastChannel sync.
- 3D only for the hub: your dark room/desk (three.js) that changes as you get richer/more paranoid.
- Vite + TypeScript.

## MVP / first milestone
- Fake OS shell with terminal + AI chat + forum + trace meter, pop-out windows working.
- One full playable job end to end: Gym Wi-Fi, including payout and debrief.

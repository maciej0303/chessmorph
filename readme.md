# ChessMorph

![ChessMorph](screenshot.png)

A daily chess puzzle for Reddit. Every day a new post appears with one board, a handful of enemy pieces, and one question: **can you capture them all in the fewest moves?**

Built for Reddit's Game of the Day hackathon with Devvit Web and a game made in Godot 4.7.

## How to play

1. Open today's ChessMorph post and tap **Play todays puzzle**.
2. You control one white piece. Move it exactly like in chess: capturing a piece, transforms you into that piece
3. Capture every enemy piece to solve the puzzle.
4. Undo as often as you like. Only your final move list counts.
5. Submit to see your move count, your rank, and how everyone else did.

Your score is your **move count**: fewer is better.

## Features

- **New puzzle every day**, posted automatically by a Devvit scheduler at midnight UTC (one post per day, guarded against duplicates).
- **Server-validated solutions.** The game only sends your move list. The server replays it on its own copy of the board, checks every move is legal, and confirms the puzzle is solved. Client-side win claims are never trusted.
- **Community distribution.** After you solve a puzzle you see a histogram of everyone's best move counts, with your own result highlighted, so you can see how you compare with the community.
- **Reddit identity.** Results are tied to your Reddit account automatically.

## How it works

| Part | Technology |
| --- | --- |
| Gameplay, rendering, input | Godot 4.7 (single-threaded web export) |
| Hosting inside Reddit | Devvit Web interactive post |
| Daily posts | Devvit Scheduler |
| Solution validation | TypeScript replay validator on the Devvit server |
| Storage | Devvit Redis (per-level best moves, move-count histogram) |

The Godot game talks to the Devvit server through a small set of endpoints (`api/init`, `api/submit`, `api/leaderboard`, `api/archive`). Reddit identity is attached by the platform.

## What was built during the hackathon

The Godot puzzle game was created for this hackathon and during the submission period it was ported to Devvit Web, with the following: the daily scheduler and post creation, daily level assignment, the server-side solution validator, Redis storage for scores, the move-count histogram, streaks, the archive, and the results UI.

## Development

```
npm install
npm run build
devvit playtest <your_subreddit>
```

The server lives in `src/server`. The Godot web export lives in `public/godot`.
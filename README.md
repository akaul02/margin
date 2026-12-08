# Margin

A board for sorting interview quotes with collaborators. Highlight a participant’s words to make a sticky note. Every sticky links back to the interview, even after you move it. You decide what belongs together. Margin uses no AI to code interviews.

[Open Margin](https://ceal-margin.vercel.app) and choose **Try a practice interview** to file your first quote.

![Eight quotes from two fictional interviews. The selected quote about the evening bus opens its interview below the board.](docs/images/board.png)

[Try the interactive board](https://akaul02.github.io/projects/4_margin/) · [Edit the figure in Figma](https://www.figma.com/design/t0EocCVwrmOmfO6rC8VTE4?node-id=2-2) · [SVG](docs/images/board.svg)

## Find a passage with your browser assistant

Remember a few words from an interview? The [Margin board skill](.agents/skills/margin-board/SKILL.md) can find the passage and open the exchange so you can check what prompted it. Open this repo in Codex and connect the browser where Margin is open. Try this in the practice interview:

> $margin-board What was the participant answering when they said “once an hour”? Show me that part of the interview.

You can also ask it to move a particular quote into a group you name. Your assistant can see interview text in the tab, so use it with study data only if your protocol permits that.

## Run it locally

With Node.js 22.13 or newer:

```sh
git clone https://github.com/akaul02/margin.git
cd margin
npm ci
npm run dev -- --open
```

| Where you work | Where your interviews live |
| --- | --- |
| Public demo | In this browser. Use **Save backup** before clearing site data. |
| Local app | In a SQLite file on your computer. Send a backup for someone to open as an independent copy. |
| [Team-hosted workspace](docs/HOSTING.md) | Projects start in your browser. Choose **Work together** to share a board through your team’s Supabase database and invite collaborators. |

[Local storage and backups](docs/SAVING.md) · [Hosting and sign-in](docs/HOSTING.md)

## Development

Run `npm run build` before `npm test`. The launcher tests use the production build. With Chrome installed, `npm run test:browser` exercises the workspace and `npm run test:hosted:browser` covers team sharing.

| Changing | Start here |
| --- | --- |
| Quotes and their sources | [Project model](src/model.ts). Groups hold quote IDs. Each quote holds its transcript offsets. |
| Board interactions | [Sticky-note wall](src/Board.tsx), [quote notes](src/dialogs/QuoteNotesDialog.tsx), [sharing dialogs](src/dialogs/BoardSharingDialogs.tsx) |
| Saving and sync | [Workspace session](src/useWorkspaceSession.ts), [storage](src/storage.ts), [shared publisher](src/sharedPublisher.ts), [edit operations](shared/operations.mjs) |

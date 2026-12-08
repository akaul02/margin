# Margin

Margin is a shared board for sorting interview quotes. Highlight a participant’s words to make a sticky note. Move it between groups with your collaborators, then open it to read what the participant said before or after. Margin uses no AI to code interviews.

[Open the demo](https://ceal-margin.vercel.app) and choose **Try a practice interview** to file your first quote. For your own study, you can [run Margin on your computer](#run-it-locally) or [host a shared workspace](docs/HOSTING.md).

![The quote “The bus only comes once an hour in the evening” on the board and in the participant’s answer about visiting the library](docs/images/board.png)

In this fictional interview, the evening bus explains why the participant kept checking the time. [Edit the figure in Figma](https://www.figma.com/design/t0EocCVwrmOmfO6rC8VTE4?node-id=2-2) or [download the SVG](docs/images/board.svg).

## Working with an interview

Import a plain-text transcript and confirm who is speaking. In **Transcripts**, highlight part of a participant’s answer and choose a group. Use **Ungrouped** when you want to decide later. Interviewer questions stay in view for context.

On the **Board**, move a card as your reading changes. Open **Source & notes** to see what came before or after the quote, or to leave a signed note for a collaborator. You can also leave a sticky note in a group, write a memo across groups, or keep a codebook in **Codes**. **Export → Board CSV** downloads one row per quote with its group, speaker and interview. **Detailed board export** includes the IDs and character offsets for matching quotes back to source files.

## Use your own browser assistant

The optional [Margin board skill](.agents/skills/margin-board/SKILL.md) shows a browser assistant how to use these controls. In Codex, open this checkout and connect a browser tool that can see the Margin tab. Try either request with the fictional interview:

- `$margin-board Show me how to select a passage in the practice interview. Leave the board as it is.`
- `$margin-board File “The bus only comes once an hour in the evening.” under Ungrouped and take me back to that sentence in the interview.`

Other assistants that support Agent Skills can load the [margin-board folder](.agents/skills/margin-board). The assistant runs separately from Margin and may receive text visible in the browser. Use it with study data only if your protocol permits that assistant to process it.

## Run it locally

Install Node.js 22.13 or newer, then run:

```sh
git clone https://github.com/akaul02/margin.git
cd margin
npm ci
npm run dev -- --open
```

This opens Margin at http://127.0.0.1:5173 with access to the local data file. Keep the terminal running while you work. To reopen Margin, run `npm run open` in a second terminal in the same folder with the same storage settings. Press Ctrl+C in the first terminal when you’re done.

For a production build, run `npm run build`, then `npm run preview -- --open`. This serves Margin on http://127.0.0.1:4178. To reopen that server, use `npm run open -- --preview` in a second terminal. If you set `MARGIN_PORT`, use that same value when reopening.

## Storage and sharing

| Where you work | Where the project goes | How to collaborate |
| --- | --- | --- |
| [Public demo](https://ceal-margin.vercel.app) | This browser's storage. Clearing site data removes the project. | Download a backup to give someone an independent copy. |
| Your computer | A local SQLite file by default. | Two browsers on the same computer can join a local session. For separate computers, send a backup or use a hosted board. |
| Your team's hosted site | Projects stay in the signed-in browser until you choose **Work together** and **Share this project**. Shared boards live in your team's Supabase database. | Your team sets up the deployment and accounts. Add collaborators to the individual project under **People**. |

The [GitHub Pages demo](https://akaul02.github.io/margin/) runs the browser version from this repository. Each demo address has its own browser storage. To move a project between them, export a backup and open it at the other address.

Choose the setup your study protocol allows. Copies exchanged as files do not sync. [Hosting instructions](docs/HOSTING.md) cover Supabase and Vercel.

Projects save automatically. The status above the board shows when a save completes. **Save backup** downloads a project copy. Unfinished notes are kept separately in this browser’s **Draft recovery**. [Saving and recovery](docs/SAVING.md)

The default data folder is `~/Library/Application Support/Margin` on macOS, `~/.local/share/margin` on Linux and `%APPDATA%\Margin` on Windows. Set `MARGIN_DATA_DIR` to choose another folder, or `MARGIN_STORAGE=browser` to use browser storage. The file is unencrypted, so use disk encryption when your protocol requires it. Clearing browser data leaves the SQLite file intact. When a browser first connects to that file, Margin copies any existing browser projects into it.

## Development

```sh
npm run build
npm test
```

The build type-checks the app and produces the files used by the preview-server tests. The [Playwright tests](tests/browser) run against temporary workspaces and require Google Chrome. Use `npm run test:browser` for the local server or `MARGIN_TEST_PRODUCTION=1 npm run test:browser` after a production build. `npm run test:hosted:browser` exercises team sharing with simulated sign-in.

| If you’re changing… | Start here |
| --- | --- |
| How quotes refer to interviews | The [project model](src/model.ts) stores each quote’s transcript and character offsets. Groups hold quote IDs, so moving a card preserves its source. |
| What happens on the board | The [board](src/Board.tsx) handles card movement. [Source and notes](src/dialogs/QuoteNotesDialog.tsx) and [sharing dialogs](src/dialogs/BoardSharingDialogs.tsx) live separately. |
| How an edit is saved or retried | The [workspace session](src/useWorkspaceSession.ts) saves locally through the [storage adapter](src/storage.ts). The [publisher](src/sharedPublisher.ts) sends pending edits and reconciles acknowledgements. Browser and server use the same [edit operations](shared/operations.mjs). |

Related open-source tools: [Taguette](https://www.taguette.org/) and [QualCoder](https://qualcoder.wordpress.com/).

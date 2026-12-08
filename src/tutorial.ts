import { useEffect, useRef } from 'react';
import { driver, type Driver } from 'driver.js';
import 'driver.js/dist/driver.css';

const steps = [
  ['[data-nav="read"]', 'Open the interview', 'Start with what the participant said about visiting the library.', 'Open transcripts'],
  ['.turn.participant', 'Choose a passage', 'Drag across the words you want to keep, or use the first sentence.', 'Select first sentence'],
  ['.file-list', 'File the quote', 'Put the selected words in Ungrouped. You can decide where they belong later.', 'Add to Ungrouped'],
  ['[data-nav="board"]', 'Find your sticky note', 'Open the board to see the passage you just saved.', 'Open board'],
  ['[data-tour="new-group"]', 'Name a group', 'Give the quote a place on the wall. You can change the name later.', 'New group'],
  ['.board-wall', 'Move your quote', 'Drag the sticky note into your group, or choose its destination with Move quote.', 'Move quote'],
  ['.sticky-card', 'Return to the interview', 'Source & notes on the sticky opens the original passage.', 'Finish'],
] as const;

type Tutorial = {
  view: string;
  selected: boolean;
  filed: boolean;
  groups: number;
  quoteId: string;
  grouped: boolean;
  openInterview: () => void;
  selectSentence: () => void;
  file: () => void;
  openBoard: () => void;
  newGroup: () => void;
  end: () => void;
};

export function useTutorial(active: boolean, current: Tutorial) {
  const latest = useRef(current);
  latest.current = current;
  const tour = useRef<Driver | null>(null);
  const initialGroups = useRef(0);
  useEffect(() => {
    if (!active) return;
    initialGroups.current = latest.current.groups;
    const card = () => document.querySelector<HTMLElement>(`[data-quote-id="${CSS.escape(latest.current.quoteId)}"]`);
    const drv = driver({
      animate: false,
      showProgress: true,
      progressText: '{{current}} of {{total}}',
      allowKeyboardControl: false,
      overlayClickBehavior: 'none',
      closeBtnLabel: 'Skip tutorial',
      stagePadding: 5,
      overlayOpacity: 0.28,
      popoverClass: 'margin-coach',
      showButtons: ['next', 'close'],
      steps: steps.map(([selector, title, description, label], index) => ({
        element: index === 6 ? () => card() ?? document.querySelector('.board-wall') ?? document.body : selector,
        popover: { title, description, nextBtnText: label, doneBtnText: label },
      })),
      onPopoverRender: (popover, { index }) => {
        const seal = document.createElement('span');
        seal.className = 'tour-seal seal-art';
        seal.setAttribute('aria-hidden', 'true');
        popover.title.prepend(seal);
        popover.closeButton.setAttribute('aria-label', 'Skip tutorial');
        if (index === 5) {
          const motion = document.createElement('span');
          motion.className = 'tour-drag';
          motion.setAttribute('aria-hidden', 'true');
          const note = document.createElement('span');
          note.className = 'tour-drag-note';
          motion.append(note);
          popover.description.append(motion);
        }
      },
      onNextClick: (_el, _step, { index }) => {
        const s = latest.current;
        switch (index) {
          case 0:
            s.openInterview();
            break;
          case 1:
            s.selectSentence();
            break;
          case 2:
            s.file();
            break;
          case 3:
            s.openBoard();
            break;
          case 4:
            s.newGroup();
            break;
          case 5:
            card()?.querySelector<HTMLButtonElement>('button[aria-label^="Move card"]')?.click();
            break;
          default:
            s.end();
        }
      },
      onDestroyStarted: () => latest.current.end(),
    });
    tour.current = drv;
    drv.drive();
    return () => {
      tour.current = null;
      drv.destroy();
    };
  }, [active]);

  // Advance after the real action succeeds, whether it came from the guide or the workspace.
  useEffect(() => {
    const drv = tour.current;
    if (!active || !drv) return;
    const i = drv.getActiveIndex();
    if (
      (i === 0 && current.view === 'read') ||
      (i === 1 && current.selected) ||
      (i === 2 && current.filed) ||
      (i === 3 && current.view === 'board') ||
      (i === 4 && current.groups > initialGroups.current) ||
      (i === 5 && current.grouped)
    )
      drv.moveNext();
  });
}

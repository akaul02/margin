import { useEffect, useRef } from 'react';
import { driver, type Driver } from 'driver.js';
import 'driver.js/dist/driver.css';

const steps = [
  ['[data-nav="read"]', 'Open the interview', 'Read about a visit to the library.', 'Open transcripts'],
  ['.turn.participant', 'Choose a passage', 'Drag across a sentence, or use the button below.', 'Select first sentence'],
  ['.file-list', 'File the quote', 'Keep the passage in Ungrouped for now.', 'Add to Ungrouped'],
  ['[data-nav="board"]', 'Find your sticky note', 'Open the board to see the passage you just saved.', 'Open board'],
  ['[data-tour="new-group"]', 'Name a group', 'What would you call this group?', 'New group'],
  ['.board-wall', 'Move your quote', 'Drag the sticky into your group, or use Move quote.', 'Move quote'],
  ['.sticky-card', 'Return to the interview', 'Source & notes on the sticky opens the original passage.', 'Finish'],
] as const;

// Animate the artwork itself between two viewport positions. The title keeps its space
// throughout so the instructions and controls remain still and clickable.
function hopToStep(seal: HTMLElement, from: DOMRect | undefined) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const to = seal.getBoundingClientRect();
  const insetX = Math.max(0, document.documentElement.clientWidth - to.width);
  const insetY = Math.max(0, window.innerHeight - to.height);
  const x = Math.min(insetX, Math.max(0, from?.left ?? to.left)) - to.left;
  const y = Math.min(insetY, Math.max(0, from?.top ?? to.top)) - to.top;
  const middleY = Math.max(-to.top, y / 2 - 36);
  seal.animate(
    [
      { transform: `translate(${x}px, ${y}px)` },
      { transform: `translate(${x / 2}px, ${middleY}px)`, offset: 0.46 },
      { transform: 'translate(0, 0) scale(1.06, .94)', offset: 0.88 },
      { transform: 'none' },
    ],
    { duration: 660, easing: 'ease-in-out', id: 'margin-seal-hop' },
  );
}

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
    let anchor: HTMLElement | null = null;
    let origin = document.querySelector('.brand-seal')?.getBoundingClientRect();
    let arrival = 0;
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
      onDeselected: () => {
        if (anchor?.isConnected) origin = anchor.getBoundingClientRect();
        cancelAnimationFrame(arrival);
      },
      onPopoverRender: (popover, { index }) => {
        const seal = document.createElement('span');
        seal.className = 'tour-seal seal-art';
        seal.setAttribute('aria-hidden', 'true');
        popover.title.prepend(seal);
        anchor = seal;
        // Driver positions its popover after this callback.
        arrival = requestAnimationFrame(() => {
          if (seal.isConnected) hopToStep(seal, origin);
        });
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
      cancelAnimationFrame(arrival);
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

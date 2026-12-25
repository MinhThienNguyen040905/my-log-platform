export const CARD_BUTTON = 'min-h-11 rounded-xl border-2 border-black px-3 font-space text-sm font-bold cursor-pointer disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black';
export const PLAIN_BUTTON = `${CARD_BUTTON} bg-white hover:bg-paper-warm`;
export const MAIN_BUTTON = `${CARD_BUTTON} bg-primary-container shadow-neo-sm`;

/** Inline question on a card; the harmless answer has the focus. */
export function Confirm({ question, yes, no, busy, onYes, onNo }: {
  question: string; yes: string; no: string; busy: boolean; onYes: () => void; onNo: () => void;
}) {
  return (
    <div className="mt-auto flex flex-col gap-2">
      <p className="text-sm">{question}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={PLAIN_BUTTON} disabled={busy} onClick={onYes}>{yes}</button>
        <button type="button" autoFocus className={MAIN_BUTTON} disabled={busy} onClick={onNo}>{no}</button>
      </div>
    </div>
  );
}

'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Maximize2, Minimize2, Volume2, VolumeX } from 'lucide-react';
import { usePlaySound } from '../../hooks/usePlaySound';
import { AngryLump } from './AngryLump';
import { BubbleField } from './BubbleField';

type Toy = 'BUBBLES' | 'LUMP';
/** The optional closing question. The answer only picks the next sentence; it is not kept or sent. */
type Closing = 'ASK' | 'CALMER' | 'NOT_YET' | null;

const TOYS: { id: Toy; label: string; hint: string }[] = [
  { id: 'BUBBLES', label: 'Bong bóng', hint: 'Nghỉ tay một chút. Chạm vào bong bóng, hoặc chỉ ngồi nhìn chúng trôi.' },
  { id: 'LUMP', label: 'Cục tức', hint: 'Đập, chọc hay ấn đều được. Tên bạn đặt không được lưu.' },
];
const MAX_NAME = 18;
const BUTTON = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border-2 border-black px-3 font-space text-sm font-bold cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black';
const PLAIN = `${BUTTON} bg-white hover:bg-lime-100`;
const MAIN = `${BUTTON} bg-primary-container shadow-neo-sm`;

function Card({ children, className }: { children: ReactNode; className: string }) {
  return (
    <div role="status" className={`absolute flex flex-col gap-2.5 rounded-2xl border-2 border-black bg-white p-3 text-sm ${className}`}>{children}</div>
  );
}

/** Chơi dịu (UC-34): two quiet toys. No score, no timer, no request, nothing saved. */
export function CalmPlay({ onBreathe, onBackToWriting }: { onBreathe: () => void; onBackToWriting: () => void }) {
  const nameId = useId();
  const shellRef = useRef<HTMLDialogElement>(null);
  const sizeRef = useRef<HTMLButtonElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const closingRef = useRef<HTMLDivElement>(null);
  const [toy, setToy] = useState<Toy>('BUBBLES');
  const [name, setName] = useState('');
  const [flat, setFlat] = useState(false);
  const [round, setRound] = useState(0);
  const [closing, setClosing] = useState<Closing>(null);
  const [full, setFull] = useState(false);
  const sound = usePlaySound();

  // The buttons of the previous step are gone, so keyboard users continue from the card.
  useEffect(() => { if (closing) closingRef.current?.focus(); }, [closing]);

  // The same element is inline or, as a modal <dialog>, on top of everything: the toy and the draft behind it stay as they are.
  const enlarge = () => {
    const shell = shellRef.current;
    if (!shell) return;
    shell.removeAttribute('open');
    shell.showModal();
    setFull(true);
    sizeRef.current?.focus();
  };
  /** Runs after the size button, or Escape, closed the modal. */
  const shrink = () => {
    shellRef.current?.setAttribute('open', '');
    setFull(false);
    sizeRef.current?.focus();
  };

  const choose = (next: Toy) => {
    if (next === toy) return;
    setToy(next);
    setFlat(false);
    setClosing(null);
  };
  const puffUp = () => {
    setFlat(false);
    setRound((value) => value + 1);
    // The new pillow is there after this render.
    requestAnimationFrame(() => stageRef.current?.querySelector('svg')?.focus());
  };
  const hideClosing = () => setClosing(null);

  return (
    <dialog ref={shellRef} open role={full ? 'dialog' : 'group'} aria-label="Chơi dịu" onClose={shrink}
      className={full
        ? 'fixed inset-0 m-0 flex h-dvh max-h-none w-screen max-w-none flex-col border-0 bg-paper-warm p-0 text-black'
        : 'static m-0 flex w-full max-w-none flex-1 flex-col border-0 bg-transparent p-0 text-black'}>
      <div role="group" aria-label="Chọn trò" className="mx-auto flex w-full max-w-xl gap-2 px-3 pt-3">
        {TOYS.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={toy === id} onClick={() => choose(id)}
            className={`${BUTTON} flex-1 ${toy === id ? 'bg-white' : 'border-transparent hover:bg-white/60'}`}>{label}</button>
        ))}
      </div>

      <div ref={stageRef} className="relative m-3 min-h-60 flex-1 overflow-hidden rounded-2xl border-2 border-black">
        {toy === 'BUBBLES'
          ? <BubbleField onTone={sound.play} onTouch={hideClosing} />
          : <AngryLump key={round} name={name} onTone={sound.play} onTouch={hideClosing} onFlat={() => setFlat(true)} />}
        <button ref={sizeRef} type="button" onClick={() => (full ? shellRef.current?.close() : enlarge())}
          aria-label={full ? 'Thu nhỏ' : 'Mở toàn màn hình'} className={`${BUTTON} absolute right-2 top-2 w-11 bg-white/80 px-0`}>
          {full ? <Minimize2 className="h-4 w-4" aria-hidden="true" /> : <Maximize2 className="h-4 w-4" aria-hidden="true" />}
        </button>
        {flat && !closing && (
          <Card className="left-2 right-15 top-2 max-w-md">
            <p><b>Nó xẹp rồi.</b> Tay bạn chắc cũng mỏi. Thở chậm một lát nhé?</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={MAIN} onClick={onBreathe}>Thở chậm</button>
              <button type="button" className={PLAIN} onClick={puffUp}>Phồng lại</button>
            </div>
          </Card>
        )}
        {closing && (
          <Card className="inset-x-2 bottom-2 mx-auto max-w-md">
            <div ref={closingRef} tabIndex={-1} className="font-bold outline-none">
              {closing === 'ASK' ? 'Bạn thấy dịu hơn chút nào chưa?'
                : closing === 'CALMER' ? 'Mừng cho bạn. Trang viết vẫn ở nguyên đó.'
                : 'Không sao cả. Bạn có thể thở chậm một lát, hoặc quay lại viết khi muốn.'}
            </div>
            <div className="flex flex-wrap gap-2">
              {closing === 'ASK' ? <>
                <button type="button" className={PLAIN} onClick={() => setClosing('CALMER')}>Có</button>
                <button type="button" className={PLAIN} onClick={() => setClosing('NOT_YET')}>Chưa</button>
                <button type="button" className={PLAIN} onClick={() => { hideClosing(); doneRef.current?.focus(); }}>Bỏ qua</button>
              </> : <>
                {closing === 'NOT_YET' && <button type="button" className={PLAIN} onClick={onBreathe}>Thở chậm</button>}
                <button type="button" className={PLAIN} onClick={onBackToWriting}>Quay lại viết</button>
              </>}
            </div>
          </Card>
        )}
      </div>

      <div className="mx-auto flex w-full max-w-xl flex-col gap-2.5 px-3 pb-3">
        {toy === 'LUMP' && (
          <label htmlFor={nameId} className="flex flex-col gap-1 text-sm font-bold">Đặt tên cho nó
            {/* Browser spell checkers may send text away; the name must stay on this page. */}
            <input id={nameId} value={name} maxLength={MAX_NAME} autoComplete="off" spellCheck={false} placeholder="Ví dụ: Deadline" onChange={(event) => setName(event.target.value)}
              className="h-11 rounded-xl border-2 border-black bg-white px-3 text-base font-normal" />
          </label>
        )}
        <p className="text-sm text-gray-700">{TOYS.find(({ id }) => id === toy)?.hint}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={sound.on} onClick={sound.toggle} className={PLAIN}>
            {sound.on ? <Volume2 className="h-4 w-4" aria-hidden="true" /> : <VolumeX className="h-4 w-4" aria-hidden="true" />}Âm thanh
          </button>
          <button ref={doneRef} type="button" className={PLAIN} onClick={() => setClosing('ASK')}>Xong</button>
        </div>
      </div>
    </dialog>
  );
}

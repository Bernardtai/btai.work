import { useState } from 'react';
import { Gem, Send } from 'lucide-react';
import { CLAY_AI_SEED, ClayUserAvatar, ClayWorkerAvatar } from './ClayAvatar';
import { ClayButton } from './ClayButton';
import { ClayPanel } from './ClayPanel';
import { clayMuted } from './clayStyles';

type DemoWorker = {
  id: string;
  name: string;
  role: string;
  status: 'waiting' | 'running' | 'done';
  credits: number;
};

const DEMO_WORKERS: DemoWorker[] = [
  { id: 'w1', name: 'Ms Look', role: 'Vision inspector', status: 'done', credits: 90 },
  { id: 'w2', name: 'Ms Frame', role: 'End-scene designer', status: 'running', credits: 120 },
  { id: 'w3', name: 'Ms Snow', role: 'Animator', status: 'waiting', credits: 260 },
  { id: 'w4', name: 'Mr Mux', role: 'Video processor', status: 'waiting', credits: 30 },
];

export function ClayAiChatDemo() {
  const [input, setInput] = useState('Winter portrait campaign — 5 second cinematic clip.');

  return (
    <ClayPanel className="flex flex-col">
      <div className="flex max-h-96 flex-col gap-3 overflow-y-auto p-4">
        <div className="flex gap-2">
          <ClayUserAvatar variant="chat" seed={CLAY_AI_SEED} alt="Studio AI" />
          <div className="max-w-[85%] rounded-clay-sm rounded-tl-sm border border-clay-line bg-clay-raised px-3 py-2">
            <p className="text-[0.62rem] font-bold text-clay-accent">Studio AI</p>
            <p className="text-xs text-clay-text">
              I can turn your portrait into a winter campaign clip. Pick a style and duration.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 pl-10">
          {['Cinematic', 'Playful', 'Editorial'].map((label) => (
            <button
              key={label}
              type="button"
              className="rounded-clay-pill border border-clay-accent/35 bg-clay-accent/12 px-3 py-1 text-[0.65rem] font-bold text-clay-text hover:border-clay-accent"
            >
              {label}
            </button>
          ))}
        </div>
        <div className="mt-2 rounded-clay-sm border border-clay-line bg-clay-soft p-3">
          <p className="text-[0.55rem] font-bold uppercase tracking-widest text-clay-muted">Crew plan</p>
          <ul className="mt-2 space-y-2">
            {DEMO_WORKERS.map((worker) => (
              <li
                key={worker.id}
                className="flex items-center gap-3 rounded-clay-sm border border-clay-line/80 bg-clay-surface p-2"
              >
                <ClayWorkerAvatar seed={worker.id} alt={worker.name} status={worker.status} size={40} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-clay-text">{worker.name} · {worker.role}</p>
                  <p className="text-[0.58rem] text-clay-muted">
                    <Gem className="mr-1 inline h-3 w-3" aria-hidden />
                    {worker.credits} Credits · {worker.status}
                  </p>
                </div>
              </li>
            ))}
          </ul>
          <ClayButton className="mt-3 w-full">Start the run</ClayButton>
        </div>
      </div>
      <div className="border-t border-clay-line p-3">
        <div className="flex gap-2 rounded-clay-sm border border-clay-line bg-clay-raised p-2">
          <textarea
            className="min-h-[2.5rem] flex-1 resize-none bg-transparent text-xs text-clay-text outline-none"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            rows={2}
          />
          <ClayButton className="shrink-0 px-3" aria-label="Send">
            <Send className="h-4 w-4" />
          </ClayButton>
        </div>
        <p className={clayMuted + ' mt-2 text-[0.62rem]'}>Chat → Choose → Crew → Start → Download</p>
      </div>
    </ClayPanel>
  );
}

'use client';

import React, { useRef, useState } from 'react';
import { Box, Plus, X } from 'lucide-react';
import { ContainerItem } from '@/types/container';

interface MinimalBoardProps {
  containers: ContainerItem[];
  hidden: ContainerItem[];
  editing: boolean;
  onReorder: (draggedName: string, targetName: string) => void;
  onRemove: (name: string) => void;
  onRestore: (name: string) => void;
}

export function MinimalBoard({
  containers,
  hidden,
  editing,
  onReorder,
  onRemove,
  onRestore,
}: MinimalBoardProps) {
  const [dragName, setDragName] = useState<string | null>(null);
  const [overName, setOverName] = useState<string | null>(null);
  const dragRef = useRef<{ name: string; x: number; y: number; active: boolean } | null>(null);
  const overRef = useRef<string | null>(null);

  const setOver = (name: string | null) => {
    overRef.current = name;
    setOverName(name);
  };

  const finishDrag = () => {
    const drag = dragRef.current;
    const target = overRef.current;
    if (drag?.active && target && target !== drag.name) {
      onReorder(drag.name, target);
    }
    dragRef.current = null;
    setDragName(null);
    setOver(null);
  };

  return (
    <div>
      {editing && (
        <p className="mb-4 text-xs text-cyan-300/90">
          Drag icons to rearrange them. Use the × to take a shortcut off the board. The container keeps running.
        </p>
      )}

      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10 gap-3 sm:gap-4">
        {containers.map((container) => {
          const running = container.state === 'running';
          const dragging = dragName === container.name;
          const dropTarget = overName === container.name && dragName !== container.name;

          const body = (
            <>
              <div
                className={`relative mx-auto w-16 h-16 sm:w-[4.5rem] sm:h-[4.5rem] rounded-2xl bg-slate-900/80 border flex items-center justify-center p-3 shadow-lg transition-transform ${
                  running ? 'border-white/10' : 'border-red-500/20'
                } ${dropTarget ? 'scale-105 border-cyan-400' : 'group-hover:scale-105'}`}
                style={{
                  boxShadow: running ? `0 8px 24px -12px ${container.accentColor}` : undefined,
                }}
              >
                <TileIcon container={container} dimmed={!running} />
                <span
                  className={`absolute bottom-1.5 right-1.5 h-2.5 w-2.5 rounded-full border-2 border-slate-950 ${
                    running ? 'bg-emerald-400' : 'bg-red-500'
                  }`}
                />
              </div>
              <span className="mt-2 block text-center text-[11px] sm:text-xs font-medium leading-tight text-slate-200 line-clamp-2">
                {container.name}
              </span>
            </>
          );

          return (
            <div
              key={container.name}
              data-tile={container.name}
              draggable={editing}
              className={`group relative rounded-2xl px-1.5 py-2 ${dragging ? 'opacity-40' : ''} ${
                dropTarget ? 'bg-cyan-500/10' : ''
              }`}
              onDragStart={(event) => {
                if (!editing) return;
                event.dataTransfer.setData('text/plain', container.name);
                event.dataTransfer.effectAllowed = 'move';
                setDragName(container.name);
              }}
              onDragOver={(event) => {
                if (!editing) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                if (overRef.current !== container.name) setOver(container.name);
              }}
              onDrop={(event) => {
                event.preventDefault();
                const from = event.dataTransfer.getData('text/plain');
                if (from && from !== container.name) onReorder(from, container.name);
                setDragName(null);
                setOver(null);
              }}
              onDragEnd={() => {
                setDragName(null);
                setOver(null);
              }}
              onPointerDown={(event) => {
                if (!editing || event.pointerType === 'mouse') return;
                dragRef.current = {
                  name: container.name,
                  x: event.clientX,
                  y: event.clientY,
                  active: false,
                };
                (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
              }}
              onPointerMove={(event) => {
                const drag = dragRef.current;
                if (!drag || drag.name !== container.name) return;
                if (!drag.active && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 6) {
                  drag.active = true;
                  setDragName(drag.name);
                }
                if (!drag.active) return;
                const hit = document.elementFromPoint(event.clientX, event.clientY);
                const tile = hit?.closest('[data-tile]')?.getAttribute('data-tile') ?? null;
                if (tile !== overRef.current) setOver(tile);
              }}
              onPointerUp={finishDrag}
              onPointerCancel={finishDrag}
            >
              {editing && (
                <button
                  type="button"
                  aria-label={`Remove ${container.name}`}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => onRemove(container.name)}
                  className="absolute top-0 right-0 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-slate-950 text-slate-300 border border-slate-600 hover:bg-red-600 hover:text-white hover:border-red-500"
                >
                  <X className="h-3 w-3" />
                </button>
              )}

              {editing ? (
                <button
                  type="button"
                  aria-label={`Drag ${container.name}`}
                  className={`block w-full select-none bg-transparent ${dragName ? 'cursor-grabbing' : 'cursor-grab'}`}
                >
                  {body}
                </button>
              ) : container.webUrl ? (
                <a
                  href={container.webUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block"
                  title={container.name}
                >
                  {body}
                </a>
              ) : (
                <div className="block" title={container.name}>
                  {body}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {editing && hidden.length > 0 && (
        <div className="mt-8 rounded-2xl border border-dashed border-slate-700 bg-slate-950/40 p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
            Removed ({hidden.length})
          </h3>
          <div className="flex flex-wrap gap-2">
            {hidden.map((container) => (
              <button
                key={container.name}
                type="button"
                onClick={() => onRestore(container.name)}
                className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 hover:border-cyan-500/50 hover:text-cyan-200"
              >
                <Plus className="h-3.5 w-3.5 text-cyan-400" />
                <span>{container.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function TileIcon({ container, dimmed }: { container: ContainerItem; dimmed: boolean }) {
  const [failed, setFailed] = useState(false);

  if (failed || !container.iconUrl) {
    return <Box className={`h-8 w-8 text-slate-400 ${dimmed ? 'opacity-40' : ''}`} />;
  }

  return (
    <img
      src={container.iconUrl}
      alt=""
      draggable={false}
      className={`h-full w-full object-contain pointer-events-none ${dimmed ? 'opacity-40 grayscale' : ''}`}
      onError={() => setFailed(true)}
    />
  );
}

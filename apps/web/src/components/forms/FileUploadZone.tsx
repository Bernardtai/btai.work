import { useCallback, useRef, useState, type DragEvent } from 'react';
import { ImageUp, X } from 'lucide-react';
import { cn } from '../../lib/utils';

type FileUploadZoneProps = {
  accept?: string;
  hint?: string;
  label?: string;
  disabled?: boolean;
  fileName?: string | null;
  onFileSelect: (file: File) => void;
  onClear?: () => void;
};

export function FileUploadZone({
  accept,
  hint,
  label,
  disabled,
  fileName,
  onFileSelect,
  onClear,
}: FileUploadZoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  const handleFile = useCallback(
    (file: File | undefined) => {
      if (!file || disabled) return;
      onFileSelect(file);
    },
    [disabled, onFileSelect],
  );

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    handleFile(event.dataTransfer.files[0]);
  };

  return (
    <div>
      {label ? <p className="ref-type-muted mb-1 text-sm">{label}</p> : null}
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        className={cn(
          'ref-result-preview !grid-cols-1 cursor-pointer place-items-center text-center transition-colors',
          dragOver && '!border-[var(--ref-purple-light)]',
          disabled && 'cursor-not-allowed opacity-60',
        )}
        onClick={() => !disabled && inputRef.current?.click()}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
      >
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="sr-only"
          disabled={disabled}
          onChange={(event) => handleFile(event.target.files?.[0])}
        />
        {fileName ? (
          <div className="flex w-full items-center justify-between gap-2 px-2">
            <span className="truncate text-sm text-[var(--ref-text)]">{fileName}</span>
            {onClear ? (
              <button
                type="button"
                className="ref-arrow-button"
                aria-label="Remove file"
                onClick={(event) => {
                  event.stopPropagation();
                  onClear();
                }}
              >
                <X className="size-3.5" aria-hidden />
              </button>
            ) : null}
          </div>
        ) : (
          <>
            <ImageUp className="size-5 text-[var(--ref-purple-light)]" aria-hidden />
            <span className="text-sm">{hint}</span>
          </>
        )}
      </div>
    </div>
  );
}

import { Download, ExternalLink } from 'lucide-react';
import { PixelButton } from '../buttons/PixelButton';
import { ShowcaseConfetti } from '../showcase/ShowcaseConfetti';
import {
  artifactFormatLabel,
  classifyArtifact,
  resolveFileIcon,
} from './artifactPresentation';
import { isPdfMime } from './mime';
import type { RunArtifactView, RunResultPanelLabels } from './types';

export function RunResultPanel({
  subtitle,
  artifacts,
  downloading = false,
  downloadStatus = null,
  onDownload,
  confetti = false,
  onConfettiComplete,
  labels,
  /** When true, show download even if artifact previews are still hydrating. */
  downloadReady = false,
}: {
  subtitle?: string | null;
  artifacts: RunArtifactView[];
  downloading?: boolean;
  downloadStatus?: string | null;
  onDownload: () => void;
  confetti?: boolean;
  onConfettiComplete?: () => void;
  labels: RunResultPanelLabels;
  downloadReady?: boolean;
}) {
  const multi = artifacts.length > 1;
  const downloadLabel = multi ? labels.downloadZip : labels.download;
  const canDownload = artifacts.length > 0 || downloadReady;
  const liveTitle = subtitle?.trim() || null;

  return (
    <div
      className="ref-panel mt-3 ref-panel-pad relative overflow-hidden"
      data-testid="crew-run-complete"
    >
      <ShowcaseConfetti active={confetti} onComplete={onConfettiComplete} />
      {/* Screen-reader status only — no visible Crew 成果 / 最終成品已就緒 titles */}
      <p className="sr-only" aria-live="polite">
        {liveTitle ?? labels.finalReady}
      </p>
      {liveTitle ? (
        <h3 className="ref-type-h3 text-sm sm:text-base" data-testid="crew-run-title">
          {liveTitle}
        </h3>
      ) : null}

      <div className={`${liveTitle ? 'mt-3' : ''} flex flex-col gap-3`}>
        {artifacts.map((artifact) => {
          const mime = artifact.mime;
          const kind = classifyArtifact(mime, artifact.title);
          if (kind === 'document' || kind === 'file') {
            const pdf = isPdfMime(mime) || artifact.title?.toLowerCase().endsWith('.pdf');
            return (
              <div
                key={artifact.id}
                className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 rounded-xl border border-[var(--ref-line)] bg-[var(--ref-surface-raised)] p-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]"
              >
                <img
                  className="size-14 shrink-0"
                  src={resolveFileIcon(mime, artifact.title)}
                  alt=""
                  width="56"
                  height="56"
                  aria-hidden
                />
                <div className="min-w-0 flex-1">
                  <p className="ref-type-h3 truncate text-sm">
                    {artifact.title ?? labels.pdfFile}
                  </p>
                  <p className="ref-type-muted mt-1 text-xs">
                    {pdf
                      ? labels.pdfFile
                      : artifactFormatLabel(mime, artifact.title) || labels.file}
                  </p>
                </div>
                {artifact.objectUrl ? (
                  <a
                    className="ref-secondary-button col-span-2 inline-flex min-h-11 items-center justify-center gap-1.5 text-sm sm:col-span-1"
                    href={artifact.objectUrl}
                    {...(pdf
                      ? { target: '_blank', rel: 'noopener noreferrer' }
                      : { download: artifact.title })}
                  >
                    {pdf ? (
                      <ExternalLink className="size-3.5" aria-hidden />
                    ) : (
                      <Download className="size-3.5" aria-hidden />
                    )}
                    {pdf ? labels.openFile : labels.downloadFile}
                  </a>
                ) : null}
              </div>
            );
          }

          if (kind === 'image' && artifact.objectUrl) {
            return (
              <div
                key={artifact.id}
                className="overflow-hidden rounded-xl bg-black"
                data-testid="crew-run-image-frame"
              >
                <img
                  className="mx-auto max-h-72 w-full object-contain"
                  src={artifact.objectUrl}
                  alt={labels.previewImage}
                />
              </div>
            );
          }

          if (kind === 'video' && artifact.objectUrl) {
            return (
              <div
                key={artifact.id}
                className="overflow-hidden rounded-xl bg-black"
              >
                <video
                  className="mx-auto max-h-72 w-full object-contain"
                  src={artifact.objectUrl}
                  controls
                  playsInline
                  aria-label={labels.previewVideo}
                />
              </div>
            );
          }

          if (kind === 'audio' && artifact.objectUrl) {
            return (
              <audio
                key={artifact.id}
                className="w-full"
                src={artifact.objectUrl}
                controls
                aria-label={labels.previewAudio}
              />
            );
          }
          return null;
        })}
      </div>

      {canDownload ? (
        <div className="mt-3">
          <PixelButton
            type="button"
            disabled={downloading}
            onClick={onDownload}
            data-testid="crew-run-download"
            className="min-h-11"
          >
            <Download aria-hidden className="mr-1.5 inline size-4" />
            {downloadLabel}
          </PixelButton>
        </div>
      ) : null}
      {downloadStatus ? (
        <p className="ref-type-muted mt-2 text-xs">{downloadStatus}</p>
      ) : null}
    </div>
  );
}

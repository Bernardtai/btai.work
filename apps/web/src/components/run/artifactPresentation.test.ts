import { describe, expect, it } from 'vitest';
import {
  classifyArtifact,
  artifactFormatLabel,
  humanizeArtifactFilename,
  resolveFileIcon,
  selectFinalArtifactIds,
} from './artifactPresentation';

describe('artifact presentation', () => {
  it('classifies document formats as file cards and media as inline previews', () => {
    expect(classifyArtifact('application/pdf', 'brief.pdf')).toBe('document');
    expect(
      classifyArtifact(
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'brief.docx',
      ),
    ).toBe('document');
    expect(
      classifyArtifact(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'budget.xlsx',
      ),
    ).toBe('document');
    expect(classifyArtifact('text/markdown', 'notes.md')).toBe('document');
    expect(classifyArtifact('application/zip', 'bundle.zip')).toBe('document');
    expect(classifyArtifact('image/png', 'cover.png')).toBe('image');
    expect(classifyArtifact('video/mp4', 'clip.mp4')).toBe('video');
    expect(classifyArtifact('audio/mpeg', 'theme.mp3')).toBe('audio');
    expect(classifyArtifact('audio/wav', 'voice.wav')).toBe('audio');
  });

  it('resolves icons from the deployable file-icon source', () => {
    expect(resolveFileIcon('application/pdf', 'brief')).toBe('/file-icons/pdf.svg');
    expect(resolveFileIcon('application/msword', 'brief.doc')).toBe('/file-icons/doc.svg');
    expect(resolveFileIcon('application/octet-stream', 'brief.docx')).toBe(
      '/file-icons/doc.svg',
    );
    expect(resolveFileIcon('application/vnd.ms-excel', 'budget.xls')).toBe(
      '/file-icons/xls.svg',
    );
    expect(resolveFileIcon('application/octet-stream', 'budget.xlsx')).toBe(
      '/file-icons/xls.svg',
    );
    expect(resolveFileIcon('audio/mpeg', 'theme')).toBe('/file-icons/mp3.svg');
    expect(resolveFileIcon('text/markdown', 'notes')).toBe('/file-icons/md.svg');
    expect(resolveFileIcon('application/octet-stream', 'archive.unknown')).toBe(
      '/file-icons/file.svg',
    );
  });

  it('uses concise human-readable format labels instead of raw MIME strings', () => {
    expect(
      artifactFormatLabel(
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'brief.docx',
      ),
    ).toBe('DOCX');
    expect(artifactFormatLabel('audio/mpeg', 'theme.mp3')).toBe('MP3');
  });

  it('selects only artifacts from the last completed task step', () => {
    expect(
      selectFinalArtifactIds({
        outputArtifactIds: ['art-writer-markdown', 'art-final-pdf'],
        checkpoints: [
          {
            step_order: 1,
            artifact_id: 'art-writer-markdown',
            mime: 'text/markdown',
          },
          {
            step_order: 2,
            artifact_id: 'art-final-pdf',
            mime: 'application/pdf',
          },
        ],
      }),
    ).toEqual(['art-final-pdf']);
  });

  it('falls back to the newest artifact when step metadata is unavailable', () => {
    expect(
      selectFinalArtifactIds({
        outputArtifactIds: ['art-newest', 'art-older'],
        checkpoints: [],
      }),
    ).toEqual(['art-newest']);
  });

  it('replaces UUID filenames with a human-readable Crew result name', () => {
    expect(
      humanizeArtifactFilename(
        '46ff7a70-6d3c-491b-951b-ae0e123a141d.pdf',
        '46ff7a70-6d3c-491b-951b-ae0e123a141d',
        'iPhone 與 OPPO 比較',
        'application/pdf',
      ),
    ).toBe('iPhone 與 OPPO 比較.pdf');
    expect(
      humanizeArtifactFilename(
        'quarterly-report.pdf',
        'art-1',
        'Fallback',
        'application/pdf',
      ),
    ).toBe('quarterly-report.pdf');
  });
});

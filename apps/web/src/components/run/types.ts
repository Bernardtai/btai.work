export type WorkerRunStatus = 'waiting' | 'running' | 'done' | 'failed';

export type WorkerRunStep = {
  id: string;
  name: string;
  role: string;
  description: string;
  status: WorkerRunStatus;
  credits?: number;
};

export type RunSequenceMode = 'plan' | 'running' | 'done';

export type RunArtifactView = {
  id: string;
  mime: string | null;
  title?: string;
  previewText?: string | null;
  objectUrl?: string | null;
};

export type WorkerRunSequenceLabels = {
  edit: string;
  start: string;
  queued: string;
  planKicker: string;
  /** Rare — prefer optimistic Step 1 running so this is unused */
  preparing: string;
  inProgress: string;
  upNext: string;
  noPending: string;
  finished: string;
  failedCrew: string;
  status: Record<WorkerRunStatus, string>;
};

export type RunResultPanelLabels = {
  crewResult: string;
  finalReady: string;
  download: string;
  downloadZip: string;
  openFile: string;
  downloadFile: string;
  file: string;
  pdfFile: string;
  previewImage: string;
  previewVideo: string;
  previewAudio: string;
};

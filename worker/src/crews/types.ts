export type CrewVisibility = 'private' | 'public';
export type UserCrewStatus = 'draft' | 'published' | 'archived';

/** Persisted + returned step — opaque worker_ref only (no model IDs). */
export type MyCrewStep = {
  id: string;
  step_order: number;
  worker_ref: string;
  role_label?: string;
  prompt?: string;
  reads?: string[];
  writes?: string[];
  config?: Record<string, unknown>;
};

export type MyCrew = {
  id: string;
  slug: string;
  title: string;
  description: string;
  icon: string;
  visibility: CrewVisibility;
  status: UserCrewStatus;
  step_count: number;
  steps: MyCrewStep[];
  /** Owner-scoped favorite flag (My Crew only). Default false. */
  is_favorite: boolean;
  /** ISO timestamp when favorited; null when not favorite. */
  favorited_at: string | null;
  created_at: string;
  updated_at: string;
};

export type MyCrewSummary = Omit<MyCrew, 'steps'>;

export type CreateMyCrewInput = {
  title: string;
  description?: string;
  icon?: string;
  visibility?: CrewVisibility;
  status?: UserCrewStatus;
  steps?: MyCrewStepInput[];
};

export type UpdateMyCrewInput = {
  title?: string;
  description?: string;
  icon?: string;
  visibility?: CrewVisibility;
  status?: UserCrewStatus;
  steps?: MyCrewStepInput[];
};

export type MyCrewStepInput = {
  id?: string;
  step_order?: number;
  worker_ref: string;
  role_label?: string;
  prompt?: string;
  reads?: string[];
  writes?: string[];
  config?: Record<string, unknown>;
};

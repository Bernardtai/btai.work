export interface WorkerSummary {
  id: string;
  title: string;
  display_name: string;
  display_name_en?: string;
  description?: string;
  tags?: string[];
  capability: string;
  tier?: string;
  modality?: string;
  route_tier: string;
  price_profile_key: string;
  executable: boolean;
  catalog_tier?: string;
  estimated_credits?: number;
}

export interface WorkerDetail extends WorkerSummary {
  version: number;
}

export interface CrewStep {
  step_order: number;
  worker_id: string;
  worker_title: string;
  estimated_credits_min?: number;
  estimated_credits_max?: number;
}

export interface CrewSummary {
  id: string;
  title: string;
  description?: string;
  tags?: string[];
  executable: boolean;
  step_count: number;
  output_artifact_type?: string;
  estimated_credits_min: number;
  estimated_credits_max?: number;
}

export interface CrewDetail extends CrewSummary {
  version: number;
  steps: CrewStep[];
}

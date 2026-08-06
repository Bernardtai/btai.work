import { describe, expect, it } from 'vitest';
import { scaffoldOfficialCrew, renderContractStub, renderManifestStub } from './scaffold';
import { projectCrewDefinition, listOfficialCrewDefinitions } from './definition';
import { OFFICIAL_MARKETS_CREW_IDS } from '../catalog/official-crew-contract';

describe('scaffoldOfficialCrew', () => {
  it('creates executable:false skeleton with checklist and rollback', () => {
    const result = scaffoldOfficialCrew({
      id: 'official.example-scaffold-only',
      outcome: 'Example scaffold — never publish',
      primary_output: 'markdown',
      primary_mime: 'text/markdown; charset=utf-8',
      input_purpose: 'text_brief',
      worker_ids: ['writer.mid.gemini-3.5-flash-lite'],
    });
    expect(result.definition.executable).toBe(false);
    expect(result.checklist.length).toBeGreaterThanOrEqual(10);
    expect(result.rollback).toMatch(/executable:false/);
    expect(renderContractStub(result.definition)).toContain('executable:false');
    expect(JSON.parse(renderManifestStub(result.definition)).executable_allowed).toBe(false);
  });

  it('rejects non-official ids', () => {
    expect(() =>
      scaffoldOfficialCrew({
        id: 'user.bad',
        outcome: 'x',
        primary_output: 'markdown',
        primary_mime: 'text/markdown',
        worker_ids: ['writer.mid.gemini-3.5-flash-lite'],
      }),
    ).toThrow(/official/);
  });
});

describe('projectCrewDefinition', () => {
  it('projects all 12 Markets definitions with input_mode + constraints', () => {
    const defs = listOfficialCrewDefinitions();
    expect(defs).toHaveLength(OFFICIAL_MARKETS_CREW_IDS.length);
    for (const def of defs) {
      expect(def.input_mode.purpose).toBeTruthy();
      expect(def.safety_ip.face_lock_guaranteed).toBe(false);
      expect(def.quote_ceiling.ceiling_credits).toBeGreaterThan(0);
    }
    const photo = projectCrewDefinition('official.photo-restyle-size-pack');
    expect(photo.provider_constraints.some((c) => c.kind === 'riverflow_no_negative_prompt')).toBe(
      true,
    );
    const mux = projectCrewDefinition('official.short-video-mux');
    expect(mux.provider_constraints.some((c) => c.kind === 'video_processor_health')).toBe(true);
  });
});

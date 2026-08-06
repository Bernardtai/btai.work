import { describe, expect, it } from 'vitest';
import {
  CREDITS_PER_USD,
  MARKUP_MULTIPLIER,
  USD_PER_MILLION_CREDITS,
  bindingCostScore,
  creditsPer1kTokensFromUsdPerM,
  creditsPerUnitFromUsd,
  pickMaxCostBinding,
  resolutionScaledCredits,
  tokenRatesFromBinding,
} from './credit-rate';

describe('credit-rate formula', () => {
  it('locks top-up and markup constants', () => {
    expect(USD_PER_MILLION_CREDITS).toBe(12);
    expect(CREDITS_PER_USD).toBeCloseTo(1_000_000 / 12);
    expect(MARKUP_MULTIPLIER).toBe(2);
  });

  it('DeepSeek V4 Flash prompt $0.14/M → 23.33 credits / 1k', () => {
    expect(creditsPer1kTokensFromUsdPerM(0.14)).toBe(23.33);
  });

  it('DeepSeek V4 Flash completion $0.28/M → 46.67 credits / 1k', () => {
    expect(creditsPer1kTokensFromUsdPerM(0.28)).toBe(46.67);
  });

  it('Gemini 3.5 Flash Lite $0.3 / $2.5 → 50 / 416.67', () => {
    expect(creditsPer1kTokensFromUsdPerM(0.3)).toBe(50);
    expect(creditsPer1kTokensFromUsdPerM(2.5)).toBe(416.67);
  });

  it('Seedream Lite $0.024/image → 4000 credits / image', () => {
    expect(creditsPerUnitFromUsd(0.024)).toBe(4000);
  });

  it('picks max-cost binding by prompt+completion sum', () => {
    const cheap = {
      provider: 'openrouter',
      cost_basis_usd_per_m_prompt: 0.1,
      cost_basis_usd_per_m_completion: 0.2,
    };
    const expensive = {
      provider: 'runware',
      cost_basis_usd_per_m_prompt: 0.3,
      cost_basis_usd_per_m_completion: 2.5,
    };
    expect(bindingCostScore(expensive)).toBeGreaterThan(bindingCostScore(cheap));
    expect(pickMaxCostBinding([cheap, expensive])).toBe(expensive);
  });

  it('combined 1k-in + 1k-out from max binding', () => {
    const rates = tokenRatesFromBinding({
      cost_basis_usd_per_m_prompt: 0.14,
      cost_basis_usd_per_m_completion: 0.28,
    });
    expect(rates.input_credits_per_1k).toBe(23.33);
    expect(rates.output_credits_per_1k).toBe(46.67);
    expect(rates.combined_1k_in_plus_1k_out).toBe(70);
  });

  it('scales resolution tiers from 1k base', () => {
    expect(resolutionScaledCredits(4000, '1k')).toBe(4000);
    expect(resolutionScaledCredits(4000, '1.5k')).toBe(6000);
    expect(resolutionScaledCredits(4000, '2k')).toBe(8000);
  });
});

import type { Brand } from './brand';

const KG_PER_LB = 0.45359237;

const OZ_PER_LB = 16;

export type Kg = Brand<number, 'kg'>;

export function kg(value: number): Kg {
  // SAFETY: the brand is a type-only tag, and the caller states the value is in kilograms.
  return value as Kg;
}

export interface LbOz {
  lb: number;
  oz: number;
}

export function kgToLbOz(weightKg: Kg): LbOz {
  const totalLb = weightKg / KG_PER_LB;
  let lb = Math.floor(totalLb);
  let oz = Math.round((totalLb - lb) * OZ_PER_LB);
  if (oz === OZ_PER_LB) {
    lb += 1;
    oz = 0;
  }

  return { lb, oz };
}

export function formatLbOz(weightKg: Kg): string {
  const { lb, oz } = kgToLbOz(weightKg);
  if (lb === 0) {
    return `${oz}oz`;
  }

  if (oz === 0) {
    return `${lb}lb`;
  }

  return `${lb}lb ${oz}oz`;
}

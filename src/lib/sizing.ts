/**
 * LLM Sizing Logic based on mathematical formulas provided.
 */

export interface SizingInputs {
  targetRps: number;
  avgLatency: number;
  params: number; // in billions
  quant: number; // bits
  layers: number;
  kvHeads: number;
  headDim: number;
  context: number;
}

export interface SizingResults {
  batch: number;
  vramWeights: number;
  vramKv: number;
  vramOverhead: number;
  vramTotal: number;
  vCpu: number;
  ramSys: number;
  gpuRecommendation: {
    name: string;
    count: number;
    type: 'Budget' | 'Enterprise' | 'Cloud' | 'Distributed';
  };
}

export function calculateSizing(inputs: SizingInputs): SizingResults {
  const {
    targetRps,
    avgLatency,
    params: paramsB,
    quant,
    layers,
    kvHeads,
    headDim,
    context,
  } = inputs;

  const params = paramsB * 1e9;

  // Step 1: Batch Size
  const batch = Math.ceil(targetRps * avgLatency);

  // Step 2: VRAM Weights (GB)
  const vramWeights = (params * (quant / 8)) / Math.pow(1024, 3);

  // Step 3: VRAM KV Cache (GB)
  // Formula: (2 * Layers * KV_Heads * Head_Dim * Context * Batch * 2_bytes) / 1024^3
  const vramKv = (2 * layers * kvHeads * headDim * context * batch * 2) / Math.pow(1024, 3);

  // Step 4: VRAM Overhead (GB)
  const vramOverhead = vramWeights * 0.15;

  // Step 5: Total VRAM
  const vramTotal = vramWeights + vramKv + vramOverhead;

  // Step 6: System Resources
  // vCPU = 4 + (floor(Batch/4) * 2) + (Params > 20e9 ? 4 : 0)
  const vCpu = 4 + Math.floor(batch / 4) * 2 + (params > 20e9 ? 4 : 0);

  // RAM_sys = (VRAM_total * 1.2) + 16
  const ramSys = vramTotal * 1.2 + 16;

  // GPU Recommendation
  let gpuRec: SizingResults['gpuRecommendation'];

  if (vramTotal < 23) {
    gpuRec = { name: 'RTX 3090 / 4090 (24GB)', count: 1, type: 'Budget' };
  } else if (vramTotal < 46) {
    gpuRec = { name: 'A6000 / L40S (48GB)', count: 1, type: 'Enterprise' };
  } else if (vramTotal < 78) {
    gpuRec = { name: 'A100 / H100 (80GB)', count: 1, type: 'Cloud' };
  } else {
    gpuRec = {
      name: 'A100 / H100 (80GB)',
      count: Math.ceil(vramTotal / 70),
      type: 'Distributed',
    };
  }

  return {
    batch,
    vramWeights,
    vramKv,
    vramOverhead,
    vramTotal,
    vCpu,
    ramSys,
    gpuRecommendation: gpuRec,
  };
}

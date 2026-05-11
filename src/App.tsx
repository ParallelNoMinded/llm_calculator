import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Cpu, 
  Database, 
  Zap, 
  Layers as LayersIcon, 
  Maximize, 
  Server, 
  Activity,
  Info,
  ChevronRight,
  HardDrive,
  Link as LinkIcon,
  Search,
  Loader2,
  AlertCircle
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { calculateSizing, SizingInputs } from '@/src/lib/sizing';

const PRESETS = [
  { name: 'Llama 3.1 8B', params: 8.03, layers: 32, kvHeads: 8, headDim: 128 },
  { name: 'Llama 3.1 70B', params: 70.6, layers: 80, kvHeads: 8, headDim: 128 },
  { name: 'Llama 3.1 405B', params: 405, layers: 126, kvHeads: 8, headDim: 128 },
  { name: 'Mistral 7B v0.3', params: 7.25, layers: 32, kvHeads: 8, headDim: 128 },
  { name: 'Mistral NeMo 12B', params: 12.2, layers: 40, kvHeads: 8, headDim: 128 },
  { name: 'Mistral Large 2', params: 123, layers: 88, kvHeads: 8, headDim: 128 },
  { name: 'Mixtral 8x7B', params: 46.7, layers: 32, kvHeads: 8, headDim: 128 },
  { name: 'Mixtral 8x22B', params: 141, layers: 56, kvHeads: 8, headDim: 128 },
  { name: 'Qwen 2.5 7B', params: 7.62, layers: 28, kvHeads: 4, headDim: 128 },
  { name: 'Qwen 2.5 72B', params: 72.7, layers: 80, kvHeads: 8, headDim: 128 },
  { name: 'Gemma 2 9B', params: 9.24, layers: 42, kvHeads: 8, headDim: 128 },
  { name: 'Gemma 2 27B', params: 27.2, layers: 46, kvHeads: 16, headDim: 128 },
  { name: 'Phi-3.5 Mini', params: 3.82, layers: 32, kvHeads: 32, headDim: 96 },
];

export default function App() {
  const [inputs, setInputs] = useState<SizingInputs>({
    targetRps: 5,
    avgLatency: 2,
    params: 32.5,
    quant: 4,
    layers: 60,
    kvHeads: 32,
    headDim: 128,
    context: 4096,
  });

  const results = useMemo(() => calculateSizing(inputs), [inputs]);

  const handleInputChange = (key: keyof SizingInputs, value: number) => {
    setInputs(prev => ({ ...prev, [key]: value }));
  };

  const applyPreset = (presetName: string) => {
    const preset = PRESETS.find(p => p.name === presetName);
    if (preset) {
      setInputs(prev => ({
        ...prev,
        params: preset.params,
        layers: preset.layers,
        kvHeads: preset.kvHeads,
        headDim: preset.headDim,
      }));
    }
  };

  const [remoteUrl, setRemoteUrl] = useState('');
  const [isFetching, setIsFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const fetchRemoteConfig = async () => {
    if (!remoteUrl) return;
    setIsFetching(true);
    setFetchError(null);

    try {
      let configUrl = '';
      
      // Handle Hugging Face
      if (remoteUrl.includes('huggingface.co')) {
        let repo = remoteUrl.replace(/https?:\/\/(www\.)?huggingface\.co\//, '').replace(/huggingface\.co\//, '');
        repo = repo.split('?')[0].split('#')[0].replace(/\/$/, '');
        configUrl = `https://huggingface.co/${repo}/raw/main/config.json`;
      } 
      // Handle GitHub
      else if (remoteUrl.includes('github.com')) {
        let repo = remoteUrl.replace(/https?:\/\/(www\.)?github\.com\//, '').replace(/github\.com\//, '');
        repo = repo.split('?')[0].split('#')[0].replace(/\/$/, '');
        // We try main then master if needed, but for now we'll stick to a common pattern
        // A more robust way would be to ask the user for the raw link, but heuristics are better UX
        configUrl = `https://raw.githubusercontent.com/${repo}/main/config.json`;
      }
      else {
        // Assume direct link
        configUrl = remoteUrl;
      }

      let response = await fetch(configUrl);
      
      // Fallback for GitHub master branch if main fails
      if (!response.ok && remoteUrl.includes('github.com') && configUrl.includes('/main/')) {
        const fallbackUrl = configUrl.replace('/main/', '/master/');
        response = await fetch(fallbackUrl);
      }

      if (!response.ok) {
        throw new Error(`Failed to fetch config (Status: ${response.status}). Ensure config.json exists in the root.`);
      }

      const config = await response.json();
      
      // Heuristics for mapping config to sizing inputs
      const layers = config.num_hidden_layers || config.n_layers || config.num_layers || config.encoder_layers || inputs.layers;
      const kvHeads = config.num_key_value_heads || config.num_attention_heads || config.n_head || config.encoder_attention_heads || inputs.kvHeads;
      
      let headDim = inputs.headDim;
      if (config.hidden_size && (config.num_attention_heads || config.n_head)) {
        headDim = config.hidden_size / (config.num_attention_heads || config.n_head);
      } else if (config.d_model && config.encoder_attention_heads) {
        headDim = config.d_model / config.encoder_attention_heads;
      }
      
      // Try to guess params
      let guessedParams = inputs.params;
      const nameMatch = remoteUrl.match(/(\d+\.?\d*)[Bb]/);
      if (nameMatch) {
        guessedParams = parseFloat(nameMatch[1]);
      } else if (config.num_params) {
        guessedParams = config.num_params / 1e9;
      }

      setInputs(prev => ({
        ...prev,
        params: guessedParams,
        layers: layers,
        kvHeads: kvHeads,
        headDim: headDim,
      }));
      
      setRemoteUrl('');
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : 'Unknown error fetching config');
    } finally {
      setIsFetching(false);
    }
  };

  return (
    <div className="min-h-screen bg-background font-sans selection:bg-primary selection:text-primary-foreground">
      <div className="fixed inset-0 technical-grid pointer-events-none" />
      
      <header className="border-b border-border sticky top-0 bg-background/80 backdrop-blur-md z-50">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-primary flex items-center justify-center rounded-sm">
              <Zap className="w-5 h-5 text-primary-foreground" />
            </div>
            <div>
              <h1 className="font-bold text-lg tracking-tight uppercase">LLM Sizing Architect</h1>
              <p className="text-[10px] col-header opacity-50 -mt-1">Inference Resource Calculator v1.0</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <Badge variant="outline" className="font-mono text-[10px] uppercase tracking-wider px-2 py-0.5 border-border/30">
              System Ready
            </Badge>
            <div className="text-[10px] col-header hidden sm:block">
              {new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 relative">
        {/* Left Column: Inputs */}
        <div className="lg:col-span-5 space-y-6">
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="col-header text-sm">Fetch from Architecture URL</h2>
              <Badge variant="outline" className="text-[9px] font-mono opacity-50">HF / GitHub</Badge>
            </div>
            <Card className="border-border/40 bg-secondary/20 shadow-none rounded-sm">
              <CardContent className="p-4 space-y-3">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <LinkIcon className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input 
                      placeholder="huggingface.co/... or github.com/..." 
                      className="pl-9 h-9 font-mono text-xs bg-background border-border/30"
                      value={remoteUrl}
                      onChange={(e) => setRemoteUrl(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && fetchRemoteConfig()}
                    />
                  </div>
                  <Button 
                    size="sm" 
                    className="h-9 px-3" 
                    onClick={fetchRemoteConfig}
                    disabled={isFetching || !remoteUrl}
                  >
                    {isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                  </Button>
                </div>
                {fetchError && (
                  <div className="flex items-center gap-2 p-2 bg-destructive/10 text-destructive text-[10px] rounded border border-destructive/20">
                    <AlertCircle className="h-3 w-3" />
                    <span>{fetchError}</span>
                  </div>
                )}
                <p className="text-[10px] text-muted-foreground italic leading-tight">
                  Attempts to extract architecture from <code className="bg-secondary px-1 rounded">config.json</code> in the repository root.
                </p>
              </CardContent>
            </Card>
          </section>

          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="col-header text-sm">Model Configuration</h2>
              <Select onValueChange={applyPreset}>
                <SelectTrigger className="w-[180px] h-8 text-xs font-mono bg-secondary/50 border-border/20">
                  <SelectValue placeholder="Load Preset" />
                </SelectTrigger>
                <SelectContent>
                  {PRESETS.map(p => (
                    <SelectItem key={p.name} value={p.name} className="text-xs font-mono">
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Card className="border-border/40 bg-secondary/20 shadow-none rounded-sm">
              <CardContent className="p-6 space-y-6">
                <div className="grid grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <Label className="text-[10px] uppercase tracking-widest opacity-70">Parameters (B)</Label>
                    <Input 
                      type="number" 
                      value={inputs.params} 
                      onChange={(e) => handleInputChange('params', parseFloat(e.target.value))}
                      className="h-9 font-mono text-sm bg-background border-border/30 focus-visible:ring-primary"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-[10px] uppercase tracking-widest opacity-70">Quantization (Bits)</Label>
                    <Select 
                      value={inputs.quant.toString()} 
                      onValueChange={(v) => handleInputChange('quant', parseInt(v))}
                    >
                      <SelectTrigger className="h-9 font-mono text-sm bg-background border-border/30">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="4">4-bit (GPTQ/AWQ)</SelectItem>
                        <SelectItem value="8">8-bit (Int8)</SelectItem>
                        <SelectItem value="16">16-bit (FP16/BF16)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <Label className="text-[10px] uppercase tracking-widest opacity-70">Context Length (Tokens)</Label>
                    <span className="data-value text-xs">{inputs.context.toLocaleString()}</span>
                  </div>
                  <Slider 
                    value={[inputs.context]} 
                    min={512} 
                    max={131072} 
                    step={512}
                    onValueChange={(vals) => handleInputChange('context', vals[0])}
                    className="py-2"
                  />
                </div>

                <div className="grid grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label className="text-[10px] uppercase tracking-widest opacity-70">Layers</Label>
                    <Input 
                      type="number" 
                      value={inputs.layers} 
                      onChange={(e) => handleInputChange('layers', parseInt(e.target.value))}
                      className="h-8 font-mono text-xs bg-background border-border/30"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-[10px] uppercase tracking-widest opacity-70">KV Heads</Label>
                    <Input 
                      type="number" 
                      value={inputs.kvHeads} 
                      onChange={(e) => handleInputChange('kvHeads', parseInt(e.target.value))}
                      className="h-8 font-mono text-xs bg-background border-border/30"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-[10px] uppercase tracking-widest opacity-70">Head Dim</Label>
                    <Input 
                      type="number" 
                      value={inputs.headDim} 
                      onChange={(e) => handleInputChange('headDim', parseInt(e.target.value))}
                      className="h-8 font-mono text-xs bg-background border-border/30"
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          </section>

          <section className="space-y-4">
            <h2 className="col-header text-sm">Traffic & Performance</h2>
            <Card className="border-border/40 bg-secondary/20 shadow-none rounded-sm">
              <CardContent className="p-6 space-y-6">
                <div className="grid grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <Label className="text-[10px] uppercase tracking-widest opacity-70">Target RPS</Label>
                    <Input 
                      type="number" 
                      value={inputs.targetRps} 
                      onChange={(e) => handleInputChange('targetRps', parseFloat(e.target.value))}
                      className="h-9 font-mono text-sm bg-background border-border/30"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="text-[10px] uppercase tracking-widest opacity-70">Avg Latency (s)</Label>
                    <Input 
                      type="number" 
                      value={inputs.avgLatency} 
                      onChange={(e) => handleInputChange('avgLatency', parseFloat(e.target.value))}
                      className="h-9 font-mono text-sm bg-background border-border/30"
                    />
                  </div>
                </div>
                
                <div className="bg-primary/5 border border-primary/10 p-3 rounded-sm flex items-start gap-3">
                  <Info className="w-4 h-4 text-primary mt-0.5" />
                  <p className="text-[10px] leading-relaxed opacity-80">
                    Required Batch Size is calculated as <code className="bg-primary/10 px-1 rounded">ceil(RPS × Latency)</code>. 
                    Higher RPS or Latency increases VRAM demand for KV-Cache.
                  </p>
                </div>
              </CardContent>
            </Card>
          </section>
        </div>

        {/* Right Column: Results */}
        <div className="lg:col-span-7 space-y-8">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <ResultMetric 
              label="Batch Size" 
              value={results.batch} 
              icon={<Activity className="w-4 h-4" />} 
              suffix="Reqs"
            />
            <ResultMetric 
              label="Total VRAM" 
              value={results.vramTotal.toFixed(2)} 
              icon={<Database className="w-4 h-4" />} 
              suffix="GB"
              highlight
            />
            <ResultMetric 
              label="System RAM" 
              value={results.ramSys.toFixed(1)} 
              icon={<HardDrive className="w-4 h-4" />} 
              suffix="GB"
            />
          </div>

          <section className="space-y-4">
            <h2 className="col-header text-sm">Hardware Recommendation</h2>
            <Card className="border-border bg-primary text-primary-foreground shadow-xl rounded-sm overflow-hidden relative">
              <div className="absolute top-0 right-0 p-4 opacity-10">
                <Server className="w-32 h-32" />
              </div>
              <CardContent className="p-8 space-y-6 relative z-10">
                <div className="flex items-center gap-2">
                  <Badge variant="secondary" className="text-[10px] uppercase font-bold px-2 py-0.5">
                    {results.gpuRecommendation.type} Tier
                  </Badge>
                </div>
                
                <div className="space-y-1">
                  <h3 className="text-4xl font-bold tracking-tighter">
                    {results.gpuRecommendation.count}x {results.gpuRecommendation.name}
                  </h3>
                  <p className="text-primary-foreground/60 text-sm font-mono">
                    Recommended configuration for stable inference
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-8 pt-4">
                  <div className="space-y-1">
                    <p className="text-[10px] uppercase tracking-widest opacity-50">Compute Power</p>
                    <div className="flex items-center gap-2">
                      <Cpu className="w-4 h-4" />
                      <span className="data-value text-xl">{results.vCpu} vCPUs</span>
                    </div>
                  </div>
                  <div className="space-y-1">
                    <p className="text-[10px] uppercase tracking-widest opacity-50">Memory Overhead</p>
                    <div className="flex items-center gap-2">
                      <Maximize className="w-4 h-4" />
                      <span className="data-value text-xl">{(results.vramTotal * 1.2).toFixed(1)} GB</span>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </section>

          <section className="space-y-4">
            <h2 className="col-header text-sm">VRAM Allocation Breakdown</h2>
            <div className="space-y-3">
              <AllocationRow 
                label="Model Weights" 
                value={results.vramWeights} 
                total={results.vramTotal} 
                color="bg-primary"
              />
              <AllocationRow 
                label="KV Cache" 
                value={results.vramKv} 
                total={results.vramTotal} 
                color="bg-primary/60"
              />
              <AllocationRow 
                label="CUDA Overhead" 
                value={results.vramOverhead} 
                total={results.vramTotal} 
                color="bg-primary/30"
              />
            </div>
          </section>

          <section className="pt-8 border-t border-border/20">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Info className="w-4 h-4" />
              <p className="text-[10px] uppercase tracking-wider font-medium">Calculation Methodology</p>
            </div>
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-tight">VRAM Weights</h4>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Calculated as <code className="bg-secondary px-1 rounded font-mono">Params × (Quant / 8)</code>. 
                  Represents the static memory required to load the model parameters.
                </p>
              </div>
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-tight">KV Cache</h4>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  Calculated using FP16 precision (2 bytes/param) for both Key and Value matrices across all layers and heads.
                </p>
              </div>
            </div>
          </section>
        </div>
      </main>

      <footer className="border-t border-border mt-20 py-12 bg-secondary/10">
        <div className="max-w-7xl mx-auto px-6 flex flex-col md:flex-row justify-between items-center gap-8">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 border border-border flex items-center justify-center rotate-45">
              <Zap className="w-5 h-5 -rotate-45" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-widest">LLM Sizing Architect</p>
              <p className="text-[10px] text-muted-foreground">© 2024 AI Infrastructure Planning Tool</p>
            </div>
          </div>
          <div className="flex gap-12">
            <div className="space-y-2">
              <p className="text-[10px] col-header">Documentation</p>
              <ul className="text-[11px] space-y-1 font-medium">
                <li className="hover:underline cursor-pointer">Formula Reference</li>
                <li className="hover:underline cursor-pointer">GPU Benchmark Data</li>
              </ul>
            </div>
            <div className="space-y-2">
              <p className="text-[10px] col-header">Support</p>
              <ul className="text-[11px] space-y-1 font-medium">
                <li className="hover:underline cursor-pointer">Enterprise Inquiry</li>
                <li className="hover:underline cursor-pointer">API Access</li>
              </ul>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

function ResultMetric({ label, value, icon, suffix, highlight = false }: { 
  label: string; 
  value: string | number; 
  icon: React.ReactNode; 
  suffix: string;
  highlight?: boolean;
}) {
  return (
    <Card className={`border-border/40 shadow-none rounded-sm ${highlight ? 'bg-primary/5 border-primary/20' : 'bg-secondary/20'}`}>
      <CardContent className="p-4 flex flex-col gap-1">
        <div className="flex items-center gap-2 text-muted-foreground">
          {icon}
          <span className="text-[10px] uppercase tracking-widest font-bold">{label}</span>
        </div>
        <div className="flex items-baseline gap-1 mt-1">
          <span className={`data-value text-2xl font-bold ${highlight ? 'text-primary' : ''}`}>{value}</span>
          <span className="text-[10px] font-mono opacity-50">{suffix}</span>
        </div>
      </CardContent>
    </Card>
  );
}

function AllocationRow({ label, value, total, color }: { label: string; value: number; total: number; color: string }) {
  const percentage = (value / total) * 100;
  
  return (
    <div className="space-y-1.5">
      <div className="flex justify-between items-end">
        <span className="text-[11px] font-medium uppercase tracking-tight">{label}</span>
        <div className="flex items-baseline gap-2">
          <span className="data-value text-xs font-bold">{value.toFixed(2)} GB</span>
          <span className="text-[10px] text-muted-foreground font-mono">({percentage.toFixed(1)}%)</span>
        </div>
      </div>
      <div className="h-2 bg-secondary/50 rounded-full overflow-hidden border border-border/10">
        <motion.div 
          initial={{ width: 0 }}
          animate={{ width: `${percentage}%` }}
          transition={{ duration: 1, ease: "easeOut" }}
          className={`h-full ${color}`}
        />
      </div>
    </div>
  );
}

import { useQuery } from "@tanstack/react-query";
import { aiApi, type RunnerView } from "@/lib/ai";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export interface MachineChoice { machine: string; fallback: boolean }
export const DEFAULT_MACHINE: MachineChoice = { machine: "default", fallback: true };

/** The fields of a run start for the chosen machine. */
export function machineFields(c: MachineChoice) {
  return {
    runnerId: c.machine !== "default" && c.machine !== "any" ? c.machine : undefined,
    anyRunner: c.machine === "any" || undefined,
    allowFallback: c.fallback,
  };
}

const status = (r: RunnerView) => `${r.online ? "ligada" : "desligada"} · ${r.busyRuns}/${r.maxRuns}`;

/** Which machine executes the run: my default, a specific one, or the first available of mine; fallback when it is full. */
export function MachinePicker({ value, onChange, projectId }: { value: MachineChoice; onChange: (c: MachineChoice) => void; projectId?: string }) {
  const { data = [] } = useQuery({ queryKey: ["ai-runners"], queryFn: aiApi.runners, staleTime: 15_000 });
  const { data: perProject = [] } = useQuery({ queryKey: ["ai-runner-project-defaults"], queryFn: aiApi.runnerProjectDefaults, staleTime: 60_000 });
  const mine = data.filter((r) => r.position != null).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  if (!mine.length) return null; // no machine of mine: any runner that can see the run takes it
  const projectDefault = projectId ? perProject.find((d) => d.projectId === projectId) : undefined;
  const def = mine.find((r) => r.id === projectDefault?.runnerId) ?? mine[0];
  const defLabel = projectDefault && def.id === projectDefault.runnerId ? "Padrão do projeto" : !projectId && perProject.length ? "Padrão (a do projeto, se houver; senão)" : "Padrão";
  return (
    <div className="space-y-2">
      <Label>Máquina</Label>
      <Select value={value.machine} onValueChange={(machine) => onChange({ ...value, machine })}>
        <SelectTrigger><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="default">{defLabel}: {def.name} ({status(def)})</SelectItem>
          {mine.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}{r.shared ? " · compartilhada" : ""} ({status(r)})</SelectItem>)}
          <SelectItem value="any">Qualquer uma das minhas (a primeira livre, na minha ordem)</SelectItem>
        </SelectContent>
      </Select>
      {value.machine !== "any" && mine.length > 1 && (
        <label className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
          <span>Se ela estiver cheia ou desligada, outra das minhas pode pegar (na ordem de Máquinas)</span>
          <Switch checked={value.fallback} onCheckedChange={(fallback) => onChange({ ...value, fallback })} />
        </label>
      )}
    </div>
  );
}

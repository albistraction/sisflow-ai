import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const PRESETS = [
  "#ef4444","#f97316","#f59e0b","#eab308","#84cc16",
  "#22c55e","#10b981","#14b8a6","#06b6d4","#3b82f6",
  "#6366f1","#8b5cf6","#a855f7","#ec4899","#f43f5e",
  "#64748b","#6b7280","#374151","#1e293b","#ffffff",
];

interface ColorPickerProps {
  value: string;
  onChange: (color: string) => void;
  label?: string;
}

export function ColorPicker({ value, onChange, label = "Cor" }: ColorPickerProps) {
  const [open, setOpen] = useState(false);
  const [hex, setHex] = useState(value);

  function handleHexChange(v: string) {
    setHex(v);
    if (/^#[0-9a-fA-F]{6}$/.test(v)) onChange(v);
  }

  function handlePreset(color: string) {
    setHex(color);
    onChange(color);
    setOpen(false);
  }

  return (
    <div className="space-y-1.5">
      {label && <Label>{label}</Label>}
      <div className="flex items-center gap-2">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="h-9 w-9 rounded-md border border-input shrink-0 transition-transform hover:scale-105 focus:outline-none focus:ring-2 focus:ring-ring"
              style={{ backgroundColor: value }}
              title="Escolher cor"
            />
          </PopoverTrigger>
          <PopoverContent className="w-64 p-3 space-y-3" align="start">
            {/* Native color input */}
            <div className="space-y-1.5">
              <p className="text-xs text-muted-foreground">Seletor</p>
              <input
                type="color"
                value={value}
                onChange={(e) => { setHex(e.target.value); onChange(e.target.value); }}
                className="h-10 w-full rounded cursor-pointer border border-input"
              />
            </div>
            {/* Presets */}
            <div className="space-y-1.5">
              <p className="text-xs text-muted-foreground">Predefinidas</p>
              <div className="grid grid-cols-10 gap-1">
                {PRESETS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => handlePreset(c)}
                    className="h-5 w-5 rounded-sm border border-border/40 hover:scale-110 transition-transform"
                    style={{ backgroundColor: c }}
                    title={c}
                  />
                ))}
              </div>
            </div>
            {/* Hex input */}
            <div className="space-y-1.5">
              <p className="text-xs text-muted-foreground">Hex</p>
              <Input
                value={hex}
                onChange={(e) => handleHexChange(e.target.value)}
                placeholder="#6366f1"
                className="font-mono text-sm h-8"
                maxLength={7}
              />
            </div>
          </PopoverContent>
        </Popover>
        <span className="font-mono text-sm text-muted-foreground">{value}</span>
      </div>
    </div>
  );
}

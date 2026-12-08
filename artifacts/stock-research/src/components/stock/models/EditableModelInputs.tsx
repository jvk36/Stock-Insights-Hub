import type { ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Pencil, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";

interface EditableInputsCardProps {
  title: string;
  subtitle?: string;
  isModified?: boolean;
  onReset?: () => void;
  resetLabel?: string;
  children: ReactNode;
  className?: string;
}

export function EditableInputsCard({
  title,
  subtitle = "Edit any highlighted field below — valuation updates live.",
  isModified = false,
  onReset,
  resetLabel = "Reset",
  children,
  className,
}: EditableInputsCardProps) {
  return (
    <Card className={cn("border-blue-200/90 shadow-sm overflow-hidden", className)}>
      <CardHeader className="pb-3 bg-blue-50/50 border-b border-blue-100/90">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Pencil className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <CardTitle className="text-sm text-foreground truncate">{title}</CardTitle>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {isModified && onReset && (
              <button
                type="button"
                onClick={onReset}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-blue-700 hover:bg-blue-100/80 transition-colors cursor-pointer"
                title="Reset to default values"
              >
                <RotateCcw className="w-3 h-3" />
                {resetLabel}
              </button>
            )}
            <Badge
              variant="outline"
              className="bg-blue-100/80 text-blue-800 border-blue-200 text-[11px] font-medium px-2 py-0"
            >
              Editable
            </Badge>
          </div>
        </div>
        {subtitle && (
          <p className="text-xs text-muted-foreground mt-1">{subtitle}</p>
        )}
      </CardHeader>
      <CardContent className="pt-4 space-y-4">{children}</CardContent>
    </Card>
  );
}

interface EditableFieldProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  unit?: string;
  hint?: string;
  isModified?: boolean;
}

export function EditableField({
  label,
  value,
  onChange,
  min,
  max,
  unit,
  hint,
  isModified = false,
}: EditableFieldProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
          <span>{label}</span>
        </Label>
        {isModified && (
          <span className="text-[10px] font-medium text-blue-700 bg-blue-100/80 border border-blue-200/80 px-1.5 py-0 rounded">
            Modified
          </span>
        )}
      </div>
      <div className="relative">
        <NumericInput
          min={min}
          max={max}
          value={value}
          onChange={onChange}
          className={cn(
            "h-9 text-sm font-mono font-semibold text-blue-950 bg-blue-50/50 border-blue-300/90",
            "hover:border-blue-400 focus-visible:bg-white focus-visible:border-blue-600 focus-visible:ring-2 focus-visible:ring-blue-500/20",
            unit ? "pr-11" : "pr-3"
          )}
        />
        {unit && (
          <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-mono font-medium text-blue-700/80 pointer-events-none select-none">
            {unit}
          </span>
        )}
      </div>
      {hint && (
        <p className="text-xs leading-relaxed text-muted-foreground">{hint}</p>
      )}
    </div>
  );
}

interface EditableSliderFieldProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step: number;
  minLabel: string;
  maxLabel: string;
  description: string;
  isModified?: boolean;
}

export function EditableSliderField({
  label,
  value,
  onChange,
  min,
  max,
  step,
  minLabel,
  maxLabel,
  description,
  isModified = false,
}: EditableSliderFieldProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-xs font-semibold text-foreground">{label}</Label>
        <div className="flex items-center gap-1.5">
          {isModified && (
            <span className="text-[10px] font-medium text-blue-700 bg-blue-100/80 border border-blue-200/80 px-1.5 py-0 rounded">
              Modified
            </span>
          )}
          <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded-md bg-blue-50 text-blue-900 border border-blue-200">
            {value.toFixed(2)}
          </span>
        </div>
      </div>
      <div className="rounded-md bg-blue-50/50 border border-blue-200/80 px-2.5 py-2">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={e => onChange(parseFloat(e.target.value))}
          className="w-full accent-blue-600 cursor-pointer"
        />
        <div className="flex justify-between text-[11px] text-muted-foreground mt-1">
          <span>{minLabel}</span>
          <span>{maxLabel}</span>
        </div>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>
    </div>
  );
}

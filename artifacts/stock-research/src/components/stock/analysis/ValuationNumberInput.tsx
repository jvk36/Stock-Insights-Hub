import { useId } from "react";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Pencil } from "lucide-react";

export function ValuationNumberInput({
  label, value, onChange, suffix, hint,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  suffix?: string;
  hint?: string;
}) {
  const id = useId();
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="flex items-center justify-between gap-2 text-xs font-medium text-foreground">
        {label}
        <span className="flex items-center gap-1 text-primary font-normal"><Pencil className="h-3 w-3" aria-hidden="true" />Editable</span>
      </Label>
      <div className="relative">
        <NumericInput id={id} value={value} onChange={onChange} className="h-9 text-sm pr-8 bg-background border-primary/40 focus-visible:ring-2" />
        {suffix && <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">{suffix}</span>}
      </div>
      {hint && <p className="text-xs text-muted-foreground leading-tight">{hint}</p>}
    </div>
  );
}

import TickerSearch from "./TickerSearch";
import AnalysisTab from "./AnalysisTab";
import ModelsTab from "./ModelsTab";

export default function AnalysisModelsLab({ kind, symbol, onTickerChange }: {
  kind: "analysis" | "models";
  symbol?: string;
  onTickerChange: (symbol: string) => void;
}) {
  const title = kind === "analysis" ? "Analysis" : "Models";
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{symbol ? `${symbol} · ${title}` : title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {kind === "analysis"
            ? "Evaluate competitive advantages with Moat, estimate value with DCF, or examine the growth implied by the current price with Reverse DCF."
            : "Explore valuation models and adjust their assumptions to compare estimated business values."}
        </p>
      </div>
      <div className="max-w-2xl">
        <TickerSearch key={symbol ?? ""} size="sm" initialValue={symbol ?? ""} onSelect={onTickerChange} clearOnSelect={false} />
      </div>
      {!symbol
        ? <p className="text-sm text-muted-foreground">Enter a ticker to view {title.toLowerCase()}.</p>
        : kind === "analysis" ? <AnalysisTab key={symbol} symbol={symbol} /> : <ModelsTab key={symbol} symbol={symbol} />}
    </div>
  );
}

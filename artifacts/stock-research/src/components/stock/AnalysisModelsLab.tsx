import TickerSearch from "./TickerSearch";
import AnalysisTab from "./AnalysisTab";
import ModelsTab from "./ModelsTab";

export default function AnalysisModelsLab({ kind, symbol, onTickerChange, riskContent, intrinsicContent }: {
  kind: "analysis" | "models";
  symbol?: string;
  onTickerChange: (symbol: string) => void;
  riskContent: (children: React.ReactNode) => React.ReactNode;
  intrinsicContent: (children: React.ReactNode) => React.ReactNode;
}) {
  const title = kind === "analysis" ? "Analysis" : "Models";
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{symbol ? `${symbol} · ${title}` : title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {kind === "analysis"
            ? "Evaluate Moat, DCF and Reverse DCF, then explore historical drawdowns, volatility, risk-adjusted returns, beta and correlation."
            : "Explore valuation models and adjust their assumptions to compare estimated business values."}
        </p>
      </div>
      <div className="max-w-2xl">
        <TickerSearch key={symbol ?? ""} size="sm" initialValue={symbol ?? ""} onSelect={onTickerChange} clearOnSelect={false} />
      </div>
      {!symbol
        ? <p className="text-sm text-muted-foreground">Enter a ticker to view {title.toLowerCase()}.</p>
        : kind === "analysis" ? <AnalysisTab key={symbol} symbol={symbol} onTickerChange={onTickerChange} riskContent={riskContent} /> : <ModelsTab key={symbol} symbol={symbol} intrinsicContent={intrinsicContent} />}
    </div>
  );
}

import { useGetStockAnalysis, getGetStockAnalysisQueryKey } from "@workspace/api-client-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import DcfAnalysis from "./analysis/DcfAnalysis";
import ReverseDcfAnalysis from "./analysis/ReverseDcfAnalysis";
import MoatAnalysis from "./analysis/MoatAnalysis";
import { useLocation, useSearch } from "wouter";
import RiskLab from "./risk/RiskLab";
import { RISK_VIEWS, RISK_LABELS, parseRiskView, type RiskView } from "./risk/risk-shared";

interface Props {
  symbol: string;
  onTickerChange: (symbol: string) => void;
  riskContent: (children: React.ReactNode) => React.ReactNode;
}

function LoadingSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-4">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-48 rounded-lg" />
        ))}
      </div>
      <Skeleton className="h-72 rounded-lg" />
    </div>
  );
}

export default function AnalysisTab({ symbol, onTickerChange, riskContent }: Props) {
  const search = useSearch();
  const [, setLocation] = useLocation();
  const params = new URLSearchParams(search);
  const requested = params.get("lab") === "risk" ? parseRiskView(params.get("risk")) : params.get("analysis");
  const view = ["moat", "dcf", "reverse-dcf", ...RISK_VIEWS].includes(requested ?? "") ? requested! : "moat";
  const isRisk = (RISK_VIEWS as readonly string[]).includes(view);
  const changeView = (next: string) => setLocation(`/stock/${encodeURIComponent(symbol)}?lab=analysis&analysis=${next}`, { replace: true });
  const { data, isLoading, isError } = useGetStockAnalysis(symbol, {
    query: {
      enabled: !!symbol && !isRisk,
      queryKey: getGetStockAnalysisQueryKey(symbol),
    },
  });

  const content = isLoading ? <LoadingSkeleton /> : isError || !data ? (
      <div className="rounded-lg border border-border bg-card p-8 text-center text-muted-foreground text-sm">
        Unable to load analysis data. This may occur for ETFs, funds, or thinly traded securities without full financial statements.
      </div>
    ) : view === "dcf" ? <DcfAnalysis dcfInputs={data.dcfInputs} />
      : view === "reverse-dcf" ? <ReverseDcfAnalysis dcfInputs={data.dcfInputs} />
      : <MoatAnalysis moatRows={data.moatRows} />;

  return (
    <Tabs value={view} onValueChange={changeView} className="w-full">
      <TabsList className="bg-card border border-border h-auto p-1 mb-6 flex flex-wrap justify-start">
        <TabsTrigger
          value="moat"
          className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground text-sm"
        >
          Moat
        </TabsTrigger>
        <TabsTrigger
          value="dcf"
          className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground text-sm"
        >
          DCF
        </TabsTrigger>
        <TabsTrigger
          value="reverse-dcf"
          className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground text-sm"
        >
          Reverse DCF
        </TabsTrigger>
        {RISK_VIEWS.map((key) => (
          <TabsTrigger key={key} value={key} data-testid={`tab-risk-${key}`} className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground text-sm">
            {RISK_LABELS[key]}
          </TabsTrigger>
        ))}
      </TabsList>
      {isRisk
        ? <TabsContent value={view} className="mt-0">{riskContent(<RiskLab embedded symbol={symbol} view={view as RiskView} onViewChange={changeView} onTickerChange={onTickerChange} />)}</TabsContent>
        : <TabsContent value={view} className="mt-0">{content}</TabsContent>}
    </Tabs>
  );
}

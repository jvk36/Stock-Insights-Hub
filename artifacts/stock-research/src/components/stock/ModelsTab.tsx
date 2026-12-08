import { useLocation, useSearch } from "wouter";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useGetStockModels } from "@workspace/api-client-react";
import GrahamModel from "./models/GrahamModel";
import EvEbitModel from "./models/EvEbitModel";
import DdmModel from "./models/DdmModel";
import KatsenelsonModel from "./models/KatsenelsonModel";
import EpvModel from "./models/EpvModel";
import OwnersEarningsModel from "./models/OwnersEarningsModel";
import RivModel from "./models/RivModel";
import NavModel from "./models/NavModel";
import IntrinsicValuation from "./IntrinsicValuation";

interface Props {
  symbol: string;
  intrinsicContent: (children: React.ReactNode) => React.ReactNode;
}

export default function ModelsTab({ symbol, intrinsicContent }: Props) {
  const search = useSearch();
  const [, setLocation] = useLocation();
  const params = new URLSearchParams(search);
  const requestedModel = params.get("model");
  const activeModel = ["intrinsic-valuation", "graham", "katsenelson", "evebit", "epv", "owners", "riv", "nav", "ddm"].includes(requestedModel ?? "")
    ? requestedModel! : "intrinsic-valuation";
  const setActiveModel = (model: string) => {
    const next = new URLSearchParams(search);
    next.set("lab", "models");
    next.set("model", model);
    setLocation(`/stock/${encodeURIComponent(symbol)}?${next}`, { replace: true });
  };
  const { data, isLoading, error } = useGetStockModels(symbol, {
    query: { enabled: activeModel !== "intrinsic-valuation" },
  });

  const tabs = [
    { value: "intrinsic-valuation", label: "Intrinsic Valuation", suitableFor: "Businesses with meaningful earnings history, using an earnings-based fair-value curve to compare valuation over time." },
    { value: "graham", label: "Graham Growth", suitableFor: "Profitable growth companies with positive earnings and reasonably predictable long-term growth." },
    { value: "katsenelson", label: "Abs. PE", suitableFor: "Established profitable businesses whose quality, growth, and financial strength can justify a normalized P/E multiple." },
    { value: "evebit", label: "EV / EBIT", suitableFor: "Mature, capital-intensive businesses where depreciation is meaningful and capital structures differ across peers." },
    { value: "epv", label: "EPV", suitableFor: "Mature businesses with stable recurring operating earnings whose current earnings power can be valued without assuming growth." },
    { value: "owners", label: "Owner's Earnings", suitableFor: "Cash-generative businesses where reported earnings differ from the cash owners can withdraw after required reinvestment." },
    { value: "riv", label: "Residual Income", suitableFor: "Financial institutions and other businesses where book value is meaningful and free cash flow is difficult to interpret." },
    { value: "nav", label: "NAV", suitableFor: "REITs, investment funds, holding companies, natural-resource and royalty companies, companies in liquidation, and other asset-heavy businesses." },
    { value: "ddm", label: "Dividend Growth", suitableFor: "Mature dividend-paying companies with a consistent, sustainable record of dividend growth." },
  ];
  const activeSuitability = tabs.find((tab) => tab.value === activeModel)?.suitableFor;

  return (
    <Tabs value={activeModel} onValueChange={setActiveModel} className="w-full">
      <TabsList className="bg-card border border-border h-auto p-1 flex flex-wrap gap-1">
        {tabs.map(t => (
          <TabsTrigger
            key={t.value}
            value={t.value}
            className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground text-sm"
          >
            {t.label}
          </TabsTrigger>
        ))}
      </TabsList>

      {activeModel === "intrinsic-valuation" && (
        <div className="mt-3 rounded-lg border border-primary/20 bg-primary/5 px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">Best suited to</p>
          <p className="mt-1 text-sm">{activeSuitability}</p>
        </div>
      )}

      <div className="mt-4">
        {activeModel === "intrinsic-valuation" ? (
          <TabsContent value="intrinsic-valuation" className="mt-0">
            {intrinsicContent(<IntrinsicValuation symbol={symbol} />)}
          </TabsContent>
        ) : isLoading ? (
          <div className="flex items-center justify-center py-24 text-muted-foreground text-sm">Loading model data…</div>
        ) : error || !data ? (
          <div className="flex items-center justify-center py-24 text-destructive text-sm">Failed to load model data. Please try again.</div>
        ) : <>
        <TabsContent value="graham" className="mt-0">
          <GrahamModel data={data.graham} currentPrice={data.graham.currentPrice ?? null} bestSuitedTo={activeSuitability} />
        </TabsContent>
        <TabsContent value="katsenelson" className="mt-0">
          <KatsenelsonModel data={data.katsenelson} currentPrice={data.katsenelson.currentPrice ?? null} bestSuitedTo={activeSuitability} />
        </TabsContent>
        <TabsContent value="evebit" className="mt-0">
          <EvEbitModel data={data.evEbit} currentPrice={data.graham.currentPrice ?? null} bestSuitedTo={activeSuitability} />
        </TabsContent>
        <TabsContent value="epv" className="mt-0">
          <EpvModel data={data.epv} currentPrice={data.epv.currentPrice ?? null} bestSuitedTo={activeSuitability} />
        </TabsContent>
        <TabsContent value="owners" className="mt-0">
          <OwnersEarningsModel data={data.ownersEarnings} currentPrice={data.ownersEarnings.currentPrice ?? null} bestSuitedTo={activeSuitability} />
        </TabsContent>
        <TabsContent value="riv" className="mt-0">
          <RivModel data={data.riv} currentPrice={data.riv.currentPrice ?? null} bestSuitedTo={activeSuitability} />
        </TabsContent>
        <TabsContent value="nav" className="mt-0">
          <NavModel data={data.nav} bestSuitedTo={activeSuitability} />
        </TabsContent>
        <TabsContent value="ddm" className="mt-0">
          <DdmModel data={data.ddm} currentPrice={data.ddm.currentPrice ?? null} bestSuitedTo={activeSuitability} />
        </TabsContent>
        </>}
      </div>
    </Tabs>
  );
}

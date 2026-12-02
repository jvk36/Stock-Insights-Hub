import { createContext, useContext, useRef } from "react";
import { Route, Router, Switch, useLocation, useSearch } from "wouter";
import { navigate, useBrowserLocation } from "wouter/use-browser-location";
import ThirteenFInsights from "@/pages/thirteen-f";
import ThirteenFTicker from "@/pages/thirteen-f-ticker";
import StockDetail from "@/pages/stock";
import { researchTab, resumeResearchTab, type ResearchTab } from "@/lib/research-tab-memory";
import { ResearchPageVisible } from "@/lib/research-page-visibility";

const base = import.meta.env.BASE_URL.replace(/\/$/, "");
const remembered: Partial<Record<ResearchTab, string>> = {};
const relative = (path: string) => base && (path === base || path.startsWith(`${base}/`)) ? path.slice(base.length) || "/" : path;

/** Wouter navigation adapter: preserve deep links, resume only bare main-tab destinations. */
const navigateResearch: typeof navigate = (to, options) => {
  if (typeof to !== "string" || to.startsWith("~")) { navigate(to, options); return; }
  const current = relative(window.location.pathname);
  const tab = researchTab(current);
  if (tab) remembered[tab] = `${current}${window.location.search}`;
  const destination = relative(to);
  const resumed = resumeResearchTab(current, destination, remembered);
  navigate(resumed === destination ? to : `${base}${resumed}`, options);
};

export const useResearchLocation: typeof useBrowserLocation = (options) => {
  const [path] = useBrowserLocation(options);
  return [path, navigateResearch];
};

type Snapshot = { path: string; search: string };
const SnapshotContext = createContext<Snapshot>({ path: "/", search: "" });
const useSnapshotLocation: typeof useBrowserLocation = () => [useContext(SnapshotContext).path, navigateResearch];
const useSnapshotSearch = () => useContext(SnapshotContext).search;

/**
 * Keep each visited research main tab mounted with its last routing context.
 * This retains forms, nested tabs, quarter selections and sorting without
 * changing literal URLs, fetching every page in advance, or caching private data.
 */
export function RetainedResearchPages() {
  const [path] = useLocation();
  const search = useSearch();
  const active = researchTab(path);
  const snapshots = useRef<Partial<Record<ResearchTab, Snapshot>>>({});
  if (active) {
    snapshots.current[active] = { path: `${base}${path}`, search };
    remembered[active] = `${path}${search ? `?${search}` : ""}`;
  }
  return (
    <>
      {(["blueprint", "lab"] as const).map(tab => {
        const snapshot = snapshots.current[tab];
        if (!snapshot) return null;
        return (
          <div key={tab} hidden={active !== tab} data-testid={`retained-${tab}`} className="min-h-screen">
            <ResearchPageVisible.Provider value={active === tab}>
              <SnapshotContext.Provider value={snapshot}>
                <Router base={base} hook={useSnapshotLocation} searchHook={useSnapshotSearch}>
                  {tab === "blueprint" ? (
                    <Switch>
                      <Route path="/13f" component={ThirteenFInsights} />
                      <Route path="/13f/ticker/:ticker" component={ThirteenFTicker} />
                      <Route path="/13f/:slug" component={ThirteenFInsights} />
                    </Switch>
                  ) : (
                    <Switch>
                      <Route path="/stock" component={StockDetail} />
                      <Route path="/stock/:symbol" component={StockDetail} />
                    </Switch>
                  )}
                </Router>
              </SnapshotContext.Provider>
            </ResearchPageVisible.Provider>
          </div>
        );
      })}
    </>
  );
}

import { useEffect, type ReactNode } from "react";

import { DepthContext, RouterContext } from "./context";
import type { AnyReactRouter } from "./types";
import { useRouterState } from "./hooks";

export interface RouterProps {
  router: AnyReactRouter;
  notFound?: ReactNode;
  blocked?: ReactNode;
  error?: (err: unknown) => ReactNode;
  loading?: ReactNode;
}

export function Router({
  router,
  notFound,
  blocked,
  error,
  loading,
}: RouterProps) {
  useEffect(() => {
    router.start();

    return () => router.stop();
  }, [router]);

  return (
    <RouterContext.Provider value={router}>
      <DepthContext.Provider value={0}>
        <RouterView
          notFound={notFound}
          blocked={blocked}
          error={error}
          loading={loading}
        />
      </DepthContext.Provider>
    </RouterContext.Provider>
  );
}

function RouterView({
  notFound,
  blocked,
  error,
  loading,
}: Omit<RouterProps, "router">) {
  const state = useRouterState();

  if (state.status === "error" && error) return <>{error(state.error)}</>;

  if (state.status === "not-found" && notFound) return <>{notFound}</>;

  if (state.status === "blocked" && blocked) return <>{blocked}</>;

  const Root = state.components[0];

  if (Root) return <Root />;

  return <>{loading ?? null}</>;
}

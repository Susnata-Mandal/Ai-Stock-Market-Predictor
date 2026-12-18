import { Suspense } from "react";
import StockView from "@/components/StockView";
import Skeleton from "@/components/Skeleton";

export default function Page({ params }: PageProps<"/stocks/[symbol]">) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <SymbolLoader params={params} />
    </Suspense>
  );
}

async function SymbolLoader({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  return <StockView symbol={decodeURIComponent(symbol).toUpperCase()} />;
}

import { Suspense } from "react";
import StockView from "@/components/StockView";
import Skeleton from "@/components/Skeleton";

export async function generateMetadata({ params }: PageProps<"/stocks/[symbol]">) {
  const { symbol } = await params;
  return { title: `${decodeURIComponent(symbol).toUpperCase()} prediction · AI Stock Market Predictor` };
}

export default function Page({ params }: PageProps<"/stocks/[symbol]">) {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <SymbolLoader params={params} />
    </Suspense>
  );
}

async function SymbolLoader({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  const name = decodeURIComponent(symbol).toUpperCase();
  // The key gives each stock a fresh page, so one stock never shows another's numbers while loading.
  return <StockView key={name} symbol={name} />;
}

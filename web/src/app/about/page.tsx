export const metadata = { title: "About · AI Stock Market Predictor" };

const steps = [
  ["Data", "Daily prices for NSE, BSE and US stocks from Yahoo Finance, back to 2010, plus Nifty 50, Sensex, S&P 500, Nasdaq and the VIX fear indices."],
  ["Features", "40 signals computed only from past data: returns over several windows, volatility, moving averages, RSI, MACD, Bollinger bands, ATR, volume and market context."],
  ["Models", "LightGBM (machine learning) makes the predictions on this site. Simple baselines and a GRU recurrent neural network (deep learning) are tested against it. Each predicts the return, the chance of rising and an 80% range."],
  ["Testing", "Walk-forward: train on earlier years, test on the next, with a gap so no future data leaks in. Ranges are calibrated on held-out recent data."],
  ["News", "Recent headlines from Google News scored with FinBERT or VADER, shown next to the forecast as context."],
];

export default function Page() {
  return (
    <div className="max-w-3xl space-y-8">
      <div className="space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight">About this project</h1>
        <p className="text-slate-400">
          A college project that forecasts Indian and US stocks for the next day, week, month and three months, and
          reports its accuracy honestly.
        </p>
      </div>
      <div className="card">
        <h2 className="mb-3 font-medium">Team</h2>
        <ul className="grid gap-2 sm:grid-cols-3">
          {[["Susnata", "Lead developer"], ["Neel", "Team member"], ["Shriyank", "Team member"]].map(([n, r]) => (
            <li key={n} className="rounded-xl bg-white/5 p-3">
              <div className="font-medium">{n}</div>
              <div className="text-xs text-slate-400">{r}</div>
            </li>
          ))}
        </ul>
      </div>
      <ol className="space-y-3">
        {steps.map(([t, d], i) => (
          <li key={t} className="card flex gap-4">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-emerald-400/15 text-sm text-emerald-300">{i + 1}</span>
            <div><h3 className="font-medium">{t}</h3><p className="text-sm text-slate-400">{d}</p></div>
          </li>
        ))}
      </ol>
      <div className="card border-amber-400/30 text-sm text-amber-100">
        <b>Disclaimer.</b> This site is for learning. It is not financial advice. Stock prices are hard to predict and
        past accuracy does not guarantee future results.
      </div>
    </div>
  );
}

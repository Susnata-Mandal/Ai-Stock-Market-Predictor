import Link from "next/link";

export default function NotFound() {
  return (
    <div className="card mx-auto my-20 max-w-lg space-y-3 text-center">
      <h1 className="text-xl font-semibold">This page does not exist</h1>
      <p className="text-muted">Search for a stock at the top, or go back to the home page.</p>
      <Link href="/" className="btn">Back to Home</Link>
    </div>
  );
}

"use client";
export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <main className="center">
      <h2>Something went wrong</h2>
      <p>Check your cart and order history before submitting another order.</p>
      <button className="primary" onClick={retry}>
        Reload workspace
      </button>
    </main>
  );
}

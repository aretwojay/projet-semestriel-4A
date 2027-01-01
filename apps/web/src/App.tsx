import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router";

const CheckoutPage = lazy(() => import("./features/checkout/CheckoutPage"));

function NotFound() {
  return (
    <main className="mx-auto max-w-md p-6">
      <h1 className="text-xl font-semibold">Page introuvable</h1>
    </main>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<p className="p-6 text-sm">Chargement…</p>}>
        <Routes>
          <Route path="/checkout/:token" element={<CheckoutPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

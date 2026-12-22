import { BrowserRouter, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./hooks/useAuth";
import { Layout } from "./components/Layout";
import { RequireAuth } from "./components/RequireAuth";
import { Home } from "./pages/Home";
import { Login } from "./pages/Login";
import { Services } from "./pages/Services";
import { MyRequests } from "./pages/MyRequests";
import { RequestDetail } from "./pages/RequestDetail";
import { NotaryQueue } from "./pages/NotaryQueue";

export function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <AuthProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="services" element={<Services />} />
            <Route path="login" element={<Login mode="signin" />} />
            <Route path="signup" element={<Login mode="signup" />} />

            <Route element={<RequireAuth />}>
              <Route path="requests" element={<MyRequests />} />
              <Route path="requests/:id" element={<RequestDetail />} />
            </Route>

            <Route element={<RequireAuth role="notary" />}>
              <Route path="notary" element={<NotaryQueue />} />
            </Route>

            <Route
              path="*"
              element={
                <div className="mx-auto max-w-3xl px-4 py-24">
                  <h1 className="text-3xl font-bold text-slate-900">Page not found</h1>
                </div>
              }
            />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

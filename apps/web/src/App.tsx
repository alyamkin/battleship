import { BrowserRouter, Route, Routes } from "react-router-dom";

import { GamePage } from "./pages/GamePage";
import { HomePage } from "./pages/HomePage";
import { CenteredCard, HomeLink } from "./pages/JoinRoomGate";

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/game/:roomCode" element={<GamePage />} />
        <Route
          path="*"
          element={
            <CenteredCard title="Page not found">
              <p className="text-sm text-slate-400">
                That page does not exist.
              </p>
              <HomeLink />
            </CenteredCard>
          }
        />
      </Routes>
    </BrowserRouter>
  );
}

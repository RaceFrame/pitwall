import { Navigate, Route, Routes } from 'react-router-dom';
import { AnalyzePage } from './AnalyzePage';
import { DashboardPage } from './DashboardPage';
import { SharedSessionPage } from './SharedSessionPage';

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/analyze" replace />} />
      <Route path="/analyze" element={<AnalyzePage />} />
      <Route path="/s/:id" element={<SharedSessionPage />} />
      <Route path="/dashboard" element={<DashboardPage />} />
      <Route path="*" element={<Navigate to="/analyze" replace />} />
    </Routes>
  );
}

export default App;

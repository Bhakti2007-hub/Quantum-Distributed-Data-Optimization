import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider } from './context/AppContext';
import { AppLayout } from './layouts/AppLayout';
import { MissionControl } from './pages/MissionControl';
import { NetworkObservatory } from './pages/NetworkObservatory';
import { DataPlacement } from './pages/DataPlacement';
import { ClassicalLab } from './pages/ClassicalLab';
import { QuantumLab } from './pages/QuantumLab';
import { WorkloadScheduler } from './pages/WorkloadScheduler';
import { DataMovement } from './pages/DataMovement';
import { PerformanceAnalysis } from './pages/PerformanceAnalysis';
import { ExperimentArchive } from './pages/ExperimentArchive';
import { Documentation } from './pages/Documentation';

export const App: React.FC = () => {
  return (
    <AppProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/" element={<MissionControl />} />
            <Route path="/network" element={<NetworkObservatory />} />
            <Route path="/placement" element={<DataPlacement />} />
            <Route path="/classical" element={<ClassicalLab />} />
            <Route path="/quantum" element={<QuantumLab />} />
            <Route path="/scheduler" element={<WorkloadScheduler />} />
            <Route path="/movement" element={<DataMovement />} />
            <Route path="/performance" element={<PerformanceAnalysis />} />
            <Route path="/archive" element={<ExperimentArchive />} />
            <Route path="/docs" element={<Documentation />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AppProvider>
  );
};

export default App;

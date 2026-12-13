import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import BrowseJobs from './pages/BrowseJobs';
import JobDetail from './pages/JobDetail';
import SavedJobs from './pages/savedJobs';
import ComparePage from './pages/comparePage';
import ProtectedRoute from './components/ProtectedRoute';
import Profile from './pages/Profile';
import './theme.css';

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          }
        />

       <Route
          path="/jobs"
          element={
            <ProtectedRoute>
              <BrowseJobs />
            </ProtectedRoute>
          }
        />

        <Route
          path="/jobs/:id"
          element={
            <ProtectedRoute>
              <JobDetail />
            </ProtectedRoute>
          }
          />
          <Route
          path="/saved"
          element={
            <ProtectedRoute>
              <SavedJobs />
            </ProtectedRoute>
          }
        />

         <Route
          path="/compare"
          element={<ProtectedRoute><ComparePage /></ProtectedRoute>}
        />

         <Route
          path="/profile"
          element={<ProtectedRoute><Profile /></ProtectedRoute>}
        />  
        
        </Routes>

       
    </BrowserRouter>
  );
}

export default App;
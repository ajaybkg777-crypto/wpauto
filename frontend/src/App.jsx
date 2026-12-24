import { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider } from './context/AuthContext';
import PrivateRoute from './components/layout/PrivateRoute';
import DashboardLayout from './components/layout/DashboardLayout';

// Pages
const Landing = lazy(() => import('./pages/landing/Landing'));
const Login = lazy(() => import('./pages/auth/Login'));
const Register = lazy(() => import('./pages/auth/Register'));
const Dashboard = lazy(() => import('./pages/dashboard/Dashboard'));
const Leads = lazy(() => import('./pages/leads/Leads'));
const LeadDetail = lazy(() => import('./pages/leads/LeadDetail'));
const Broadcast = lazy(() => import('./pages/broadcast/Broadcast'));
const CreateBroadcast = lazy(() => import('./pages/broadcast/CreateBroadcast'));
const Chatbot = lazy(() => import('./pages/chatbot/Chatbot'));
const Templates = lazy(() => import('./pages/templates/Templates'));
const Flows = lazy(() => import('./pages/flows/Flows'));
const Subscription = lazy(() => import('./pages/subscription/Subscription'));
const Settings = lazy(() => import('./pages/dashboard/Settings'));
const WhatsAppSetup = lazy(() => import('./pages/dashboard/WhatsAppSetup'));
const Analytics = lazy(() => import('./pages/dashboard/Analytics'));
const LiveChat = lazy(() => import('./pages/chat/LiveChat'));

function App() {
  return (
    <Router>
      <AuthProvider>
        <Toaster 
          position="top-right" 
          toastOptions={{
            duration: 4000,
            style: {
              background: '#075E54',
              color: '#fff',
            },
          }}
        />
        <Suspense fallback={<div role="status" aria-live="polite" className="min-h-[50vh] flex items-center justify-center text-primary">Loading your workspace?</div>}>
        <Routes>
          {/* Public Routes */}
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          
          {/* Protected Routes */}
          <Route element={
            <PrivateRoute>
              <DashboardLayout />
            </PrivateRoute>
          }>
            <Route path="dashboard" element={<Dashboard />} />
            <Route path="whatsapp-setup" element={<WhatsAppSetup />} />
            <Route path="leads" element={<Leads />} />
            <Route path="leads/:id" element={<LeadDetail />} />
            <Route path="live-chat" element={<LiveChat />} />
            <Route path="broadcast" element={<Broadcast />} />
            <Route path="broadcast/create" element={<CreateBroadcast />} />
            <Route path="templates" element={<Templates />} />
            <Route path="flows" element={<Flows />} />
            <Route path="chatbot" element={<Chatbot />} />
            <Route path="subscription" element={<Subscription />} />
            <Route path="settings" element={<Settings />} />
            <Route path="analytics" element={<Analytics />} />
          </Route>
          
          {/* Catch all */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </Suspense>
      </AuthProvider>
    </Router>
  );
}

export default App;

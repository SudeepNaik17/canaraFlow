import React from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './hooks/useAuth'
import { ProtectedRoute } from './components/ProtectedRoute'
import { PortalLandingPage } from './pages/PortalLandingPage'
import { PortalLoginPage } from './pages/PortalLoginPage'
import { PublicPlacementsPage } from './pages/PublicPlacementsPage'
import { ContactPage, PrivacyPage, RefundPage, TermsPage } from './pages/PolicyPages'
import { StudentPortal } from './pages/StudentPortal'
import { FacultyPortal } from './pages/FacultyPortal'
import { HodPortal } from './pages/HodPortal'
import { AdminPortal } from './pages/AdminPortal'

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<PortalLandingPage />} />
          <Route path="/placements" element={<PublicPlacementsPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/terms-and-conditions" element={<TermsPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/privacy-policy" element={<PrivacyPage />} />
          <Route path="/refund-policy" element={<RefundPage />} />
          <Route path="/cancellation-and-refund" element={<RefundPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/contact-us" element={<ContactPage />} />

          {/* Single Unified Login Portal */}
          <Route path="/login" element={<PortalLoginPage />} />
          <Route path="/login/*" element={<Navigate to="/login" replace />} />

          {/* Role-Scoped Dashboards */}
          <Route
            path="/student"
            element={
              <ProtectedRoute allowedRoles={['student']}>
                <StudentPortal />
              </ProtectedRoute>
            }
          />
          <Route
            path="/faculty"
            element={
              <ProtectedRoute allowedRoles={['faculty']}>
                <FacultyPortal />
              </ProtectedRoute>
            }
          />
          <Route
            path="/hod"
            element={
              <ProtectedRoute allowedRoles={['hod']}>
                <HodPortal />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={['admin']}>
                <AdminPortal />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}

export default App

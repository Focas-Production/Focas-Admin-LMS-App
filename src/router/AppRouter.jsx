import { Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import ProtectedRoute from './ProtectedRoute'

import LoginPage from '../auth/LoginPage'
import AdminLayout from '../layouts/AdminLayout'
import AdminDashboard from '../pages/admin/AdminDashboard'
import ActionCenterPage from '../pages/admin/ActionCenterPage'
import UsersPage from '../pages/admin/UsersPage'
import StudentProgressPage from '../pages/admin/StudentProgressPage'
import ProgressListPage from '../pages/admin/ProgressListPage'
import ProductsPage from '../pages/admin/ProductsPage'
import PurchasesPage from '../pages/admin/PurchasesPage'
import ContentPage from '../pages/admin/ContentPage'
import SubjectsPage from '../pages/admin/SubjectsPage'
import TestSeriesAdminPage from '../pages/admin/TestSeriesAdminPage'
import LiveClassesPage from '../pages/admin/LiveClassesPage'
import ChapterProgressPage from '../pages/admin/ChapterProgressPage'
import MentorHoursPage from '../pages/admin/MentorHoursPage'
import ClassFeedbackPage from '../pages/admin/ClassFeedbackPage'
import ParentReportsPage from '../pages/admin/ParentReportsPage'
import StudentDetailsPage from '../pages/admin/StudentDetailsPage'
import WhatsAppTicketsPage from '../pages/admin/WhatsAppTicketsPage'

function RootRedirect() {
  const { user, loading } = useAuth()
  if (loading) return null
  return <Navigate to={user ? '/admin' : '/login'} replace />
}

export default function AppRouter() {
  return (
    <Routes>
      <Route path="/"      element={<RootRedirect />} />
      <Route path="/login" element={<LoginPage />} />

      <Route path="/admin" element={<ProtectedRoute><AdminLayout /></ProtectedRoute>}>
        <Route index          element={<ActionCenterPage />} />
        <Route path="sales"    element={<AdminDashboard />} />
        <Route path="users"    element={<UsersPage />} />
        <Route path="users/:id/progress" element={<StudentProgressPage />} />
        <Route path="progress"  element={<ProgressListPage />} />
        <Route path="parent-reports" element={<ParentReportsPage />} />
        <Route path="student-details" element={<StudentDetailsPage />} />
        <Route path="products"  element={<ProductsPage />} />
        <Route path="purchases" element={<PurchasesPage />} />
        <Route path="content"   element={<ContentPage />} />
        <Route path="subjects"  element={<SubjectsPage />} />
        <Route path="test-series" element={<TestSeriesAdminPage />} />
        <Route path="live-classes" element={<LiveClassesPage />} />
        <Route path="chapter-progress" element={<ChapterProgressPage />} />
        <Route path="mentor-hours" element={<MentorHoursPage />} />
        <Route path="class-feedback" element={<ClassFeedbackPage />} />
        <Route path="whatsapp-tickets" element={<WhatsAppTicketsPage />} />
        <Route path="ai-question-bank" element={<Navigate to="/admin/products" replace />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

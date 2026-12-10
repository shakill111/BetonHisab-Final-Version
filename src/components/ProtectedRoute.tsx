import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { NotFound404Page } from '../pages/NotFound404Page';
import { AuthLoadingScreen } from './AuthLoadingScreen';

export const ProtectedRoute: React.FC = () => {
  const { user, authLoading } = useApp();
  const location = useLocation();

  if (authLoading) {
    return <AuthLoadingScreen />;
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <Outlet />;
};

export const OnboardingRoute: React.FC = () => {
  const { user, authLoading, hasCompletedProfile } = useApp();

  if (authLoading) {
    return <AuthLoadingScreen />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.role !== 'admin' && !hasCompletedProfile) {
    return <Navigate to="/onboarding" replace />;
  }

  return <Outlet />;
};

export const OnboardingPageGuard: React.FC = () => {
  const { user, authLoading, hasCompletedProfile } = useApp();

  if (authLoading) {
    return <AuthLoadingScreen />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.role === 'admin') {
    return <Navigate to="/secure-admin" replace />;
  }

  if (hasCompletedProfile) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
};

export const AdminRoute: React.FC = () => {
  const { user, authLoading } = useApp();

  if (authLoading) {
    return <AuthLoadingScreen />;
  }

  if (!user || user.role !== 'admin') {
    return <NotFound404Page />;
  }

  return <Outlet />;
};

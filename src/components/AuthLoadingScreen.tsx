import React from 'react';
import { BrandRibbonLoader } from './BrandLogo';

interface AuthLoadingScreenProps {
  showStatus?: boolean;
}

export const AuthLoadingScreen: React.FC<AuthLoadingScreenProps> = () => {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label="Loading BetonHisab"
      className="min-h-screen bg-[#000000] flex items-center justify-center px-6"
    >
      <BrandRibbonLoader size={136} />
    </div>
  );
};

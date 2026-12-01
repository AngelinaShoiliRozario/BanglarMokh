import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router';

/**
 * Go back one screen. If the person opened this page directly (there is no screen to go back to),
 * go to a safe screen instead of leaving the app.
 */
export function useGoBack(fallback = '/'): () => void {
  const navigate = useNavigate();
  const location = useLocation();
  return useCallback(() => {
    if (location.key !== 'default') navigate(-1);
    else navigate(fallback, { replace: true });
  }, [fallback, location.key, navigate]);
}

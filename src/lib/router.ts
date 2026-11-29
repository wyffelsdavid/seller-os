import { useEffect, useState } from 'react';

/** Hash-routing: werkt zonder serverconfiguratie op GitHub Pages. */
export function useRoute(): string {
  const [route, setRoute] = useState(() => window.location.hash.replace(/^#/, '') || '/dashboard');
  useEffect(() => {
    const h = () => {
      setRoute(window.location.hash.replace(/^#/, '') || '/dashboard');
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);
  return route;
}

export function navigate(to: string) {
  window.location.hash = to;
}

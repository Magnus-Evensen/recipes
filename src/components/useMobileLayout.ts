import { useEffect, useState } from 'react';

// Match the mobile stylesheet after hydration and on orientation changes.
export function useMobileLayout() {
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    const query = matchMedia('(max-width: 768px)');
    const update = () => setMobile(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return mobile;
}

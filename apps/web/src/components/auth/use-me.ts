'use client';

import { type MeResponse, MeResponseSchema } from '@reelpool/contracts';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from '@/lib/api';

/** Loads the signed-in user. `me` is null while loading or when signed out (`signedOut` true). */
export function useMe() {
  const [me, setMe] = useState<MeResponse | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const reload = useCallback(async () => {
    try {
      setMe(await api('/auth/me', { schema: MeResponseSchema }));
      setSignedOut(false);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'UNAUTHENTICATED') setSignedOut(true);
      else setError(e);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { me, signedOut, error, reload };
}

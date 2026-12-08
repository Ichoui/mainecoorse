import axios from 'axios';
import { makeUseAxios } from 'axios-hooks';
import { useEffect } from 'react';
import { catalogCache } from './catalog-cache';
import { productionPreview } from '@shared/utils/firestore.utils';

export const headers = {
  maple: true,
  // eslint-disable-next-line @typescript-eslint/naming-convention
  // 'Access-Control-Allow-Origin': '*',
};

export const axiosUrl = (url: string) => {
  // https://vitejs.dev/guide/env-and-mode.html
  let baseUrl;
  const env: ImportMetaEnv = import.meta.env;
  const prefix = env.VITE_PREFIX;
  if (env.VITE_DEBUG_MODE === 'true' && env.DEV) {
    baseUrl = env.VITE_HOST_EMULATOR;
  } else if (env.VITE_DEBUG_PROD_MODE === 'true' && env.DEV) {
    baseUrl = env.VITE_HOST_PROD;
  } else {
    baseUrl = env.VITE_HOST;
  }
  return baseUrl + prefix + url;
};

const cache = catalogCache(axiosUrl(''), import.meta.env.VITE_API_CACHE_SESSION);
const api = axios.create({ adapter: cache.adapter });
api.interceptors.request.use(config => {
  if (productionPreview && config.method !== 'get') {
    throw new Error('Aperçu de production en lecture seule.');
  }
  return config;
});
const useAxios = makeUseAxios({ axios: api, cache: false });

export const updateCatalogVersion = cache.updateVersion;

export function useCatalogRefresh(refresh: () => Promise<unknown>): void {
  useEffect(() => cache.subscribe(() => { void refresh().catch(() => {}); }), [refresh]);
}

export const configAxios = (props: {
  url?: string;
  method: 'POST' | 'GET' | 'PUT' | 'DELETE';
  autoCancel?: boolean;
  manual?: boolean;
  params?: unknown;
}) => {
  const { url, method, manual = false, autoCancel = true, params } = props;
  // eslint-disable-next-line react-hooks/rules-of-hooks
  return useAxios({ headers, url: url && axiosUrl(url), method, params }, { manual, autoCancel });
};

/// <reference types="vite/client" />

import type { HostOverrides } from "@/lib/overrideChain";
import type { MetaConfig } from "@/types/meta";

interface CarePluginRuntimeMeta {
  care_razorpay_fe?: {
    config?: MetaConfig;
  };
}

interface CarePluginRuntime {
  meta?: CarePluginRuntimeMeta;
}

interface CoreEnv {
  readonly apiUrl: string;
}

declare global {
  interface ImportMetaEnv {
    readonly VITE_DEFAULT_QR_CODE_EXPIRY_MS?: string;
    readonly VITE_DEFAULT_PAYMENT_LINK_EXPIRY_MS?: string;
  }

  const __CORE_ENV__: CoreEnv;

  interface Window {
    __CORE_ENV__?: CoreEnv;
    __CARE_PLUGIN_RUNTIME__?: CarePluginRuntime;
    __careOverrides?: HostOverrides;
  }
}

export {};

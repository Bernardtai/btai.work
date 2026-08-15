/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare module '@btai/app-version' {
  export const APP_VERSION: string;
}

declare module '@btai/official-crew-input-modes' {
  const doc: {
    modes: Record<string, unknown>;
    by_crew_id: Record<string, string>;
  };
  export default doc;
}

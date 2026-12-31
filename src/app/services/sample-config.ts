/**
 * Settings the showcase fills in when it is hosted.
 *
 * Both values can be overridden at build time without editing source (http:// or https:// only):
 *   BACKEND_BASE_URL=https://example.com/api  AI_ASSIST_URL=https://example.com/ai  npm run build
 * scripts/set-env.js turns them into src/app/services/build-config.ts before the build, the server and the tests.
 */
import { BUILD_AI_ASSIST_URL, BUILD_BACKEND_BASE_URL } from './build-config';

/** The AI server used by AI Assist and by every AI step in the showcase. */
export const AI_SERVER_URL: string = 'https://ai-sbservice.syncfusion.com/api/workflow-designer';

/** The hosted API, used whenever the page is not served from the local machine. */
export const DEPLOYED_BACKEND_URL: string = 'https://ej2services.syncfusion.com/react/development';
export const LOCAL_BACKEND_URL: string = 'http://localhost:62870';

/** Local pages talk to the locally running API; any other host talks to the deployed one. */
export function defaultBackendUrl(host: string = typeof window !== 'undefined' ? window.location.hostname : ''): string {
    return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' ? LOCAL_BACKEND_URL : DEPLOYED_BACKEND_URL;
}

export const SAMPLE_CONFIG: {
    /** URL of the AI service that answers AI Assist requests. */
    aiAssistUrl: string;
    /** Base URL of the ASP.NET Core backend used by the inventory and support-ticket templates. */
    backendBaseUrl: string;
} = {
    aiAssistUrl: BUILD_AI_ASSIST_URL || AI_SERVER_URL,
    backendBaseUrl: BUILD_BACKEND_BASE_URL || defaultBackendUrl()
};

import type { Article } from "./article";
import { AI_AGENTS } from "./ai-agents";
import { APK_ONLINE } from "./test-apk-online";
import { CODESPACES } from "./codespaces";
import { LOW_RAM } from "./low-ram-laptop";
import { NO_VTX } from "./without-vt-x";
import { CLOUD_FREE } from "./cloud-free";
import { GENYMOTION_ALTERNATIVES, VS_GENYMOTION } from "./genymotion";
import { PRICING } from "./pricing";
import { AGENT_MCP } from "./agent-mcp";
import { APPETIZE_ALTERNATIVES, VS_APPETIZE } from "./appetize";
import { BROWSERSTACK_ALTERNATIVES, VS_BROWSERSTACK } from "./browserstack";
import { alternativesHub, vsHub } from "./hubs";

/** Every guide. Add a new one here, then add its page and .md route (see any guide folder). */
const GUIDES: Article[] = [CLOUD_FREE, AI_AGENTS, CODESPACES, APK_ONLINE, LOW_RAM, NO_VTX, GENYMOTION_ALTERNATIVES, VS_GENYMOTION, PRICING, AGENT_MCP, APPETIZE_ALTERNATIVES, VS_APPETIZE, BROWSERSTACK_ALTERNATIVES, VS_BROWSERSTACK];

export const ARTICLES: Article[] = [...GUIDES, alternativesHub(GUIDES), vsHub(GUIDES)];
